import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantReadBatch, withTenantTx } from '../db/rls.js';
import {
  auditLogs,
  billItems,
  bills,
  categories,
  menuItems,
  restaurants,
  restaurantTables,
} from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import {
  computeBillTotals,
  type DiscountInput,
  type GstType,
  type TaxMode,
} from '../lib/billing-math.js';
import { sanitizeRestaurantForRole } from '../lib/security.js';
import {
  createTableSchema,
  parseUuidParam,
  tableSettingsSchema,
  transferTableSchema,
  updateTableSchema,
  waiterTableOrderSchema,
} from '../lib/validators.js';

export const tableRoutes = new Hono<AppEnv>();

tableRoutes.patch('/tables/settings', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = tableSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid table settings' }, 400);
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(restaurants)
      .set({
        enableTableManagement: parsed.data.enableTableManagement,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, ctx.tenantId))
      .returning();

    if (row) {
      await tx.insert(auditLogs).values({
        restaurantId: ctx.tenantId,
        actorUserId: ctx.userId,
        actorName: ctx.displayName,
        action: 'TABLE_MANAGEMENT_TOGGLED',
        entityType: 'RESTAURANT',
        entityId: ctx.tenantId,
        metadata: { enableTableManagement: parsed.data.enableTableManagement },
      });
    }
    return row ?? null;
  });

  if (!updated) {
    return c.json({ error: 'Restaurant not found' }, 404);
  }
  return c.json({ restaurant: sanitizeRestaurantForRole(updated, ctx.role) });
});

tableRoutes.get('/tables', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const [tableRows, activeDrafts, draftItemCounts] = await withTenantReadBatch(ctx, (db) => [
    db
      .select()
      .from(restaurantTables)
      .where(eq(restaurantTables.restaurantId, ctx.tenantId))
      .orderBy(asc(restaurantTables.displayOrder), asc(restaurantTables.createdAt)),
    db
      .select({
        id: bills.id,
        tableId: bills.tableId,
        totalPaise: bills.totalPaise,
        customerName: bills.customerName,
        billNote: bills.billNote,
        createdAt: bills.createdAt,
        updatedAt: bills.updatedAt,
      })
      .from(bills)
      .where(and(eq(bills.restaurantId, ctx.tenantId), eq(bills.status, 'DRAFT'))),
    db.execute(sql`
      SELECT bi.bill_id, coalesce(sum(bi.quantity), 0)::int AS item_count
      FROM public.bill_items bi
      INNER JOIN public.bills b ON b.id = bi.bill_id AND b.restaurant_id = bi.restaurant_id
      WHERE bi.restaurant_id = ${ctx.tenantId} AND b.status = 'DRAFT'
      GROUP BY bi.bill_id
    `),
  ]);

  const itemCountByBillId = new Map<string, number>();
  for (const row of (draftItemCounts.rows || []) as Array<{
    bill_id: string;
    item_count: number;
  }>) {
    itemCountByBillId.set(row.bill_id, Number(row.item_count || 0));
  }

  const draftById = new Map(
    activeDrafts.map((d) => [
      d.id,
      {
        ...d,
        itemCount: itemCountByBillId.get(d.id) ?? 0,
      },
    ])
  );

  const tablesWithBill = tableRows.map((t) => {
    const bill = t.currentBillId ? draftById.get(t.currentBillId) ?? null : null;
    return {
      ...t,
      currentBill: bill,
    };
  });

  return c.json({ tables: tablesWithBill });
});

tableRoutes.post('/tables', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = createTableSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid table data' }, 400);
  }

  const created = await withTenantTx(ctx, async (tx) => {
    const existing = await tx
      .select({ id: restaurantTables.id, displayOrder: restaurantTables.displayOrder })
      .from(restaurantTables)
      .where(eq(restaurantTables.restaurantId, ctx.tenantId));

    const maxOrder = existing.reduce((max, r) => Math.max(max, r.displayOrder), -1);

    const [row] = await tx
      .insert(restaurantTables)
      .values({
        restaurantId: ctx.tenantId,
        name: parsed.data.name,
        section: parsed.data.section,
        capacity: parsed.data.capacity,
        status: 'AVAILABLE',
        displayOrder: maxOrder + 1,
      })
      .returning();

    return row;
  });

  return c.json({ table: created }, 201);
});

