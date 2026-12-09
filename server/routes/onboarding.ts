import crypto from 'node:crypto';
import { and, count, eq, like, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { getAdminDb } from '../db/client.js';
import { withTenantReadBatch, withTenantTx } from '../db/rls.js';
import {
  auditLogs,
  bills,
  categories,
  menuItems,
  restaurants,
  tenantMemberships,
  tenantSubscriptions,
} from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import { sanitizeRestaurantForRole } from '../lib/security.js';
import { buildPlanUsageSummary } from '../lib/subscription-service.js';
import {
  cashierCodeActionSchema,
  createRestaurantSchema,
  joinRestaurantSchema,
  parseUuidParam,
  parseValidatedPercentBps,
  updatePrinterSettingsSchema,
  updateRestaurantSchema,
} from '../lib/validators.js';

export const onboardingRoutes = new Hono<AppEnv>();

const STARTER_MENU = [
  {
    category: 'Breakfast',
    items: [
      { name: 'Masala Dosa', pricePaise: 9000, description: 'Crispy crepe with spiced potato filling' },
      { name: 'Idli Vada Combo', pricePaise: 7000, description: 'Two steamed idlis and medu vada with chutney' },
      { name: 'Poha', pricePaise: 5500, description: 'Flattened rice with peanuts and curry leaves' },
    ],
  },
  {
    category: 'Main Course',
    items: [
      { name: 'Paneer Butter Masala', pricePaise: 24000, description: 'Rich tomato cashew gravy with cottage cheese' },
      { name: 'Butter Naan', pricePaise: 5000, description: 'Tandoor-baked flatbread brushed with butter' },
      { name: 'Veg Dum Biryani', pricePaise: 22000, description: 'Aromatic basmati rice with raita' },
    ],
  },
  {
    category: 'Snacks',
    items: [
      { name: 'Samosa (2 pcs)', pricePaise: 4000, description: 'Crisp pastry stuffed with spiced potatoes' },
      { name: 'Paneer Pakora', pricePaise: 12000, description: 'Gram flour batter fried cottage cheese' },
    ],
  },
  {
    category: 'Beverages',
    items: [
      { name: 'Filter Coffee', pricePaise: 4000, description: 'South Indian decoction coffee' },
      { name: 'Masala Chai', pricePaise: 3000, description: 'Spiced milk tea' },
      { name: 'Fresh Lime Soda', pricePaise: 6000, description: 'Sweet and salted lime cooler' },
    ],
  },
  {
    category: 'Desserts',
    items: [
      { name: 'Gulab Jamun (2 pcs)', pricePaise: 7000, description: 'Warm milk dumplings in cardamom syrup' },
    ],
  },
];

function generateJoinCode(): string {
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `KNK-${token}`;
}

onboardingRoutes.get('/me', async (c) => {
  const user = c.get('authUser');
  const memberships = c.get('memberships');
  const tenantCtx = c.get('tenantCtx');
  let restaurant = c.get('activeRestaurant');
  let planUsage = null;

  if (tenantCtx) {
    const tz = restaurant?.timezone || 'Asia/Kolkata';
    const [subRows, billCountRows, menuCountRows, restRows] = await withTenantReadBatch(
      tenantCtx,
      (db) => [
        db
          .select({ planCode: tenantSubscriptions.planCode })
          .from(tenantSubscriptions)
          .where(
            and(
              eq(tenantSubscriptions.restaurantId, tenantCtx.tenantId),
              eq(tenantSubscriptions.status, 'ACTIVE'),
              like(tenantSubscriptions.idempotencyKey, 'rzp_%')
            )
          )
          .limit(1),
        db
          .select({ value: count() })
          .from(bills)
          .where(
            and(
              eq(bills.restaurantId, tenantCtx.tenantId),
              eq(bills.status, 'FINALIZED'),
              sql`${bills.finalizedAt} >= (date_trunc('month', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz})`
            )
          ),
        db
          .select({ value: count() })
          .from(menuItems)
          .where(eq(menuItems.restaurantId, tenantCtx.tenantId)),
        ...(restaurant
          ? []
          : [db.select().from(restaurants).where(eq(restaurants.id, tenantCtx.tenantId))]),
      ]
    );

    if (!restaurant && restRows) {
      restaurant = (restRows as Array<typeof restaurants.$inferSelect>)[0] ?? null;
    }

    planUsage = buildPlanUsageSummary({
      activePlanCode: subRows[0]?.planCode,
      monthlyBillsUsed: Number(billCountRows[0]?.value || 0),
      menuItemsUsed: Number(menuCountRows[0]?.value || 0),
    });
  }

  return c.json({
    user,
    memberships,
    activeTenantId: tenantCtx?.tenantId ?? null,
    activeRole: tenantCtx?.role ?? null,
    restaurant: sanitizeRestaurantForRole(restaurant, tenantCtx?.role),
    planUsage,
  });
});

onboardingRoutes.post('/restaurants', async (c) => {
  const user = c.get('authUser');
  const body = await c.req.json().catch(() => null);
  const parsed = createRestaurantSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid restaurant setup input' }, 400);
  }

  const input = parsed.data;
  let taxRateBps: number;
  let serviceChargeRateBps: number;
  let maxDiscountPercentBps: number;
  try {
    taxRateBps = input.taxMode === 'NONE' ? 0 : parseValidatedPercentBps(input.taxRatePercent, 10000);
    serviceChargeRateBps = input.serviceChargeEnabled
      ? parseValidatedPercentBps(input.serviceChargeRatePercent, 5000)
      : 0;
    maxDiscountPercentBps = parseValidatedPercentBps(input.maxDiscountPercent, 10000);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Invalid tax or discount percentage' }, 400);
  }

  const adminDb = getAdminDb();
  const created = await adminDb.transaction(async (tx) => {
    const [restaurant] = await tx
      .insert(restaurants)
      .values({
        name: input.name,
        address: input.address || null,
        phone: input.phone || null,
        gstin: input.gstin || null,
        fssaiNumber: input.fssaiNumber || null,
        showPhoneOnReceipt: input.showPhoneOnReceipt,
        showGstinOnReceipt: input.showGstinOnReceipt,
        showFssaiOnReceipt: input.showFssaiOnReceipt,
        currency: input.currency,
        timezone: input.timezone,
        taxMode: input.taxMode,
        taxLabel: input.taxLabel,
        taxRateBps,
        splitGst: input.splitGst,
        gstType: input.gstType,
        serviceChargeEnabled: input.serviceChargeEnabled,
        serviceChargeRateBps,
        enableTableManagement: input.enableTableManagement,
        maxDiscountPercentBps,
        roundToNearestRupee: input.roundToNearestRupee,
        receiptFooter: input.receiptFooter,
        billPrefix: input.billPrefix,
        cashierJoinCode: generateJoinCode(),
        cashierJoinEnabled: false,
      })
      .returning();

    const [membership] = await tx
      .insert(tenantMemberships)
      .values({
        restaurantId: restaurant.id,
        userId: user.id,
        role: 'OWNER',
        status: 'ACTIVE',
        displayName: user.name,
      })
      .returning();

    if (input.seedStarterMenu) {
      for (let i = 0; i < STARTER_MENU.length; i++) {
        const entry = STARTER_MENU[i];
        const [cat] = await tx
          .insert(categories)
          .values({
            restaurantId: restaurant.id,
            name: entry.category,
            displayOrder: i,
            isActive: true,
          })
          .returning();

        for (const item of entry.items) {
          await tx.insert(menuItems).values({
            restaurantId: restaurant.id,
            categoryId: cat.id,
            name: item.name,
            pricePaise: item.pricePaise,
            isAvailable: true,
            description: item.description,
          });
        }
      }
    }

    await tx.insert(auditLogs).values({
      restaurantId: restaurant.id,
      actorUserId: user.id,
      actorName: user.name,
      action: 'RESTAURANT_CREATED',
      entityType: 'RESTAURANT',
      entityId: restaurant.id,
      metadata: { name: restaurant.name, seedStarterMenu: input.seedStarterMenu },
    });

    return { restaurant, membership };
  });

  return c.json(created, 201);
});

