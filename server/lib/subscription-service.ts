import { and, eq } from 'drizzle-orm';
import { withTenantTx, type TenantContext } from '../db/rls.js';
import { auditLogs, tenantSubscriptions } from '../db/schema.js';
import { computeSubscriptionQuote, type BillingPeriod, type PlanCode } from './pricing.js';

export interface ActivateSubscriptionInput {
  planCode: PlanCode;
  billingPeriod: BillingPeriod;
  idempotencyKey: string;
  paymentMetadata?: {
    gateway: 'RAZORPAY';
    razorpayOrderId: string;
    razorpayPaymentId: string;
  };
}

export type ActivateSubscriptionOutcome =
  | {
      subscription: typeof tenantSubscriptions.$inferSelect;
      idempotentReplay: boolean;
      status: 200 | 201;
    }
  | {
      error: string;
      status: 409;
    };

export async function ensureSubscriptionChangeAllowed(
  ctx: TenantContext,
  planCode: PlanCode,
  billingPeriod: BillingPeriod,
  idempotencyKey?: string
): Promise<{ allowed: true } | { allowed: false; error: string; status: 409 }> {
  const quote = computeSubscriptionQuote(planCode, billingPeriod);

  return withTenantTx(ctx, async (tx) => {
    if (idempotencyKey) {
      const [existingByKey] = await tx
        .select()
        .from(tenantSubscriptions)
        .where(
          and(
            eq(tenantSubscriptions.restaurantId, ctx.tenantId),
            eq(tenantSubscriptions.idempotencyKey, idempotencyKey)
          )
        );
      if (existingByKey) {
        return { allowed: true };
      }
    }

    const [active] = await tx
      .select()
      .from(tenantSubscriptions)
      .where(
        and(
          eq(tenantSubscriptions.restaurantId, ctx.tenantId),
          eq(tenantSubscriptions.status, 'ACTIVE')
        )
      );

    if (active && active.planCode === planCode && active.billingPeriod === billingPeriod) {
      return {
        allowed: false,
        error: `Your restaurant already has an active ${quote.planName} (${
          billingPeriod === 'MONTHLY' ? 'Monthly' : 'Yearly'
        }) subscription.`,
        status: 409 as const,
      };
    }

    return { allowed: true };
  });
}

export async function activateTenantSubscription(
  ctx: TenantContext,
  input: ActivateSubscriptionInput
): Promise<ActivateSubscriptionOutcome> {
  const { planCode, billingPeriod, idempotencyKey, paymentMetadata } = input;
  const quote = computeSubscriptionQuote(planCode, billingPeriod);

  return withTenantTx(ctx, async (tx) => {
    const [existingByKey] = await tx
      .select()
      .from(tenantSubscriptions)
      .where(
        and(
          eq(tenantSubscriptions.restaurantId, ctx.tenantId),
          eq(tenantSubscriptions.idempotencyKey, idempotencyKey)
        )
      );

    if (existingByKey) {
      return {
        subscription: existingByKey,
        idempotentReplay: true,
        status: 200 as const,
      };
    }

    const [active] = await tx
      .select()
      .from(tenantSubscriptions)
      .where(
        and(
          eq(tenantSubscriptions.restaurantId, ctx.tenantId),
          eq(tenantSubscriptions.status, 'ACTIVE')
        )
      );

    if (active) {
      if (active.planCode === planCode && active.billingPeriod === billingPeriod) {
        return {
          error: `Your restaurant already has an active ${quote.planName} (${
            billingPeriod === 'MONTHLY' ? 'Monthly' : 'Yearly'
          }) subscription.`,
          status: 409 as const,
        };
      }

      await tx
        .update(tenantSubscriptions)
        .set({ status: 'SUPERSEDED' })
        .where(eq(tenantSubscriptions.id, active.id));
    }

    const [created] = await tx
      .insert(tenantSubscriptions)
      .values({
        restaurantId: ctx.tenantId,
        planCode,
        billingPeriod,
        status: 'ACTIVE',
        idempotencyKey,
        basePricePaise: quote.basePricePaise,
        gstRateBps: quote.gstRateBps,
        gstPaise: quote.gstPaise,
        totalPayablePaise: quote.totalPayablePaise,
        currency: 'INR',
        createdByUserId: ctx.userId,
      })
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: active ? 'SUBSCRIPTION_CHANGED' : 'SUBSCRIPTION_ACTIVATED',
      entityType: 'SUBSCRIPTION',
      entityId: created.id,
      metadata: {
        planCode,
        billingPeriod,
        basePricePaise: quote.basePricePaise,
        gstPaise: quote.gstPaise,
        totalPayablePaise: quote.totalPayablePaise,
        ...(paymentMetadata ? { payment: paymentMetadata } : {}),
      },
    });

    return {
      subscription: created,
      idempotentReplay: false,
      status: 201 as const,
    };
  });
}
