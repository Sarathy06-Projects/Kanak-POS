import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantTx } from '../db/rls.js';
import { auditLogs, billItems, bills, menuItems, printJobs, restaurants, whatsappMessages } from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import { computeBillTotals, type DiscountInput, type TaxMode } from '../lib/billing-math.js';
import { sanitizeRestaurantForRole } from '../lib/security.js';
import { billMutationSchema, cancelBillSchema, parseUuidParam } from '../lib/validators.js';

export const billRoutes = new Hono<AppEnv>();

billRoutes.get('/dashboard', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const data = await withTenantTx(ctx, async (tx) => {
    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));

    const tz = restaurant?.timezone || 'Asia/Kolkata';

    const statsRows = await tx.execute(sql`
      SELECT
        count(*) FILTER (
          WHERE status = 'FINALIZED'
            AND (finalized_at AT TIME ZONE ${tz})::date = (now() AT TIME ZONE ${tz})::date
        )::int AS today_bill_count,
        coalesce(sum(total_paise) FILTER (
          WHERE status = 'FINALIZED'
            AND (finalized_at AT TIME ZONE ${tz})::date = (now() AT TIME ZONE ${tz})::date
        ), 0)::bigint AS today_sales_paise,
        count(*) FILTER (WHERE status = 'DRAFT')::int AS draft_count
      FROM public.bills
      WHERE restaurant_id = ${ctx.tenantId}
    `);

    const stats = (statsRows.rows?.[0] || {}) as {
      today_bill_count?: number;
      today_sales_paise?: string | number;
      draft_count?: number;
    };

    const recentBills = await tx
      .select()
      .from(bills)
      .where(eq(bills.restaurantId, ctx.tenantId))
      .orderBy(desc(bills.createdAt))
      .limit(8);

    const [lastPrintJob] = await tx
      .select()
      .from(printJobs)
      .where(eq(printJobs.restaurantId, ctx.tenantId))
      .orderBy(desc(printJobs.createdAt))
      .limit(1);

    return {
      todayBillCount: Number(stats.today_bill_count || 0),
      todaySalesPaise: Number(stats.today_sales_paise || 0),
      draftCount: Number(stats.draft_count || 0),
      recentBills,
      lastPrintJob: lastPrintJob ?? null,
      restaurant: sanitizeRestaurantForRole(restaurant, ctx.role),
    };
  });

  return c.json(data);
});

billRoutes.get('/bills', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const search = (c.req.query('search') || '').trim();
  const status = (c.req.query('status') || 'ALL').trim().toUpperCase();
  const from = (c.req.query('from') || '').trim();
  const to = (c.req.query('to') || '').trim();
  const limit = Math.min(Math.max(Number(c.req.query('limit') || 50), 1), 200);

  const result = await withTenantTx(ctx, async (tx) => {
    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));
    const tz = restaurant?.timezone || 'Asia/Kolkata';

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
        sql`(coalesce(${bills.finalizedAt}, ${bills.createdAt}) AT TIME ZONE ${tz})::date >= ${from}::date`
      );
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      conditions.push(
        sql`(coalesce(${bills.finalizedAt}, ${bills.createdAt}) AT TIME ZONE ${tz})::date <= ${to}::date`
      );
    }

    const rows = await tx
      .select()
      .from(bills)
      .where(and(...conditions))
      .orderBy(desc(bills.createdAt))
      .limit(limit);

    const billIds = rows.map((r) => r.id);
    const waByBillId = new Map<string, string>();
    if (billIds.length > 0) {
      const waRows = await tx
        .select({
          billId: whatsappMessages.billId,
          status: whatsappMessages.status,
        })
        .from(whatsappMessages)
        .where(
          and(
            eq(whatsappMessages.restaurantId, ctx.tenantId),
            inArray(whatsappMessages.billId, billIds)
          )
        )
        .orderBy(desc(whatsappMessages.createdAt));

      for (const w of waRows) {
        if (!waByBillId.has(w.billId)) {
          waByBillId.set(w.billId, w.status);
        }
      }
    }

    return {
      bills: rows.map((r) => ({
        ...r,
        latestWhatsappStatus: waByBillId.get(r.id) ?? null,
      })),
    };
  });

  return c.json(result);
});