onboardingRoutes.post('/restaurants/join', async (c) => {
  const user = c.get('authUser');
  const body = await c.req.json().catch(() => null);
  const parsed = joinRestaurantSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid join code' }, 400);
  }

  const joinCode = parsed.data.joinCode.toUpperCase();
  const adminDb = getAdminDb();

  const result = await adminDb.transaction(async (tx) => {
    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(and(eq(restaurants.cashierJoinCode, joinCode), eq(restaurants.cashierJoinEnabled, true)));

    if (!restaurant) {
      return { error: 'Invalid or disabled cashier join code', status: 404 as const };
    }

    const [existing] = await tx
      .select()
      .from(tenantMemberships)
      .where(
        and(eq(tenantMemberships.restaurantId, restaurant.id), eq(tenantMemberships.userId, user.id))
      );

    if (existing) {
      if (existing.status !== 'ACTIVE') {
        return { error: 'Your cashier access to this restaurant has been revoked', status: 403 as const };
      }
      return { restaurant, membership: existing, status: 200 as const };
    }

    const [membership] = await tx
      .insert(tenantMemberships)
      .values({
        restaurantId: restaurant.id,
        userId: user.id,
        role: 'CASHIER',
        status: 'ACTIVE',
        displayName: parsed.data.displayName || user.name,
      })
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: restaurant.id,
      actorUserId: user.id,
      actorName: membership.displayName,
      action: 'CASHIER_JOINED',
      entityType: 'MEMBERSHIP',
      entityId: membership.id,
      metadata: { email: user.email },
    });

    return { restaurant, membership, status: 201 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }

  return c.json(
    {
      restaurant: sanitizeRestaurantForRole(result.restaurant, result.membership.role),
      membership: result.membership,
    },
    result.status
  );
});

onboardingRoutes.get('/restaurant/profile', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const [restaurantRows, members] = await withTenantReadBatch(ctx, (db) => [
    db.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)),
    db.select().from(tenantMemberships).where(eq(tenantMemberships.restaurantId, ctx.tenantId)),
  ]);

  return c.json({
    restaurant: sanitizeRestaurantForRole(restaurantRows[0] ?? null, ctx.role),
    members,
    role: ctx.role,
  });
});

