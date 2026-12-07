import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantReadBatch, withTenantTx } from '../db/rls.js';
import {
  auditLogs,
  billItems,
  bills,
  categories,
  menuItems,
  printJobs,
  restaurants,
  restaurantTables,
  whatsappMessages,
} from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import {
  computeBillTotals,
  type DiscountInput,
  type GstType,
  type TaxMode,
} from '../lib/billing-math.js';
import { sanitizeRestaurantForRole } from '../lib/security.js';
import { checkFreePlanBillLimit } from '../lib/subscription-service.js';
import { billMutationSchema, cancelBillSchema, parseUuidParam } from '../lib/validators.js';

export const billRoutes = new Hono<AppEnv>();

billRoutes.get('/dashboard', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const [restaurantRows, statsRows, recentBills, lastPrintJobs] = await withTenantReadBatch(
    ctx,
    (db) => [
      db.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)),
      db.execute(sql`
        WITH tenant_tz AS (
          SELECT coalesce(
            (SELECT timezone FROM public.restaurants WHERE id = ${ctx.tenantId}),
            'Asia/Kolkata'
          ) AS tz
        ),
        day_start AS (
          SELECT (date_trunc('day', now() AT TIME ZONE tenant_tz.tz) AT TIME ZONE tenant_tz.tz) AS utc_start
          FROM tenant_tz
        )
        SELECT
          count(*) FILTER (
            WHERE b.status = 'FINALIZED' AND b.finalized_at >= day_start.utc_start
          )::int AS today_bill_count,
          coalesce(sum(b.total_paise) FILTER (
            WHERE b.status = 'FINALIZED' AND b.finalized_at >= day_start.utc_start
          ), 0)::bigint AS today_sales_paise,
          count(*) FILTER (WHERE b.status = 'DRAFT')::int AS draft_count
        FROM public.bills b
        CROSS JOIN day_start
        WHERE b.restaurant_id = ${ctx.tenantId}
      `),
      db
        .select()
        .from(bills)
        .where(eq(bills.restaurantId, ctx.tenantId))
        .orderBy(desc(bills.createdAt))
        .limit(8),
      db
        .select()
        .from(printJobs)
        .where(eq(printJobs.restaurantId, ctx.tenantId))
        .orderBy(desc(printJobs.createdAt))
        .limit(1),
    ]
  );

  const stats = (statsRows.rows?.[0] || {}) as {
    today_bill_count?: number;
    today_sales_paise?: string | number;
    draft_count?: number;
  };

  return c.json({
    todayBillCount: Number(stats.today_bill_count || 0),
    todaySalesPaise: Number(stats.today_sales_paise || 0),
    draftCount: Number(stats.draft_count || 0),
    recentBills,
    lastPrintJob: lastPrintJobs[0] ?? null,
    restaurant: sanitizeRestaurantForRole(restaurantRows[0] ?? null, ctx.role),
  });
});