tableRoutes.patch('/tables/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid table ID' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = updateTableSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid table data' }, 400);
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(restaurantTables)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.section !== undefined ? { section: parsed.data.section } : {}),
        ...(parsed.data.capacity !== undefined ? { capacity: parsed.data.capacity } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(restaurantTables.id, id), eq(restaurantTables.restaurantId, ctx.tenantId)))
      .returning();
    return row ?? null;
  });

  if (!updated) {
    return c.json({ error: 'Table not found' }, 404);
  }
  return c.json({ table: updated });
});

tableRoutes.delete('/tables/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid table ID' }, 400);
  }

  const result = await withTenantTx(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(restaurantTables)
      .where(and(eq(restaurantTables.id, id), eq(restaurantTables.restaurantId, ctx.tenantId)));

    if (!existing) {
      return { error: 'Table not found', status: 404 as const };
    }
    if (existing.status === 'OCCUPIED' && existing.currentBillId) {
      return {
        error: 'Cannot delete an occupied table. Finalize or clear its active bill first.',
        status: 409 as const,
      };
    }

    await tx
      .delete(restaurantTables)
      .where(and(eq(restaurantTables.id, id), eq(restaurantTables.restaurantId, ctx.tenantId)));

    return { ok: true, status: 200 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }
  return c.json({ ok: true });
});

tableRoutes.post('/tables/transfer', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = transferTableSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid transfer request' }, 400);
  }

  const { fromTableId, toTableId } = parsed.data;
  if (fromTableId === toTableId) {
    return c.json({ error: 'Source and destination tables must be different' }, 400);
  }

  const result = await withTenantTx(ctx, async (tx) => {
    const [fromTable] = await tx
      .select()
      .from(restaurantTables)
      .where(and(eq(restaurantTables.id, fromTableId), eq(restaurantTables.restaurantId, ctx.tenantId)));

    if (!fromTable) {
      return { error: 'Source table not found', status: 404 as const };
    }
    if (fromTable.status !== 'OCCUPIED' || !fromTable.currentBillId) {
      return { error: 'Source table has no active bill to transfer', status: 409 as const };
    }

    const [toTable] = await tx
      .select()
      .from(restaurantTables)
      .where(and(eq(restaurantTables.id, toTableId), eq(restaurantTables.restaurantId, ctx.tenantId)));

    if (!toTable || !toTable.isActive) {
      return { error: 'Destination table not found or inactive', status: 404 as const };
    }
    if (toTable.status === 'OCCUPIED' && toTable.currentBillId) {
      return { error: 'Destination table is already occupied', status: 409 as const };
    }

    const billId = fromTable.currentBillId;

    const [updatedBill] = await tx
      .update(bills)
      .set({
        tableId: toTable.id,
        tableNameSnapshot: toTable.name,
        orderType: 'DINE_IN',
        updatedAt: new Date(),
      })
      .where(and(eq(bills.id, billId), eq(bills.restaurantId, ctx.tenantId), eq(bills.status, 'DRAFT')))
      .returning();

    if (!updatedBill) {
      return { error: 'Active draft bill not found for source table', status: 409 as const };
    }

    await tx
      .update(restaurantTables)
      .set({
        status: 'AVAILABLE',
        currentBillId: null,
        updatedAt: new Date(),
      })
      .where(and(eq(restaurantTables.id, fromTable.id), eq(restaurantTables.restaurantId, ctx.tenantId)));

    await tx
      .update(restaurantTables)
      .set({
        status: 'OCCUPIED',
        currentBillId: billId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(restaurantTables.id, toTable.id),
          eq(restaurantTables.restaurantId, ctx.tenantId),
          isNull(restaurantTables.currentBillId)
        )
      );

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'TABLE_TRANSFERRED',
      entityType: 'BILL',
      entityId: billId,
      metadata: {
        fromTableId: fromTable.id,
        fromTableName: fromTable.name,
        toTableId: toTable.id,
        toTableName: toTable.name,
      },
    });

    return { bill: updatedBill, fromTableId: fromTable.id, toTableId: toTable.id, status: 200 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }
  return c.json(result);
});