onboardingRoutes.put('/restaurant/profile', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = updateRestaurantSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid profile settings' }, 400);
  }

  const input = parsed.data;
  let taxRateBps: number;
  let serviceChargeRateBps: number;
  let maxDiscountPercentBps: number;
  try {
    taxRateBps = input.taxMode === 'NONE' ? 0 : parseValidatedPercentBps(input.taxRatePercent, 10000);
    serviceChargeRateBps = input.serviceChargeEnabled
      ? parseValidatedPercentBps(input.serviceChargeRatePercent, 5000)
      : 0;
    maxDiscountPercentBps = parseValidatedPercentBps(input.maxDiscountPercent, 10000);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Invalid percentage' }, 400);
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(restaurants)
      .set({
        name: input.name,
        address: input.address || null,
        phone: input.phone || null,
        logoUrl: input.logoUrl !== undefined ? input.logoUrl || null : undefined,
        gstin: input.gstin || null,
        fssaiNumber: input.fssaiNumber || null,
        showPhoneOnReceipt: input.showPhoneOnReceipt,
        showGstinOnReceipt: input.showGstinOnReceipt,
        showFssaiOnReceipt: input.showFssaiOnReceipt,
        currency: input.currency,
        timezone: input.timezone,
        taxMode: input.taxMode,
        taxLabel: input.taxLabel,
        taxRateBps,
        splitGst: input.splitGst,
        gstType: input.gstType,
        serviceChargeEnabled: input.serviceChargeEnabled,
        serviceChargeRateBps,
        enableTableManagement: input.enableTableManagement,
        maxDiscountPercentBps,
        roundToNearestRupee: input.roundToNearestRupee,
        receiptFooter: input.receiptFooter,
        billPrefix: input.billPrefix,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, ctx.tenantId))
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'SETTINGS_UPDATED',
      entityType: 'RESTAURANT',
      entityId: ctx.tenantId,
      metadata: {
        taxMode: input.taxMode,
        taxRateBps,
        splitGst: input.splitGst,
        maxDiscountPercentBps,
      },
    });

    return row;
  });

  return c.json({ restaurant: updated });
});

onboardingRoutes.post('/restaurant/cashier-code', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = cashierCodeActionSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid cashier code payload' }, 400);
  }
  const body = parsed.data;

  const updated = await withTenantTx(ctx, async (tx) => {
    const [current] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));

    const nextCode =
      body.regenerate || !current.cashierJoinCode ? generateJoinCode() : current.cashierJoinCode;
    const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : current.cashierJoinEnabled;

    const [row] = await tx
      .update(restaurants)
      .set({
        cashierJoinCode: nextCode,
        cashierJoinEnabled: nextEnabled,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, ctx.tenantId))
      .returning();

    return row;
  });

  return c.json({ restaurant: updated });
});

onboardingRoutes.delete('/restaurant/members/:membershipId', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const membershipId = parseUuidParam(c.req.param('membershipId'));
  if (!membershipId) {
    return c.json({ error: 'Invalid membership ID' }, 400);
  }

  const result = await withTenantTx(ctx, async (tx) => {
    const [target] = await tx
      .select()
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.id, membershipId),
          eq(tenantMemberships.restaurantId, ctx.tenantId)
        )
      );

    if (!target) {
      return { error: 'Member not found', status: 404 as const };
    }
    if (target.userId === ctx.userId || target.role === 'OWNER') {
      return { error: 'Cannot revoke the restaurant owner account', status: 400 as const };
    }

    const [updated] = await tx
      .update(tenantMemberships)
      .set({ status: 'REVOKED' })
      .where(eq(tenantMemberships.id, membershipId))
      .returning();

    return { member: updated, status: 200 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }
  return c.json({ member: result.member });
});

onboardingRoutes.put('/restaurant/printer', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = updatePrinterSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid printer settings' }, 400);
  }

  const input = parsed.data;
  const updated = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(restaurants)
      .set({
        receiptPaperWidth: input.receiptPaperWidth,
        receiptCustomWidthMm: input.receiptCustomWidthMm ?? 80,
        receiptMarginMm: input.receiptMarginMm,
        receiptAlignment: input.receiptAlignment,
        printerRoute: input.printerRoute,
        printerName: input.printerName,
        receiptHeaderText: input.receiptHeaderText ?? '',
        receiptFooter: input.receiptFooter,
        ...(typeof input.showReceiptGstDetails === 'boolean'
          ? { showReceiptGstDetails: input.showReceiptGstDetails }
          : {}),
        ...(typeof input.showReceiptCustomerInfo === 'boolean'
          ? { showReceiptCustomerInfo: input.showReceiptCustomerInfo }
          : {}),
        ...(typeof input.showReceiptCashierInfo === 'boolean'
          ? { showReceiptCashierInfo: input.showReceiptCashierInfo }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, ctx.tenantId))
      .returning();
    return row;
  });

  return c.json({ restaurant: updated });
});
