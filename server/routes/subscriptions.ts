import { and, desc, eq, like } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantReadBatch } from '../db/rls.js';
import { tenantSubscriptions } from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';

export const subscriptionRoutes = new Hono<AppEnv>();

subscriptionRoutes.get('/subscriptions/current', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const [activeRows, history] = await withTenantReadBatch(ctx, (db) => [
    db
      .select()
      .from(tenantSubscriptions)
      .where(
        and(
          eq(tenantSubscriptions.restaurantId, ctx.tenantId),
          eq(tenantSubscriptions.status, 'ACTIVE'),
          like(tenantSubscriptions.idempotencyKey, 'rzp_%')
        )
      )
      .limit(1),
    db
      .select()
      .from(tenantSubscriptions)
      .where(
        and(
          eq(tenantSubscriptions.restaurantId, ctx.tenantId),
          like(tenantSubscriptions.idempotencyKey, 'rzp_%')
        )
      )
      .orderBy(desc(tenantSubscriptions.createdAt))
      .limit(10),
  ]);

  return c.json({ activeSubscription: activeRows[0] ?? null, history });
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
