import { and, asc, count, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantReadBatch, withTenantTx } from '../db/rls.js';
import { categories, menuItems } from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import { checkFreePlanMenuLimit } from '../lib/subscription-service.js';
import {
  categoryInputSchema,
  menuItemAvailabilitySchema,
  menuItemInputSchema,
  parseUuidParam,
  reorderCategoriesSchema,
} from '../lib/validators.js';

export const menuRoutes = new Hono<AppEnv>();

menuRoutes.get('/menu', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const [catRows, itemRows] = await withTenantReadBatch(ctx, (db) => [
    db
      .select()
      .from(categories)
      .where(eq(categories.restaurantId, ctx.tenantId))
      .orderBy(asc(categories.displayOrder), asc(categories.name)),
    db
      .select()
      .from(menuItems)
      .where(eq(menuItems.restaurantId, ctx.tenantId))
      .orderBy(asc(menuItems.name)),
  ]);

  return c.json({ categories: catRows, items: itemRows });
});

menuRoutes.post('/categories', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = categoryInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid category data' }, 400);
  }

  const created = await withTenantTx(ctx, async (tx) => {
    const existing = await tx
      .select({ id: categories.id, displayOrder: categories.displayOrder })
      .from(categories)
      .where(eq(categories.restaurantId, ctx.tenantId));

    const maxOrder = existing.reduce((max, row) => Math.max(max, row.displayOrder), -1);

    const [row] = await tx
      .insert(categories)
      .values({
        restaurantId: ctx.tenantId,
        name: parsed.data.name,
        isActive: parsed.data.isActive,
        taxMode: parsed.data.taxMode ?? null,
        taxRateBps: parsed.data.taxRateBps ?? null,
        displayOrder: maxOrder + 1,
      })
      .returning();

    return row;
  });

  return c.json({ category: created }, 201);
});

menuRoutes.put('/categories/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid category ID' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = categoryInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid category data' }, 400);
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(categories)
      .set({
        name: parsed.data.name,
        isActive: parsed.data.isActive,
        taxMode: parsed.data.taxMode !== undefined ? parsed.data.taxMode : undefined,
        taxRateBps: parsed.data.taxRateBps !== undefined ? parsed.data.taxRateBps : undefined,
        updatedAt: new Date(),
      })
      .where(and(eq(categories.id, id), eq(categories.restaurantId, ctx.tenantId)))
      .returning();
    return row ?? null;
  });

  if (!updated) {
    return c.json({ error: 'Category not found' }, 404);
  }
  return c.json({ category: updated });
});

menuRoutes.post('/categories/reorder', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = reorderCategoriesSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'orderedIds array is required' }, 400);
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    for (let index = 0; index < parsed.data.orderedIds.length; index++) {
      const categoryId = parsed.data.orderedIds[index];
      await tx
        .update(categories)
        .set({ displayOrder: index, updatedAt: new Date() })
        .where(and(eq(categories.id, categoryId), eq(categories.restaurantId, ctx.tenantId)));
    }

    return tx
      .select()
      .from(categories)
      .where(eq(categories.restaurantId, ctx.tenantId))
      .orderBy(asc(categories.displayOrder), asc(categories.name));
  });

  return c.json({ categories: updated });
});

menuRoutes.delete('/categories/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid category ID' }, 400);
  }

  const result = await withTenantTx(ctx, async (tx) => {
    const [itemCount] = await tx
      .select({ value: count() })
      .from(menuItems)
      .where(and(eq(menuItems.categoryId, id), eq(menuItems.restaurantId, ctx.tenantId)));

    if (Number(itemCount?.value || 0) > 0) {
      return {
        error: 'Cannot delete a category that still contains menu items. Move or delete those items first.',
        status: 409 as const,
      };
    }

    const [deleted] = await tx
      .delete(categories)
      .where(and(eq(categories.id, id), eq(categories.restaurantId, ctx.tenantId)))
      .returning();

    if (!deleted) {
      return { error: 'Category not found', status: 404 as const };
    }
    return { deleted, status: 200 as const };
  });

  if ('error' in result) {
    return c.json(
      { error: result.error, ...('code' in result && result.code ? { code: result.code } : {}) },
      result.status
    );
  }
  return c.json({ deleted: result.deleted });
});

