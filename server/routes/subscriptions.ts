import { and, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantTx } from '../db/rls.js';
import { tenantSubscriptions } from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';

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
  return c.json(
    {
      error:
        'Direct unpaid subscription activation is disabled. Complete checkout through Razorpay payment verification.',
    },
    410
  );
});