billRoutes.get('/bills', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const search = (c.req.query('search') || '').trim();
  const status = (c.req.query('status') || 'ALL').trim().toUpperCase();
  const from = (c.req.query('from') || '').trim();
  const to = (c.req.query('to') || '').trim();
  const page = Math.max(Number(c.req.query('page') || 1) || 1, 1);
  const limit = Math.min(Math.max(Number(c.req.query('limit') || 30) || 30, 1), 100);
  const offset = (page - 1) * limit;

  const [billRowsRes, countRes] = await withTenantReadBatch(ctx, (db) => {
    const conditions = [eq(bills.restaurantId, ctx.tenantId)];

    if (status !== 'ALL' && ['DRAFT', 'FINALIZED', 'CANCELLED'].includes(status)) {
      conditions.push(eq(bills.status, status));
    }

    if (search) {
      const pattern = `%${search}%`;
      conditions.push(or(ilike(bills.billNumber, pattern), ilike(bills.customerName, pattern))!);
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      conditions.push(
        sql`coalesce(${bills.finalizedAt}, ${bills.createdAt}) >= (${from}::date::timestamp AT TIME ZONE coalesce((SELECT timezone FROM public.restaurants WHERE id = ${ctx.tenantId}), 'Asia/Kolkata'))`
      );
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      conditions.push(
        sql`coalesce(${bills.finalizedAt}, ${bills.createdAt}) < ((${to}::date + 1)::timestamp AT TIME ZONE coalesce((SELECT timezone FROM public.restaurants WHERE id = ${ctx.tenantId}), 'Asia/Kolkata'))`
      );
    }

    const whereClause = and(...conditions);

    return [
      db
        .select({
          bill: bills,
          latestWhatsappStatus: sql<string | null>`(
            SELECT w.status
            FROM public.whatsapp_messages w
            WHERE w.restaurant_id = ${bills.restaurantId} AND w.bill_id = ${bills.id}
            ORDER BY w.created_at DESC
            LIMIT 1
          )`,
        })
        .from(bills)
        .where(whereClause)
        .orderBy(desc(bills.createdAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(bills)
        .where(whereClause),
    ];
  });

  const total = Number(countRes[0]?.total || 0);
  return c.json({
    bills: billRowsRes.map((r) => ({
      ...r.bill,
      latestWhatsappStatus: r.latestWhatsappStatus ?? null,
    })),
    page,
    limit,
    total,
    hasMore: offset + billRowsRes.length < total,
  });
});

billRoutes.get('/bills/:id', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid bill ID' }, 400);
  }

  const [billRows, items, jobs, restaurantRows, waMsgs] = await withTenantReadBatch(ctx, (db) => [
    db
      .select()
      .from(bills)
      .where(and(eq(bills.id, id), eq(bills.restaurantId, ctx.tenantId))),
    db
      .select()
      .from(billItems)
      .where(and(eq(billItems.billId, id), eq(billItems.restaurantId, ctx.tenantId))),
    db
      .select()
      .from(printJobs)
      .where(and(eq(printJobs.billId, id), eq(printJobs.restaurantId, ctx.tenantId)))
      .orderBy(desc(printJobs.createdAt)),
    db.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)),
    db
      .select({
        id: whatsappMessages.id,
        billId: whatsappMessages.billId,
        phoneNumberId: whatsappMessages.phoneNumberId,
        recipientPhoneMasked: whatsappMessages.recipientPhoneMasked,
        customerConsent: whatsappMessages.customerConsent,
        consentCapturedAt: whatsappMessages.consentCapturedAt,
        templateName: whatsappMessages.templateName,
        metaMessageId: whatsappMessages.metaMessageId,
        receiptUrl: whatsappMessages.receiptUrl,
        status: whatsappMessages.status,
        attempts: whatsappMessages.attempts,
        maxAttempts: whatsappMessages.maxAttempts,
        errorCode: whatsappMessages.errorCode,
        errorMessage: whatsappMessages.errorMessage,
        sentAt: whatsappMessages.sentAt,
        deliveredAt: whatsappMessages.deliveredAt,
        readAt: whatsappMessages.readAt,
        createdAt: whatsappMessages.createdAt,
        updatedAt: whatsappMessages.updatedAt,
      })
      .from(whatsappMessages)
      .where(and(eq(whatsappMessages.billId, id), eq(whatsappMessages.restaurantId, ctx.tenantId)))
      .orderBy(desc(whatsappMessages.createdAt)),
  ]);

  const bill = billRows[0];
  if (!bill) {
    return c.json({ error: 'Bill not found' }, 404);
  }

  return c.json({
    bill,
    items,
    printJobs: jobs,
    whatsappMessages: waMsgs,
    restaurant: sanitizeRestaurantForRole(restaurantRows[0] ?? null, ctx.role),
  });
});