menuRoutes.post('/menu-items', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = menuItemInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid menu item data' }, 400);
  }

  const input = parsed.data;
  const result = await withTenantTx(ctx, async (tx) => {
    const [cat] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, input.categoryId), eq(categories.restaurantId, ctx.tenantId)));

    if (!cat) {
      return { error: 'Selected category does not belong to this restaurant', status: 400 as const };
    }

    const limitCheck = await checkFreePlanMenuLimit(tx, ctx.tenantId);
    if (!limitCheck.allowed) {
      return {
        error: limitCheck.error,
        code: limitCheck.code,
        status: limitCheck.status,
      };
    }

    const [item] = await tx
      .insert(menuItems)
      .values({
        restaurantId: ctx.tenantId,
        categoryId: input.categoryId,
        name: input.name,
        pricePaise: input.price,
        isAvailable: input.isAvailable,
        taxMode: input.taxMode ?? null,
        taxRateBps: input.taxRateBps ?? null,
        description: input.description || null,
        imageUrl: input.imageUrl || null,
      })
      .returning();

    return { item, status: 201 as const };
  });

  if ('error' in result) {
    return c.json(
      { error: result.error, ...('code' in result && result.code ? { code: result.code } : {}) },
      result.status
    );
  }
  return c.json({ item: result.item }, result.status);
});

menuRoutes.put('/menu-items/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid menu item ID' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = menuItemInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid menu item data' }, 400);
  }

  const input = parsed.data;
  const result = await withTenantTx(ctx, async (tx) => {
    const [cat] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, input.categoryId), eq(categories.restaurantId, ctx.tenantId)));

    if (!cat) {
      return { error: 'Selected category does not belong to this restaurant', status: 400 as const };
    }

    const limitCheck = await checkFreePlanMenuLimit(tx, ctx.tenantId);
    if (!limitCheck.allowed) {
      return {
        error: limitCheck.error,
        code: limitCheck.code,
        status: limitCheck.status,
      };
    }

    const [item] = await tx
      .update(menuItems)
      .set({
        categoryId: input.categoryId,
        name: input.name,
        pricePaise: input.price,
        isAvailable: input.isAvailable,
        taxMode: input.taxMode ?? null,
        taxRateBps: input.taxRateBps ?? null,
        description: input.description || null,
        imageUrl: input.imageUrl || null,
        updatedAt: new Date(),
      })
      .where(and(eq(menuItems.id, id), eq(menuItems.restaurantId, ctx.tenantId)))
      .returning();

    if (!item) {
      return { error: 'Menu item not found', status: 404 as const };
    }
    return { item, status: 200 as const };
  });

  if ('error' in result) {
    return c.json(
      { error: result.error, ...('code' in result && result.code ? { code: result.code } : {}) },
      result.status
    );
  }
  return c.json({ item: result.item });
});

menuRoutes.patch('/menu-items/:id/availability', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid menu item ID' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = menuItemAvailabilitySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'isAvailable boolean is required' }, 400);
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    const [item] = await tx
      .update(menuItems)
      .set({ isAvailable: parsed.data.isAvailable, updatedAt: new Date() })
      .where(and(eq(menuItems.id, id), eq(menuItems.restaurantId, ctx.tenantId)))
      .returning();
    return item ?? null;
  });

  if (!updated) {
    return c.json({ error: 'Menu item not found' }, 404);
  }
  return c.json({ item: updated });
});

menuRoutes.delete('/menu-items/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid menu item ID' }, 400);
  }

  const deleted = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .delete(menuItems)
      .where(and(eq(menuItems.id, id), eq(menuItems.restaurantId, ctx.tenantId)))
      .returning();
    return row ?? null;
  });

  if (!deleted) {
    return c.json({ error: 'Menu item not found' }, 404);
  }
  return c.json({ deleted });
});