tableRoutes.post('/tables/:id/order', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const tableId = parseUuidParam(c.req.param('id'));
  if (!tableId) {
    return c.json({ error: 'Invalid table ID' }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = waiterTableOrderSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid table order' }, 400);
  }

  const input = parsed.data;

  const result = await withTenantTx(ctx, async (tx) => {
    const [tableRows, restaurantRows, dbCategories] = await Promise.all([
      tx
        .select()
        .from(restaurantTables)
        .where(and(eq(restaurantTables.id, tableId), eq(restaurantTables.restaurantId, ctx.tenantId))),
      tx.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)),
      tx.select().from(categories).where(eq(categories.restaurantId, ctx.tenantId)),
    ]);

    const table = tableRows[0];
    const restaurant = restaurantRows[0];
    if (!table || !table.isActive) {
      return { error: 'Table not found or inactive', status: 404 as const };
    }
    if (!restaurant) {
      return { error: 'Restaurant record not found', status: 404 as const };
    }

    let existingBill: typeof bills.$inferSelect | null = null;
    let existingItems: Array<typeof billItems.$inferSelect> = [];

    if (table.currentBillId) {
      const [bRows, iRows] = await Promise.all([
        tx
          .select()
          .from(bills)
          .where(
            and(
              eq(bills.id, table.currentBillId),
              eq(bills.restaurantId, ctx.tenantId),
              eq(bills.status, 'DRAFT')
            )
          ),
        tx
          .select()
          .from(billItems)
          .where(and(eq(billItems.billId, table.currentBillId), eq(billItems.restaurantId, ctx.tenantId))),
      ]);
      existingBill = bRows[0] ?? null;
      existingItems = existingBill ? iRows : [];
    }

    // Merge items depending on APPEND vs REPLACE mode
    const qtyByMenuItemId = new Map<string, number>();
    const preservedDiscounts = new Map<string, DiscountInput>();

    if (input.mode === 'APPEND' && existingItems.length > 0) {
      for (const oldItem of existingItems) {
        if (!oldItem.menuItemId) continue;
        qtyByMenuItemId.set(
          oldItem.menuItemId,
          (qtyByMenuItemId.get(oldItem.menuItemId) || 0) + oldItem.quantity
        );
        if (oldItem.discountType === 'PERCENT' && oldItem.discountValueBps > 0) {
          preservedDiscounts.set(oldItem.menuItemId, {
            type: 'PERCENT',
            valueBps: oldItem.discountValueBps,
          });
        } else if (oldItem.discountType === 'FLAT' && oldItem.discountPaise > 0) {
          preservedDiscounts.set(oldItem.menuItemId, {
            type: 'FLAT',
            amountPaise: oldItem.discountPaise,
          });
        }
      }
    }

    for (const row of input.items) {
      qtyByMenuItemId.set(row.menuItemId, (qtyByMenuItemId.get(row.menuItemId) || 0) + row.quantity);
    }

    const uniqueIds = Array.from(qtyByMenuItemId.keys());
    const dbItems = await tx
      .select()
      .from(menuItems)
      .where(and(eq(menuItems.restaurantId, ctx.tenantId), inArray(menuItems.id, uniqueIds)));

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
      // Allow already-present items on the bill even if toggled unavailable later,
      // but block adding brand new unavailable items.
      const wasAlreadyOnBill = existingItems.some((old) => old.menuItemId === itemId);
      if (!found.isAvailable && !wasAlreadyOnBill) {
        return {
          error: `"${found.name}" is currently marked unavailable`,
          status: 409 as const,
        };
      }
      const cat = categoryMap.get(found.categoryId);
      authoritativeLines.push({
        menuItemId: found.id,
        name: found.name,
        unitPricePaise: found.pricePaise,
        quantity: qtyByMenuItemId.get(itemId)!,
        discount: preservedDiscounts.get(itemId) ?? { type: 'NONE' as const },
        taxModeOverride: (found.taxMode ?? cat?.taxMode ?? null) as TaxMode | null,
        taxRateBpsOverride: found.taxRateBps ?? cat?.taxRateBps ?? null,
      });
    }

    let billDiscount: DiscountInput = { type: 'NONE' };
    if (existingBill) {
      if (existingBill.discountType === 'PERCENT' && existingBill.discountValueBps > 0) {
        billDiscount = { type: 'PERCENT', valueBps: existingBill.discountValueBps };
      } else if (existingBill.discountType === 'FLAT' && existingBill.discountPaise > 0) {
        billDiscount = { type: 'FLAT', amountPaise: existingBill.discountPaise };
      }
    }

    const effectiveGstType: GstType =
      (existingBill?.gstTypeSnapshot as GstType | undefined) ||
      (restaurant.gstType as GstType) ||
      'INTRA';
    const effectiveServiceChargeBps = existingBill
      ? existingBill.serviceChargeRateBpsSnapshot
      : restaurant.serviceChargeEnabled
        ? restaurant.serviceChargeRateBps
        : 0;

    let computed;
    try {
      computed = computeBillTotals(authoritativeLines, billDiscount, {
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
        error: err instanceof Error ? err.message : 'Order calculation failed',
        status: 400 as const,
      };
    }

    const resolvedCustomerName =
      input.customerName !== undefined
        ? input.customerName || null
        : existingBill?.customerName ?? null;
    const resolvedBillNote =
      input.billNote !== undefined ? input.billNote || null : existingBill?.billNote ?? null;

    let savedBill: typeof bills.$inferSelect;
    if (existingBill) {
      const [updated] = await tx
        .update(bills)
        .set({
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
          orderType: 'DINE_IN',
          tableId: table.id,
          tableNameSnapshot: table.name,
          customerName: resolvedCustomerName,
          billNote: resolvedBillNote,
          updatedAt: new Date(),
        })
        .where(and(eq(bills.id, existingBill.id), eq(bills.restaurantId, ctx.tenantId)))
        .returning();

      await tx.delete(billItems).where(eq(billItems.billId, existingBill.id));
      savedBill = updated;
    } else {
      const [inserted] = await tx
        .insert(bills)
        .values({
          restaurantId: ctx.tenantId,
          status: 'DRAFT',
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
          paymentMethod: 'CASH',
          orderType: 'DINE_IN',
          tableId: table.id,
          tableNameSnapshot: table.name,
          customerName: resolvedCustomerName,
          billNote: resolvedBillNote,
          createdByUserId: ctx.userId,
          createdByName: ctx.displayName,
        })
        .returning();
      savedBill = inserted;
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

    const [updatedTable] = await tx
      .update(restaurantTables)
      .set({
        status: 'OCCUPIED',
        currentBillId: savedBill.id,
        updatedAt: new Date(),
      })
      .where(and(eq(restaurantTables.id, table.id), eq(restaurantTables.restaurantId, ctx.tenantId)))
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'WAITER_ORDER_UPDATED',
      entityType: 'BILL',
      entityId: savedBill.id,
      metadata: {
        tableId: table.id,
        tableName: table.name,
        mode: input.mode,
        addedItemsCount: input.items.reduce((s, i) => s + i.quantity, 0),
        totalPaise: savedBill.totalPaise,
      },
    });

    return { table: updatedTable, bill: savedBill, items: insertedItems, status: 200 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }
  return c.json(result);
});