billRoutes.post('/bills', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = billMutationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid bill payload' }, 400);
  }

  const input = parsed.data;
  if (input.action === 'FINALIZE' && !input.idempotencyKey) {
    return c.json({ error: 'idempotencyKey is required to finalize a bill' }, 400);
  }

  // Merge duplicate menu item IDs safely while preserving item-level discount
  const itemEntries = new Map<string, { quantity: number; discount: DiscountInput }>();
  for (const row of input.items) {
    const existing = itemEntries.get(row.menuItemId);
    let itemDisc: DiscountInput = { type: 'NONE' };
    if (row.discount?.type === 'PERCENT') {
      itemDisc = { type: 'PERCENT', valueBps: row.discount.percent };
    } else if (row.discount?.type === 'FLAT') {
      itemDisc = { type: 'FLAT', amountPaise: row.discount.amount };
    }
    itemEntries.set(row.menuItemId, {
      quantity: (existing?.quantity || 0) + row.quantity,
      discount: existing && existing.discount.type !== 'NONE' ? existing.discount : itemDisc,
    });
  }
  const uniqueIds = Array.from(itemEntries.keys());

  let discountInput: DiscountInput = { type: 'NONE' };
  if (input.discount.type === 'PERCENT') {
    discountInput = { type: 'PERCENT', valueBps: input.discount.percent };
  } else if (input.discount.type === 'FLAT') {
    discountInput = { type: 'FLAT', amountPaise: input.discount.amount };
  }

  const outcome = await withTenantTx(ctx, async (tx) => {
    const targetDraftId = input.billId;

    // Pipeline all independent initial reads on the transaction connection
    const [byKeyRows, draftRows, dbItems, dbCategories, restaurantRows, tableRows] = await Promise.all([
      input.idempotencyKey
        ? tx
            .select()
            .from(bills)
            .where(
              and(
                eq(bills.restaurantId, ctx.tenantId),
                eq(bills.idempotencyKey, input.idempotencyKey)
              )
            )
        : Promise.resolve([]),
      targetDraftId
        ? tx
            .select()
            .from(bills)
            .where(and(eq(bills.id, targetDraftId), eq(bills.restaurantId, ctx.tenantId)))
        : Promise.resolve([]),
      tx
        .select()
        .from(menuItems)
        .where(and(eq(menuItems.restaurantId, ctx.tenantId), inArray(menuItems.id, uniqueIds))),
      tx
        .select()
        .from(categories)
        .where(eq(categories.restaurantId, ctx.tenantId)),
      tx.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)),
      input.tableId
        ? tx
            .select()
            .from(restaurantTables)
            .where(and(eq(restaurantTables.id, input.tableId), eq(restaurantTables.restaurantId, ctx.tenantId)))
        : Promise.resolve([]),
    ]);

    const restaurant = restaurantRows[0];
    const previousDraft = draftRows[0] ?? null;

    // 1. Idempotency replay check BEFORE allocating any bill sequence number
    const existingByKey = byKeyRows[0];
    if (existingByKey) {
      if (existingByKey.status === 'CANCELLED') {
        return {
          error: 'This idempotency key belongs to a cancelled bill',
          status: 409 as const,
        };
      }
      if (existingByKey.status === 'FINALIZED') {
        const existingItems = await tx
          .select()
          .from(billItems)
          .where(eq(billItems.billId, existingByKey.id));
        return {
          bill: existingByKey,
          items: existingItems,
          restaurant,
          idempotentReplay: true,
          status: 200 as const,
        };
      }
    }

    // 2. If editing or finalizing an existing draft, verify it is still DRAFT
    if (targetDraftId) {
      const existingBill = draftRows[0];
      if (!existingBill) {
        return { error: 'Draft bill not found', status: 404 as const };
      }
      if (existingBill.status !== 'DRAFT') {
        return {
          error: 'Finalized or cancelled bills are immutable and cannot be modified',
          status: 409 as const,
        };
      }
    }

    // 3. Validate authoritative menu item prices, availability & category/item tax overrides
    const itemMap = new Map(dbItems.map((m) => [m.id, m]));
    const categoryMap = new Map(dbCategories.map((cat) => [cat.id, cat]));
    const authoritativeLines = [];

    for (const itemId of uniqueIds) {
      const found = itemMap.get(itemId);
      if (!found) {
        return {
          error: 'One or more selected menu items do not belong to this restaurant',
          status: 400 as const,
        };
      }
      if (!found.isAvailable) {
        return {
          error: `"${found.name}" is currently marked unavailable and cannot be added to a bill`,
          status: 409 as const,
        };
      }
      const cat = categoryMap.get(found.categoryId);
      const entry = itemEntries.get(itemId)!;
      const effectiveTaxMode = (found.taxMode ?? cat?.taxMode ?? null) as TaxMode | null;
      const effectiveTaxRateBps = found.taxRateBps ?? cat?.taxRateBps ?? null;

      authoritativeLines.push({
        menuItemId: found.id,
        name: found.name,
        unitPricePaise: found.pricePaise,
        quantity: entry.quantity,
        discount: entry.discount,
        taxModeOverride: effectiveTaxMode,
        taxRateBpsOverride: effectiveTaxRateBps,
      });
    }

    if (!restaurant) {
      return { error: 'Restaurant record not found', status: 404 as const };
    }

    // Validate optional table assignment
    let assignedTableId: string | null = null;
    let assignedTableName: string | null = null;
    let resolvedOrderType = input.orderType;
    if (input.tableId) {
      const table = tableRows[0];
      if (!table || !table.isActive) {
        return { error: 'Selected table not found or inactive', status: 404 as const };
      }
      if (table.status === 'OCCUPIED' && table.currentBillId && table.currentBillId !== targetDraftId) {
        return {
          error: `Table "${table.name}" is already occupied by another active bill`,
          status: 409 as const,
        };
      }
      assignedTableId = table.id;
      assignedTableName = table.name;
      resolvedOrderType = 'DINE_IN';
    }

    if (input.action === 'FINALIZE') {
      const limitCheck = await checkFreePlanBillLimit(
        tx,
        ctx.tenantId,
        restaurant.timezone || 'Asia/Kolkata'
      );
      if (!limitCheck.allowed) {
        return {
          error: limitCheck.error,
          code: limitCheck.code,
          status: limitCheck.status,
        };
      }
    }

    const effectiveGstType: GstType =
      input.gstType ?? ((restaurant.gstType as GstType) || 'INTRA');
    const applyServiceCharge =
      input.applyServiceCharge !== undefined
        ? input.applyServiceCharge
        : restaurant.serviceChargeEnabled;
    const effectiveServiceChargeBps = applyServiceCharge ? restaurant.serviceChargeRateBps : 0;

    let computed;
    try {
      computed = computeBillTotals(authoritativeLines, discountInput, {
        taxMode: restaurant.taxMode as TaxMode,
        taxLabel: restaurant.taxLabel,
        taxRateBps: restaurant.taxRateBps,
        splitGst: restaurant.splitGst,
        gstType: effectiveGstType,
        serviceChargeRateBps: effectiveServiceChargeBps,
        maxDiscountPercentBps: restaurant.maxDiscountPercentBps,
        roundToNearestRupee: restaurant.roundToNearestRupee,
      });
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Bill calculation failed',
        status: 400 as const,
      };
    }

    // Validate split payments & cash tendered / change due
    let resolvedSplits: Array<{ method: 'CASH' | 'UPI' | 'CARD'; amountPaise: number }> = [];
    if (input.paymentMethod === 'SPLIT') {
      if (!input.paymentSplits || input.paymentSplits.length < 2) {
        return {
          error: 'Split payment requires at least two payment entries',
          status: 400 as const,
        };
      }
      const splitSum = input.paymentSplits.reduce((acc, s) => acc + s.amountPaise, 0);
      if (splitSum !== computed.grandTotalPaise) {
        return {
          error: 'Split payment amounts must equal the exact grand total',
          status: 400 as const,
        };
      }
      resolvedSplits = input.paymentSplits;
    }

    let cashTenderedPaise: number | null = input.cashTenderedPaise ?? null;
    let changeDuePaise = 0;
    if (input.paymentMethod === 'CASH' && cashTenderedPaise !== null) {
      if (input.action === 'FINALIZE' && cashTenderedPaise < computed.grandTotalPaise) {
        return {
          error: 'Cash tendered cannot be less than the bill total',
          status: 400 as const,
        };
      }
      changeDuePaise = Math.max(0, cashTenderedPaise - computed.grandTotalPaise);
    } else if (input.paymentMethod === 'SPLIT' && cashTenderedPaise !== null) {
      const cashPortion = resolvedSplits
        .filter((s) => s.method === 'CASH')
        .reduce((acc, s) => acc + s.amountPaise, 0);
      if (input.action === 'FINALIZE' && cashPortion > 0 && cashTenderedPaise < cashPortion) {
        return {
          error: 'Cash tendered cannot be less than the cash split amount',
          status: 400 as const,
        };
      }
      changeDuePaise = cashPortion > 0 ? Math.max(0, cashTenderedPaise - cashPortion) : 0;
    } else {
      cashTenderedPaise = null;
    }

    // 5. Persist bill as DRAFT first (so DB trigger allows bill_items write),
    // then transition to FINALIZED if requested.
    let savedBill;
    if (targetDraftId) {
      const [updatedDraft] = await tx
        .update(bills)
        .set({
          idempotencyKey: input.idempotencyKey ?? null,
          subtotalPaise: computed.subtotalPaise,
          itemDiscountPaise: computed.itemDiscountPaise,
          discountType: computed.discountType,
          discountValueBps: computed.discountValueBps,
          discountPaise: computed.discountPaise,
          serviceChargeRateBpsSnapshot: computed.serviceChargeRateBps,
          serviceChargePaise: computed.serviceChargePaise,
          taxablePaise: computed.taxablePaise,
          taxPaise: computed.taxPaise,
          cgstPaise: computed.cgstPaise,
          sgstPaise: computed.sgstPaise,
          igstPaise: computed.igstPaise,
          gstTypeSnapshot: computed.gstType,
          roundOffPaise: computed.roundOffPaise,
          totalPaise: computed.grandTotalPaise,
          taxModeSnapshot: restaurant.taxMode,
          taxLabelSnapshot: restaurant.taxLabel,
          taxRateBpsSnapshot: restaurant.taxRateBps,
          splitGstSnapshot: restaurant.splitGst,
          currency: restaurant.currency,
          paymentMethod: input.paymentMethod,
          paymentSplits: resolvedSplits,
          cashTenderedPaise,
          changeDuePaise,
          orderType: resolvedOrderType,
          tableId: assignedTableId,
          tableNameSnapshot: assignedTableName,
          customerName: input.customerName || null,
          billNote: input.billNote || null,
          updatedAt: new Date(),
        })
        .where(and(eq(bills.id, targetDraftId), eq(bills.restaurantId, ctx.tenantId)))
        .returning();

      await tx.delete(billItems).where(eq(billItems.billId, targetDraftId));
      savedBill = updatedDraft;
    } else {
      const [insertedDraft] = await tx
        .insert(bills)
        .values({
          restaurantId: ctx.tenantId,
          status: 'DRAFT',
          idempotencyKey: input.idempotencyKey ?? null,
          subtotalPaise: computed.subtotalPaise,
          itemDiscountPaise: computed.itemDiscountPaise,
          discountType: computed.discountType,
          discountValueBps: computed.discountValueBps,
          discountPaise: computed.discountPaise,
          serviceChargeRateBpsSnapshot: computed.serviceChargeRateBps,
          serviceChargePaise: computed.serviceChargePaise,
          taxablePaise: computed.taxablePaise,
          taxPaise: computed.taxPaise,
          cgstPaise: computed.cgstPaise,
          sgstPaise: computed.sgstPaise,
          igstPaise: computed.igstPaise,
          gstTypeSnapshot: computed.gstType,
          roundOffPaise: computed.roundOffPaise,
          totalPaise: computed.grandTotalPaise,
          taxModeSnapshot: restaurant.taxMode,
          taxLabelSnapshot: restaurant.taxLabel,
          taxRateBpsSnapshot: restaurant.taxRateBps,
          splitGstSnapshot: restaurant.splitGst,
          currency: restaurant.currency,
          paymentMethod: input.paymentMethod,
          paymentSplits: resolvedSplits,
          cashTenderedPaise,
          changeDuePaise,
          orderType: resolvedOrderType,
          tableId: assignedTableId,
          tableNameSnapshot: assignedTableName,
          customerName: input.customerName || null,
          billNote: input.billNote || null,
          createdByUserId: ctx.userId,
          createdByName: ctx.displayName,
        })
        .returning();
      savedBill = insertedDraft;
    }

    // Release previous table if draft moved off it
    if (previousDraft?.tableId && previousDraft.tableId !== assignedTableId) {
      await tx
        .update(restaurantTables)
        .set({ status: 'AVAILABLE', currentBillId: null, updatedAt: new Date() })
        .where(
          and(
            eq(restaurantTables.id, previousDraft.tableId),
            eq(restaurantTables.restaurantId, ctx.tenantId),
            eq(restaurantTables.currentBillId, savedBill.id)
          )
        );
    }

    const itemInsertPromise = tx
      .insert(billItems)
      .values(
        computed.lines.map((line) => ({
          restaurantId: ctx.tenantId,
          billId: savedBill.id,
          menuItemId: line.menuItemId,
          itemNameSnapshot: line.itemNameSnapshot,
          unitPricePaiseSnapshot: line.unitPricePaise,
          quantity: line.quantity,
          discountType: line.discountType,
          discountValueBps: line.discountValueBps,
          discountPaise: line.discountPaise,
          taxablePaise: line.taxablePaise,
          taxModeSnapshot: line.taxModeSnapshot,
          taxRateBpsSnapshot: line.taxRateBpsSnapshot,
          taxPaise: line.taxPaise,
          cgstPaise: line.cgstPaise,
          sgstPaise: line.sgstPaise,
          igstPaise: line.igstPaise,
          taxTreatmentSnapshot: line.taxTreatmentSnapshot,
          lineTotalPaise: line.lineTotalPaise,
        }))
      )
      .returning();

    if (input.action === 'FINALIZE') {
      const [insertedItems, allocRes] = await Promise.all([
        itemInsertPromise,
        tx.execute(sql`SELECT public.allocate_next_bill_number(${ctx.tenantId}) AS bill_number`),
      ]);
      const billNumber = String(
        (allocRes.rows?.[0] as { bill_number?: string } | undefined)?.bill_number || ''
      );
      if (!billNumber) {
        throw new Error('Failed to allocate unique bill number');
      }

      const [finalizedBill] = await tx
        .update(bills)
        .set({
          status: 'FINALIZED',
          billNumber,
          finalizedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(bills.id, savedBill.id), eq(bills.restaurantId, ctx.tenantId)))
        .returning();

      // Automatically release table upon payment/finalization
      if (assignedTableId) {
        await tx
          .update(restaurantTables)
          .set({ status: 'AVAILABLE', currentBillId: null, updatedAt: new Date() })
          .where(
            and(
              eq(restaurantTables.id, assignedTableId),
              eq(restaurantTables.restaurantId, ctx.tenantId)
            )
          );
      }

      await tx.insert(auditLogs).values({
        restaurantId: ctx.tenantId,
        actorUserId: ctx.userId,
        actorName: ctx.displayName,
        action: 'BILL_FINALIZED',
        entityType: 'BILL',
        entityId: finalizedBill.id,
        metadata: {
          billNumber,
          totalPaise: finalizedBill.totalPaise,
          paymentMethod: finalizedBill.paymentMethod,
          tableId: assignedTableId,
        },
      });

      return {
        bill: finalizedBill,
        items: insertedItems,
        restaurant,
        idempotentReplay: false,
        status: 201 as const,
      };
    }

    // For DRAFT, mark assigned table OCCUPIED
    if (assignedTableId) {
      await tx
        .update(restaurantTables)
        .set({ status: 'OCCUPIED', currentBillId: savedBill.id, updatedAt: new Date() })
        .where(
          and(
            eq(restaurantTables.id, assignedTableId),
            eq(restaurantTables.restaurantId, ctx.tenantId)
          )
        );
    }

    const insertedItems = await itemInsertPromise;

    return {
      bill: savedBill,
      items: insertedItems,
      restaurant,
      idempotentReplay: false,
      status: targetDraftId ? (200 as const) : (201 as const),
    };
  });

  if ('error' in outcome) {
    return c.json(
      {
        error: outcome.error,
        ...('code' in outcome && outcome.code ? { code: outcome.code } : {}),
      },
      outcome.status
    );
  }

  return c.json(
    {
      bill: outcome.bill,
      items: outcome.items,
      restaurant: sanitizeRestaurantForRole(outcome.restaurant, ctx.role),
      idempotentReplay: outcome.idempotentReplay,
    },
    outcome.status
  );
});

