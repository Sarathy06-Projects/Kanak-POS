import { and, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantTx } from '../db/rls.js';
import { tenantSubscriptions } from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import { activateTenantSubscription } from '../lib/subscription-service.js';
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
  const outcome = await activateTenantSubscription(ctx, {
    planCode,
    billingPeriod,
    idempotencyKey,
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
