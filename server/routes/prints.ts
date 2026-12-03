import { and, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantReadBatch, withTenantTx } from '../db/rls.js';
import { auditLogs, bills, printJobs } from '../db/schema.js';
import { type AppEnv, requireTenant } from '../lib/auth.js';
import {
  parseUuidParam,
  recordPrintJobSchema,
  updatePrintJobStatusSchema,
} from '../lib/validators.js';

export const printRoutes = new Hono<AppEnv>();

printRoutes.get('/prints', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const [jobs] = await withTenantReadBatch(ctx, (db) => [
    db
      .select()
      .from(printJobs)
      .where(eq(printJobs.restaurantId, ctx.tenantId))
      .orderBy(desc(printJobs.createdAt))
      .limit(25),
  ]);
  return c.json({ printJobs: jobs });
});

printRoutes.post('/prints', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = recordPrintJobSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid print job payload' }, 400);
  }

  const input = parsed.data;
  if (input.jobType !== 'TEST' && !input.billId) {
    return c.json({ error: 'billId is required for INITIAL or REPRINT jobs' }, 400);
  }

  const result = await withTenantTx(ctx, async (tx) => {
    if (input.billId) {
      const [bill] = await tx
        .select({ id: bills.id, billNumber: bills.billNumber, status: bills.status })
        .from(bills)
        .where(and(eq(bills.id, input.billId), eq(bills.restaurantId, ctx.tenantId)));

      if (!bill) {
        return { error: 'Bill not found', status: 404 as const };
      }

      if (input.jobType === 'REPRINT') {
        await tx.insert(auditLogs).values({
          restaurantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorName: ctx.displayName,
          action: 'BILL_REPRINTED',
          entityType: 'BILL',
          entityId: bill.id,
          metadata: {
            billNumber: bill.billNumber,
            paperWidth: input.paperWidth,
            printerRoute: input.printerRoute,
          },
        });
      }
    }

    const [job] = await tx
      .insert(printJobs)
      .values({
        restaurantId: ctx.tenantId,
        billId: input.billId ?? null,
        jobType: input.jobType,
        printerRoute: input.printerRoute,
        paperWidth: input.paperWidth,
        status: input.status,
        errorDetails: input.errorDetails ?? null,
        triggeredByUserId: ctx.userId,
      })
      .returning();

    return { job, status: 201 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }

  return c.json({ printJob: result.job }, result.status);
});

printRoutes.patch('/prints/:id', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid print job ID' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = updatePrintJobStatusSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Valid print status is required' },
      400
    );
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    const [job] = await tx
      .update(printJobs)
      .set({
        status: parsed.data.status,
        errorDetails: parsed.data.errorDetails ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(printJobs.id, id), eq(printJobs.restaurantId, ctx.tenantId)))
      .returning();
    return job ?? null;
  });

  if (!updated) {
    return c.json({ error: 'Print job not found' }, 404);
  }
  return c.json({ printJob: updated });
});