billRoutes.post('/bills/:id/cancel', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid bill ID' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = cancelBillSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Cancellation reason required' }, 400);
  }

  const result = await withTenantTx(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(bills)
      .where(and(eq(bills.id, id), eq(bills.restaurantId, ctx.tenantId)));

    if (!existing) {
      return { error: 'Bill not found', status: 404 as const };
    }
    if (existing.status !== 'FINALIZED') {
      return {
        error:
          existing.status === 'CANCELLED'
            ? 'Bill is already cancelled'
            : 'Draft bills cannot be cancelled; delete the draft instead',
        status: 409 as const,
      };
    }

    const [cancelled] = await tx
      .update(bills)
      .set({
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelledByUserId: ctx.userId,
        cancelledByName: ctx.displayName,
        cancellationReason: parsed.data.reason,
        updatedAt: new Date(),
      })
      .where(and(eq(bills.id, id), eq(bills.restaurantId, ctx.tenantId)))
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'BILL_CANCELLED',
      entityType: 'BILL',
      entityId: cancelled.id,
      metadata: {
        billNumber: cancelled.billNumber,
        reason: parsed.data.reason,
      },
    });

    return { bill: cancelled, status: 200 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }
  return c.json({ bill: result.bill });
});

billRoutes.delete('/bills/:id', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid bill ID' }, 400);
  }

  const result = await withTenantTx(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(bills)
      .where(and(eq(bills.id, id), eq(bills.restaurantId, ctx.tenantId)));

    if (!existing) {
      return { error: 'Bill not found', status: 404 as const };
    }
    if (existing.status !== 'DRAFT') {
      return {
        error: 'Only draft bills can be deleted; finalized bills must be cancelled',
        status: 409 as const,
      };
    }

    if (existing.tableId) {
      await tx
        .update(restaurantTables)
        .set({ status: 'AVAILABLE', currentBillId: null, updatedAt: new Date() })
        .where(
          and(
            eq(restaurantTables.id, existing.tableId),
            eq(restaurantTables.restaurantId, ctx.tenantId),
            eq(restaurantTables.currentBillId, existing.id)
          )
        );
    }

    await tx.delete(bills).where(and(eq(bills.id, id), eq(bills.restaurantId, ctx.tenantId)));
    return { deletedId: id, status: 200 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }
  return c.json({ deletedId: result.deletedId });
});

