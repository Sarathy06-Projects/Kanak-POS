import { and, count, eq, like, or, sql } from 'drizzle-orm';
import { withTenantTx, type TenantContext } from '../db/rls.js';
import { auditLogs, bills, menuItems, tenantSubscriptions } from '../db/schema.js';
import {
  computeSubscriptionQuote,
  FREE_PLAN_LIMITS,
  KANAK_PLANS,
  type BillingPeriod,
  type PlanCode,
  type PlanUsageSummary,
} from './pricing.js';

export interface ActivateSubscriptionInput {
  planCode: PlanCode;
  billingPeriod: BillingPeriod;
  idempotencyKey: string;
  paymentMetadata: {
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
  const { planCode, billingPeriod, paymentMetadata } = input;
  if (
    paymentMetadata?.gateway !== 'RAZORPAY' ||
    !paymentMetadata.razorpayOrderId ||
    !paymentMetadata.razorpayPaymentId
  ) {
    return {
      error: 'Verified Razorpay payment metadata is required to activate a subscription.',
      status: 409 as const,
    };
  }
  // Canonical idempotency key for Razorpay payments prevents client-controlled replay.
  const idempotencyKey = `rzp_${paymentMetadata.razorpayPaymentId}`;
  const quote = computeSubscriptionQuote(planCode, billingPeriod);

  try {
    return await withTenantTx(ctx, async (tx) => {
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
        if (
          existingByKey.planCode !== planCode ||
          existingByKey.billingPeriod !== billingPeriod
        ) {
          return {
            error: 'This payment was already applied to a different subscription plan.',
            status: 409 as const,
          };
        }
        return {
          subscription: existingByKey,
          idempotentReplay: true,
          status: 200 as const,
        };
      }

      if (paymentMetadata) {
        const [priorOrderAudit] = await tx
          .select({ id: auditLogs.id })
          .from(auditLogs)
          .where(
            and(
              eq(auditLogs.restaurantId, ctx.tenantId),
              eq(auditLogs.entityType, 'SUBSCRIPTION'),
              or(
                sql`${auditLogs.metadata}->'payment'->>'razorpayOrderId' = ${paymentMetadata.razorpayOrderId}`,
                sql`${auditLogs.metadata}->'payment'->>'razorpayPaymentId' = ${paymentMetadata.razorpayPaymentId}`
              )
            )
          )
          .limit(1);

        if (priorOrderAudit) {
          return {
            error: 'This Razorpay order or payment has already been consumed.',
            status: 409 as const,
          };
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
  } catch (err) {
    const code =
      (err as { code?: string; cause?: { code?: string } } | null)?.code ||
      (err as { cause?: { code?: string } } | null)?.cause?.code;
    if (code === '23505') {
      const existing = await withTenantTx(ctx, async (tx) => {
        const [row] = await tx
          .select()
          .from(tenantSubscriptions)
          .where(
            and(
              eq(tenantSubscriptions.restaurantId, ctx.tenantId),
              eq(tenantSubscriptions.idempotencyKey, idempotencyKey)
            )
          );
        return row ?? null;
      });
      if (existing) {
        return {
          subscription: existing,
          idempotentReplay: true,
          status: 200 as const,
        };
      }
      return {
        error: 'A concurrent subscription update is already in progress.',
        status: 409 as const,
      };
    }
    throw err;
  }
}

export function buildPlanUsageSummary(params: {
  activePlanCode: string | null | undefined;
  monthlyBillsUsed: number;
  menuItemsUsed: number;
}): PlanUsageSummary {
  const code =
    params.activePlanCode === 'BASIC' || params.activePlanCode === 'GROWTH'
      ? params.activePlanCode
      : null;
  const isPaid = Boolean(code);

  return {
    isPaid,
    planCode: code,
    planName: code ? KANAK_PLANS[code].name : 'Free Plan',
    monthlyBillsUsed: params.monthlyBillsUsed,
    monthlyBillsLimit: isPaid ? null : FREE_PLAN_LIMITS.monthlyBillsMax,
    menuItemsUsed: params.menuItemsUsed,
    menuItemsLimit: isPaid ? null : FREE_PLAN_LIMITS.menuItemsMax,
  };
}

type DbExecutor = {
  select: (...args: any[]) => any;
  execute: (...args: any[]) => any;
};

async function findActivePaidSubscription(db: DbExecutor, tenantId: string) {
  const rows = await db
    .select({
      id: tenantSubscriptions.id,
      planCode: tenantSubscriptions.planCode,
    })
    .from(tenantSubscriptions)
    .where(
      and(
        eq(tenantSubscriptions.restaurantId, tenantId),
        eq(tenantSubscriptions.status, 'ACTIVE'),
        like(tenantSubscriptions.idempotencyKey, 'rzp_%')
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function checkFreePlanBillLimit(
  tx: DbExecutor,
  tenantId: string,
  timezone = 'Asia/Kolkata'
): Promise<
  | { allowed: true }
  | { allowed: false; error: string; code: 'FREE_PLAN_BILL_LIMIT_REACHED'; status: 403 }
> {
  const activeSub = await findActivePaidSubscription(tx, tenantId);
  if (activeSub) {
    return { allowed: true };
  }

  const countRows = await tx
    .select({ value: count() })
    .from(bills)
    .where(
      and(
        eq(bills.restaurantId, tenantId),
        eq(bills.status, 'FINALIZED'),
        sql`${bills.finalizedAt} >= (date_trunc('month', now() AT TIME ZONE ${timezone}) AT TIME ZONE ${timezone})`
      )
    );

  const used = Number(countRows[0]?.value || 0);
  if (used >= FREE_PLAN_LIMITS.monthlyBillsMax) {
    return {
      allowed: false,
      error: `Free plan is limited to ${FREE_PLAN_LIMITS.monthlyBillsMax} bills per month. Upgrade your plan for unlimited billing.`,
      code: 'FREE_PLAN_BILL_LIMIT_REACHED',
      status: 403,
    };
  }

  return { allowed: true };
}

export async function checkFreePlanMenuLimit(
  tx: DbExecutor,
  tenantId: string
): Promise<
  | { allowed: true }
  | { allowed: false; error: string; code: 'FREE_PLAN_MENU_LIMIT_REACHED'; status: 403 }
> {
  const activeSub = await findActivePaidSubscription(tx, tenantId);
  if (activeSub) {
    return { allowed: true };
  }

  const countRows = await tx
    .select({ value: count() })
    .from(menuItems)
    .where(eq(menuItems.restaurantId, tenantId));

  const used = Number(countRows[0]?.value || 0);
  if (used >= FREE_PLAN_LIMITS.menuItemsMax) {
    return {
      allowed: false,
      error: `Free plan is limited to ${FREE_PLAN_LIMITS.menuItemsMax} menu items. Upgrade your plan for unlimited menu items.`,
      code: 'FREE_PLAN_MENU_LIMIT_REACHED',
      status: 403,
    };
  }

  return { allowed: true };
}
