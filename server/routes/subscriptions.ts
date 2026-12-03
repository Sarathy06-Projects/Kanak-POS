import { and, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantTx } from '../db/rls.js';
import { auditLogs, tenantSubscriptions } from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import { computeSubscriptionQuote } from '../lib/pricing.js';
import { subscriptionCheckoutSchema } from '../lib/validators.js';

export const subscriptionRoutes = new Hono<AppEnv>();

subscriptionRoutes.get('/subscriptions/current', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const data = await withTenantTx(ctx, async (tx) => {
    const [active] = await tx
      .select()
      .from(tenantSubscriptions)
      .where(
        and(
          eq(tenantSubscriptions.restaurantId, ctx.tenantId),
          eq(tenantSubscriptions.status, 'ACTIVE')
        )
      )
      .limit(1);

    const history = await tx
      .select()
      .from(tenantSubscriptions)
      .where(eq(tenantSubscriptions.restaurantId, ctx.tenantId))
      .orderBy(desc(tenantSubscriptions.createdAt))
      .limit(10);

    return { activeSubscription: active ?? null, history };
  });

  return c.json(data);
});

subscriptionRoutes.post('/subscriptions', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = subscriptionCheckoutSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Invalid subscription request' },
      400
    );
  }

  const { planCode, billingPeriod, idempotencyKey } = parsed.data;
  const quote = computeSubscriptionQuote(planCode, billingPeriod);

  const outcome = await withTenantTx(ctx, async (tx) => {
    // 1. Idempotency replay protection (prevents duplicate submissions on double-click / retry)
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

    // 2. Check existing active subscription for this restaurant tenant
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

      // Upgrade / change plan: mark previous active row superseded atomically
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
      },
    });

    return {
      subscription: created,
      idempotentReplay: false,
      status: 201 as const,
    };
  });

  if ('error' in outcome) {
    return c.json({ error: outcome.error }, outcome.status);
  }

  return c.json(
    {
      subscription: outcome.subscription,
      idempotentReplay: outcome.idempotentReplay,
    },
    outcome.status
  );
});