billRoutes.get('/reports/summary', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const fromParam = (c.req.query('from') || '').trim();
  const toParam = (c.req.query('to') || '').trim();

  const [restaurantRows] = await withTenantReadBatch(ctx, (db) => [
    db.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)),
  ]);
  const restaurant = restaurantRows[0];
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  // Default to today in restaurant timezone if from/to omitted
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  const from = /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : todayStr;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(toParam) ? toParam : from;

  const [summaryRes, paymentRes, splitRes, itemRes, gstRes, dailyRes] = await withTenantReadBatch(
    ctx,
    (db) => [
      db.execute(sql`
        WITH bounds AS (
          SELECT
            (${from}::date::timestamp AT TIME ZONE ${tz}) AS start_utc,
            ((${to}::date + 1)::timestamp AT TIME ZONE ${tz}) AS end_utc
        )
        SELECT
          count(*) FILTER (WHERE b.status = 'FINALIZED')::int AS finalized_count,
          count(*) FILTER (WHERE b.status = 'CANCELLED')::int AS cancelled_count,
          coalesce(sum(b.total_paise) FILTER (WHERE b.status = 'CANCELLED'), 0)::bigint AS cancelled_paise,
          coalesce(sum(b.subtotal_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS gross_sales_paise,
          coalesce(sum(b.item_discount_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS item_discount_paise,
          coalesce(sum(b.discount_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS bill_discount_paise,
          coalesce(sum(b.service_charge_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS service_charge_paise,
          coalesce(sum(b.taxable_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS taxable_paise,
          coalesce(sum(b.cgst_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS cgst_paise,
          coalesce(sum(b.sgst_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS sgst_paise,
          coalesce(sum(b.igst_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS igst_paise,
          coalesce(sum(b.tax_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS total_tax_paise,
          coalesce(sum(b.round_off_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS round_off_paise,
          coalesce(sum(b.total_paise) FILTER (WHERE b.status = 'FINALIZED'), 0)::bigint AS net_sales_paise
        FROM public.bills b
        CROSS JOIN bounds
        WHERE b.restaurant_id = ${ctx.tenantId}
          AND coalesce(b.finalized_at, b.created_at) >= bounds.start_utc
          AND coalesce(b.finalized_at, b.created_at) < bounds.end_utc
      `),
      db.execute(sql`
        WITH bounds AS (
          SELECT
            (${from}::date::timestamp AT TIME ZONE ${tz}) AS start_utc,
            ((${to}::date + 1)::timestamp AT TIME ZONE ${tz}) AS end_utc
        )
        SELECT
          b.payment_method AS method,
          count(*)::int AS tx_count,
          coalesce(sum(b.total_paise), 0)::bigint AS amount_paise
        FROM public.bills b
        CROSS JOIN bounds
        WHERE b.restaurant_id = ${ctx.tenantId}
          AND b.status = 'FINALIZED'
          AND b.payment_method IN ('CASH', 'UPI', 'CARD')
          AND b.finalized_at >= bounds.start_utc
          AND b.finalized_at < bounds.end_utc
        GROUP BY b.payment_method
      `),
      db.execute(sql`
        WITH bounds AS (
          SELECT
            (${from}::date::timestamp AT TIME ZONE ${tz}) AS start_utc,
            ((${to}::date + 1)::timestamp AT TIME ZONE ${tz}) AS end_utc
        )
        SELECT
          split_elem->>'method' AS method,
          count(*)::int AS tx_count,
          coalesce(sum((split_elem->>'amountPaise')::bigint), 0)::bigint AS amount_paise
        FROM public.bills b
        CROSS JOIN bounds
        CROSS JOIN LATERAL jsonb_array_elements(b.payment_splits) AS split_elem
        WHERE b.restaurant_id = ${ctx.tenantId}
          AND b.status = 'FINALIZED'
          AND b.payment_method = 'SPLIT'
          AND b.finalized_at >= bounds.start_utc
          AND b.finalized_at < bounds.end_utc
        GROUP BY split_elem->>'method'
      `),
      db.execute(sql`
        WITH bounds AS (
          SELECT
            (${from}::date::timestamp AT TIME ZONE ${tz}) AS start_utc,
            ((${to}::date + 1)::timestamp AT TIME ZONE ${tz}) AS end_utc
        )
        SELECT
          bi.item_name_snapshot AS item_name,
          sum(bi.quantity)::int AS quantity_sold,
          coalesce(sum(bi.line_total_paise), 0)::bigint AS gross_paise,
          coalesce(sum(bi.discount_paise), 0)::bigint AS discount_paise,
          coalesce(sum(bi.taxable_paise), 0)::bigint AS taxable_paise,
          coalesce(sum(bi.tax_paise), 0)::bigint AS tax_paise
        FROM public.bill_items bi
        INNER JOIN public.bills b ON b.id = bi.bill_id AND b.restaurant_id = bi.restaurant_id
        CROSS JOIN bounds
        WHERE bi.restaurant_id = ${ctx.tenantId}
          AND b.status = 'FINALIZED'
          AND b.finalized_at >= bounds.start_utc
          AND b.finalized_at < bounds.end_utc
        GROUP BY bi.item_name_snapshot
        ORDER BY sum(bi.quantity) DESC, sum(bi.line_total_paise) DESC
        LIMIT 100
      `),
      db.execute(sql`
        WITH bounds AS (
          SELECT
            (${from}::date::timestamp AT TIME ZONE ${tz}) AS start_utc,
            ((${to}::date + 1)::timestamp AT TIME ZONE ${tz}) AS end_utc
        )
        SELECT
          bi.tax_rate_bps_snapshot AS tax_rate_bps,
          bi.tax_mode_snapshot AS tax_mode,
          coalesce(sum(bi.taxable_paise), 0)::bigint AS taxable_paise,
          coalesce(sum(bi.cgst_paise), 0)::bigint AS cgst_paise,
          coalesce(sum(bi.sgst_paise), 0)::bigint AS sgst_paise,
          coalesce(sum(bi.igst_paise), 0)::bigint AS igst_paise,
          coalesce(sum(bi.tax_paise), 0)::bigint AS tax_paise
        FROM public.bill_items bi
        INNER JOIN public.bills b ON b.id = bi.bill_id AND b.restaurant_id = bi.restaurant_id
        CROSS JOIN bounds
        WHERE bi.restaurant_id = ${ctx.tenantId}
          AND b.status = 'FINALIZED'
          AND b.finalized_at >= bounds.start_utc
          AND b.finalized_at < bounds.end_utc
        GROUP BY bi.tax_rate_bps_snapshot, bi.tax_mode_snapshot
        ORDER BY bi.tax_rate_bps_snapshot ASC
      `),
      db.execute(sql`
        WITH bounds AS (
          SELECT
            (${from}::date::timestamp AT TIME ZONE ${tz}) AS start_utc,
            ((${to}::date + 1)::timestamp AT TIME ZONE ${tz}) AS end_utc
        )
        SELECT
          to_char(b.finalized_at AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS day,
          count(*)::int AS bill_count,
          coalesce(sum(b.total_paise), 0)::bigint AS net_sales_paise,
          coalesce(sum(b.tax_paise), 0)::bigint AS tax_paise
        FROM public.bills b
        CROSS JOIN bounds
        WHERE b.restaurant_id = ${ctx.tenantId}
          AND b.status = 'FINALIZED'
          AND b.finalized_at >= bounds.start_utc
          AND b.finalized_at < bounds.end_utc
        GROUP BY day
        ORDER BY day ASC
      `),
    ]
  );

  const s = (summaryRes.rows?.[0] || {}) as Record<string, unknown>;
  const finalizedCount = Number(s.finalized_count || 0);
  const netSalesPaise = Number(s.net_sales_paise || 0);

  const paymentsMap = new Map<string, { method: string; count: number; amountPaise: number }>([
    ['CASH', { method: 'CASH', count: 0, amountPaise: 0 }],
    ['UPI', { method: 'UPI', count: 0, amountPaise: 0 }],
    ['CARD', { method: 'CARD', count: 0, amountPaise: 0 }],
  ]);

  for (const row of [...(paymentRes.rows || []), ...(splitRes.rows || [])] as Array<{
    method: string;
    tx_count: number;
    amount_paise: string | number;
  }>) {
    const entry = paymentsMap.get(row.method);
    if (entry) {
      entry.count += Number(row.tx_count || 0);
      entry.amountPaise += Number(row.amount_paise || 0);
    }
  }

  return c.json({
    from,
    to,
    timezone: tz,
    currency: restaurant?.currency || 'INR',
    summary: {
      finalizedCount,
      cancelledCount: Number(s.cancelled_count || 0),
      cancelledPaise: Number(s.cancelled_paise || 0),
      grossSalesPaise: Number(s.gross_sales_paise || 0),
      itemDiscountPaise: Number(s.item_discount_paise || 0),
      billDiscountPaise: Number(s.bill_discount_paise || 0),
      totalDiscountPaise: Number(s.item_discount_paise || 0) + Number(s.bill_discount_paise || 0),
      serviceChargePaise: Number(s.service_charge_paise || 0),
      taxablePaise: Number(s.taxable_paise || 0),
      cgstPaise: Number(s.cgst_paise || 0),
      sgstPaise: Number(s.sgst_paise || 0),
      igstPaise: Number(s.igst_paise || 0),
      totalTaxPaise: Number(s.total_tax_paise || 0),
      roundOffPaise: Number(s.round_off_paise || 0),
      netSalesPaise,
      averageBillPaise: finalizedCount > 0 ? Math.round(netSalesPaise / finalizedCount) : 0,
    },
    paymentBreakdown: Array.from(paymentsMap.values()),
    itemSales: (itemRes.rows || []).map((r: Record<string, unknown>) => ({
      itemName: String(r.item_name || ''),
      quantitySold: Number(r.quantity_sold || 0),
      grossPaise: Number(r.gross_paise || 0),
      discountPaise: Number(r.discount_paise || 0),
      taxablePaise: Number(r.taxable_paise || 0),
      taxPaise: Number(r.tax_paise || 0),
    })),
    gstSlabs: (gstRes.rows || []).map((r: Record<string, unknown>) => ({
      taxRateBps: Number(r.tax_rate_bps || 0),
      taxMode: String(r.tax_mode || 'EXCLUSIVE'),
      taxablePaise: Number(r.taxable_paise || 0),
      cgstPaise: Number(r.cgst_paise || 0),
      sgstPaise: Number(r.sgst_paise || 0),
      igstPaise: Number(r.igst_paise || 0),
      taxPaise: Number(r.tax_paise || 0),
    })),
    dailyTrend: (dailyRes.rows || []).map((r: Record<string, unknown>) => ({
      day: String(r.day || ''),
      billCount: Number(r.bill_count || 0),
      netSalesPaise: Number(r.net_sales_paise || 0),
      taxPaise: Number(r.tax_paise || 0),
    })),
  });
});