billRoutes.get('/bills/:id', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid bill ID' }, 400);
  }

  const data = await withTenantTx(ctx, async (tx) => {
    const [bill] = await tx
      .select()
      .from(bills)
      .where(and(eq(bills.id, id), eq(bills.restaurantId, ctx.tenantId)));

    if (!bill) {
      return null;
    }

    const items = await tx
      .select()
      .from(billItems)
      .where(and(eq(billItems.billId, bill.id), eq(billItems.restaurantId, ctx.tenantId)));

    const jobs = await tx
      .select()
      .from(printJobs)
      .where(and(eq(printJobs.billId, bill.id), eq(printJobs.restaurantId, ctx.tenantId)))
      .orderBy(desc(printJobs.createdAt));

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));

    const waMsgs = await tx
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
      .where(
        and(eq(whatsappMessages.billId, bill.id), eq(whatsappMessages.restaurantId, ctx.tenantId))
      )
      .orderBy(desc(whatsappMessages.createdAt));

    return {
      bill,
      items,
      printJobs: jobs,
      whatsappMessages: waMsgs,
      restaurant: sanitizeRestaurantForRole(restaurant, ctx.role),
    };
  });

  if (!data) {
    return c.json({ error: 'Bill not found' }, 404);
  }
  return c.json(data);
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

  // Merge duplicate menu item IDs safely
  const qtyByItemId = new Map<string, number>();
  for (const row of input.items) {
    qtyByItemId.set(row.menuItemId, (qtyByItemId.get(row.menuItemId) || 0) + row.quantity);
  }
  const uniqueIds = Array.from(qtyByItemId.keys());

  let discountInput: DiscountInput = { type: 'NONE' };
  if (input.discount.type === 'PERCENT') {
    discountInput = { type: 'PERCENT', valueBps: input.discount.percent };
  } else if (input.discount.type === 'FLAT') {
    discountInput = { type: 'FLAT', amountPaise: input.discount.amount };
  }

  const outcome = await withTenantTx(ctx, async (tx) => {
    // 1. Idempotency replay check BEFORE allocating any bill sequence number
    if (input.idempotencyKey) {
      const [existingByKey] = await tx
        .select()
        .from(bills)
        .where(
          and(
            eq(bills.restaurantId, ctx.tenantId),
            eq(bills.idempotencyKey, input.idempotencyKey)
          )
        );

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
          const [restaurant] = await tx
            .select()
            .from(restaurants)
            .where(eq(restaurants.id, ctx.tenantId));
          return {
            bill: existingByKey,
            items: existingItems,
            restaurant,
            idempotentReplay: true,
            status: 200 as const,
          };
        }
      }
    }

    // 2. If editing or finalizing an existing draft, verify it is still DRAFT
    let targetDraftId = input.billId;
    if (targetDraftId) {
      const [existingBill] = await tx
        .select()
        .from(bills)
        .where(and(eq(bills.id, targetDraftId), eq(bills.restaurantId, ctx.tenantId)));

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

    // 3. Load authoritative menu item prices & availability from Neon
    const dbItems = await tx
      .select()
      .from(menuItems)
      .where(and(eq(menuItems.restaurantId, ctx.tenantId), inArray(menuItems.id, uniqueIds)));

    const itemMap = new Map(dbItems.map((m) => [m.id, m]));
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
      authoritativeLines.push({
        menuItemId: found.id,
        name: found.name,
        unitPricePaise: found.pricePaise,
        quantity: qtyByItemId.get(itemId)!,
      });
    }

    // 4. Load authoritative restaurant tax/discount configuration
    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));

    if (!restaurant) {
      return { error: 'Restaurant record not found', status: 404 as const };
    }

    let computed;
    try {
      computed = computeBillTotals(authoritativeLines, discountInput, {
        taxMode: restaurant.taxMode as TaxMode,
        taxLabel: restaurant.taxLabel,
        taxRateBps: restaurant.taxRateBps,
        splitGst: restaurant.splitGst,
        maxDiscountPercentBps: restaurant.maxDiscountPercentBps,
        roundToNearestRupee: restaurant.roundToNearestRupee,
      });
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Bill calculation failed',
        status: 400 as const,
      };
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
          discountType: computed.discountType,
          discountValueBps: computed.discountValueBps,
          discountPaise: computed.discountPaise,
          taxablePaise: computed.taxablePaise,
          taxPaise: computed.taxPaise,
          cgstPaise: computed.cgstPaise,
          sgstPaise: computed.sgstPaise,
          roundOffPaise: computed.roundOffPaise,
          totalPaise: computed.grandTotalPaise,
          taxModeSnapshot: restaurant.taxMode,
          taxLabelSnapshot: restaurant.taxLabel,
          taxRateBpsSnapshot: restaurant.taxRateBps,
          splitGstSnapshot: restaurant.splitGst,
          currency: restaurant.currency,
          paymentMethod: input.paymentMethod,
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
          discountType: computed.discountType,
          discountValueBps: computed.discountValueBps,
          discountPaise: computed.discountPaise,
          taxablePaise: computed.taxablePaise,
          taxPaise: computed.taxPaise,
          cgstPaise: computed.cgstPaise,
          sgstPaise: computed.sgstPaise,
          roundOffPaise: computed.roundOffPaise,
          totalPaise: computed.grandTotalPaise,
          taxModeSnapshot: restaurant.taxMode,
          taxLabelSnapshot: restaurant.taxLabel,
          taxRateBpsSnapshot: restaurant.taxRateBps,
          splitGstSnapshot: restaurant.splitGst,
          currency: restaurant.currency,
          paymentMethod: input.paymentMethod,
          customerName: input.customerName || null,
          billNote: input.billNote || null,
          createdByUserId: ctx.userId,
          createdByName: ctx.displayName,
        })
        .returning();
      savedBill = insertedDraft;
    }

    const insertedItems = await tx
      .insert(billItems)
      .values(
        computed.lines.map((line) => ({
          restaurantId: ctx.tenantId,
          billId: savedBill.id,
          menuItemId: line.menuItemId,
          itemNameSnapshot: line.itemNameSnapshot,
          unitPricePaiseSnapshot: line.unitPricePaise,
          quantity: line.quantity,
          taxTreatmentSnapshot: line.taxTreatmentSnapshot,
          lineTotalPaise: line.lineTotalPaise,
        }))
      )
      .returning();

    if (input.action === 'FINALIZE') {
      const allocRes = await tx.execute(
        sql`SELECT public.allocate_next_bill_number(${ctx.tenantId}) AS bill_number`
      );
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

    return {
      bill: savedBill,
      items: insertedItems,
      restaurant,
      idempotentReplay: false,
      status: targetDraftId ? (200 as const) : (201 as const),
    };
  });

  if ('error' in outcome) {
    return c.json({ error: outcome.error }, outcome.status);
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

    await tx.delete(bills).where(and(eq(bills.id, id), eq(bills.restaurantId, ctx.tenantId)));
    return { deletedId: id, status: 200 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }
  return c.json({ deletedId: result.deletedId });
});
