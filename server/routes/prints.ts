import { and, desc, eq, gte, inArray, lte, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { withTenantReadBatch, withTenantTx } from '../db/rls.js';
import { auditLogs, bills, printJobAttempts, printJobs, restaurantPrinters } from '../db/schema.js';
import { type AppEnv, requireTenant } from '../lib/auth.js';
import {
  parseUuidParam,
  recordPrintJobSchema,
  updatePrintJobStatusSchema,
} from '../lib/validators.js';

export const printRoutes = new Hono<AppEnv>();

printRoutes.get('/prints', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const statusFilter = c.req.query('status')?.trim().toUpperCase();
  const purposeFilter = c.req.query('purpose')?.trim().toUpperCase();
  const printerIdFilter = parseUuidParam(c.req.query('printerId'));
  const fromFilter = c.req.query('from')?.trim();
  const toFilter = c.req.query('to')?.trim();

  const conditions: SQL[] = [eq(printJobs.restaurantId, ctx.tenantId)];
  if (statusFilter && statusFilter !== 'ALL') {
    if (statusFilter === 'PENDING') {
      conditions.push(inArray(printJobs.status, ['PENDING', 'QUEUED', 'SENT']));
    } else {
      conditions.push(eq(printJobs.status, statusFilter));
    }
  }
  if (purposeFilter && purposeFilter !== 'ALL') {
    if (purposeFilter === 'KOT') {
      conditions.push(inArray(printJobs.printPurpose, ['KOT', 'KITCHEN', 'BAR']));
    } else {
      conditions.push(eq(printJobs.printPurpose, purposeFilter));
    }
  }
  if (printerIdFilter) {
    conditions.push(eq(printJobs.printerId, printerIdFilter));
  }
  if (fromFilter) {
    const d = new Date(`${fromFilter}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) conditions.push(gte(printJobs.createdAt, d));
  }
  if (toFilter) {
    const d = new Date(`${toFilter}T23:59:59.999Z`);
    if (!Number.isNaN(d.getTime())) conditions.push(lte(printJobs.createdAt, d));
  }

  const [jobs] = await withTenantReadBatch(ctx, (db) => [
    db
      .select({
        id: printJobs.id,
        restaurantId: printJobs.restaurantId,
        billId: printJobs.billId,
        billNumber: bills.billNumber,
        printerId: printJobs.printerId,
        printerNameSnapshot: printJobs.printerNameSnapshot,
        printPurpose: printJobs.printPurpose,
        protocol: printJobs.protocol,
        jobType: printJobs.jobType,
        printerRoute: printJobs.printerRoute,
        paperWidth: printJobs.paperWidth,
        status: printJobs.status,
        attempts: printJobs.attempts,
        routingDecision: printJobs.routingDecision,
        errorDetails: printJobs.errorDetails,
        triggeredByUserId: printJobs.triggeredByUserId,
        acknowledgedAt: printJobs.acknowledgedAt,
        createdAt: printJobs.createdAt,
        updatedAt: printJobs.updatedAt,
      })
      .from(printJobs)
      .leftJoin(bills, eq(printJobs.billId, bills.id))
      .where(and(...conditions))
      .orderBy(desc(printJobs.createdAt))
      .limit(100),
  ]);

  return c.json({ printJobs: jobs });
});

printRoutes.get('/prints/:id', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid print job ID' }, 400);

  const [jobRows, attemptRows] = await withTenantReadBatch(ctx, (db) => [
    db
      .select({
        id: printJobs.id,
        restaurantId: printJobs.restaurantId,
        billId: printJobs.billId,
        billNumber: bills.billNumber,
        billStatus: bills.status,
        billTotalPaise: bills.totalPaise,
        billOrderType: bills.orderType,
        billTableName: bills.tableNameSnapshot,
        printerId: printJobs.printerId,
        printerNameSnapshot: printJobs.printerNameSnapshot,
        printPurpose: printJobs.printPurpose,
        protocol: printJobs.protocol,
        jobType: printJobs.jobType,
        printerRoute: printJobs.printerRoute,
        paperWidth: printJobs.paperWidth,
        status: printJobs.status,
        attempts: printJobs.attempts,
        routingDecision: printJobs.routingDecision,
        errorDetails: printJobs.errorDetails,
        triggeredByUserId: printJobs.triggeredByUserId,
        acknowledgedAt: printJobs.acknowledgedAt,
        createdAt: printJobs.createdAt,
        updatedAt: printJobs.updatedAt,
      })
      .from(printJobs)
      .leftJoin(bills, eq(printJobs.billId, bills.id))
      .where(and(eq(printJobs.id, id), eq(printJobs.restaurantId, ctx.tenantId)))
      .limit(1),
    db
      .select()
      .from(printJobAttempts)
      .where(and(eq(printJobAttempts.printJobId, id), eq(printJobAttempts.restaurantId, ctx.tenantId)))
      .orderBy(desc(printJobAttempts.attemptNumber), desc(printJobAttempts.createdAt)),
  ]);

  const job = jobRows[0];
  if (!job) return c.json({ error: 'Print job not found' }, 404);

  let printer = null;
  if (job.printerId) {
    const [pRows] = await withTenantReadBatch(ctx, (db) => [
      db
        .select({
          id: restaurantPrinters.id,
          name: restaurantPrinters.name,
          manufacturer: restaurantPrinters.manufacturer,
          model: restaurantPrinters.model,
          connectionType: restaurantPrinters.connectionType,
          protocol: restaurantPrinters.protocol,
          connectionStatus: restaurantPrinters.connectionStatus,
        })
        .from(restaurantPrinters)
        .where(
          and(
            eq(restaurantPrinters.id, job.printerId!),
            eq(restaurantPrinters.restaurantId, ctx.tenantId)
          )
        )
        .limit(1),
    ]);
    printer = pRows[0] ?? null;
  }

  return c.json({ printJob: job, attempts: attemptRows, printer });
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
    if (input.idempotencyKey) {
      const [dup] = await tx
        .select()
        .from(printJobs)
        .where(
          and(
            eq(printJobs.restaurantId, ctx.tenantId),
            eq(printJobs.idempotencyKey, input.idempotencyKey)
          )
        )
        .limit(1);
      if (dup) {
        return { job: dup, idempotentReplay: true, status: 200 as const };
      }
    }

    let resolvedPrinterName: string | null = null;
    if (input.printerId) {
      const [printer] = await tx
        .select({ id: restaurantPrinters.id, name: restaurantPrinters.name })
        .from(restaurantPrinters)
        .where(
          and(
            eq(restaurantPrinters.id, input.printerId),
            eq(restaurantPrinters.restaurantId, ctx.tenantId)
          )
        );
      if (!printer) {
        return { error: 'Selected printer does not belong to this restaurant', status: 404 as const };
      }
      resolvedPrinterName = printer.name;
    }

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
            printerId: input.printerId ?? null,
          },
        });
      }
    }

    const [job] = await tx
      .insert(printJobs)
      .values({
        restaurantId: ctx.tenantId,
        billId: input.billId ?? null,
        printerId: input.printerId ?? null,
        printerNameSnapshot: resolvedPrinterName,
        printPurpose: input.printPurpose,
        protocol: input.protocol,
        jobType: input.jobType,
        printerRoute: input.printerRoute,
        paperWidth: input.paperWidth,
        status: input.status,
        idempotencyKey: input.idempotencyKey ?? null,
        errorDetails: input.errorDetails ?? null,
        triggeredByUserId: ctx.userId,
      })
      .returning();

    await tx.insert(printJobAttempts).values({
      restaurantId: ctx.tenantId,
      printJobId: job.id,
      printerId: input.printerId ?? null,
      attemptNumber: 1,
      status: input.status === 'QUEUED' ? 'PENDING' : input.status,
      adapter: input.printerRoute === 'BROWSER' ? 'BROWSER' : `BRIDGE_${input.protocol}`,
      errorMessage: input.errorDetails ?? null,
    });

    return { job, idempotentReplay: false, status: 201 as const };
  });

  if ('error' in result) {
    return c.json({ error: result.error }, result.status);
  }

  return c.json(
    { printJob: result.job, idempotentReplay: result.idempotentReplay },
    result.status
  );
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
        ...(parsed.data.status === 'PRINTED' || parsed.data.status === 'FAILED'
          ? { acknowledgedAt: new Date() }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(printJobs.id, id), eq(printJobs.restaurantId, ctx.tenantId)))
      .returning();

    if (!job) return null;

    if (job.printerId && parsed.data.status === 'PRINTED') {
      await tx
        .update(restaurantPrinters)
        .set({
          connectionStatus: 'CONNECTED',
          lastConnectedAt: new Date(),
          lastError: null,
          ...(job.jobType === 'TEST' ? { lastTestPrintAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(restaurantPrinters.id, job.printerId),
            eq(restaurantPrinters.restaurantId, ctx.tenantId)
          )
        );
    }

    return job;
  });

  if (!updated) {
    return c.json({ error: 'Print job not found' }, 404);
  }
  return c.json({ printJob: updated });
});

printRoutes.post('/prints/:id/retry', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) {
    return c.json({ error: 'Invalid print job ID' }, 400);
  }

  const outcome = await withTenantTx(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(printJobs)
      .where(and(eq(printJobs.id, id), eq(printJobs.restaurantId, ctx.tenantId)));

    if (!existing) {
      return { error: 'Print job not found', status: 404 as const };
    }

    if (existing.status === 'PRINTED' && existing.jobType === 'INITIAL') {
      return {
        error: 'This invoice was already printed. Use Reprint from Bill History or Billing Counter instead of retrying.',
        status: 409 as const,
      };
    }

    const nextAttempt = existing.attempts + 1;
    const nextStatus = existing.printerRoute === 'EDGE_HUB' ? 'QUEUED' : 'SENT';

    const [job] = await tx
      .update(printJobs)
      .set({
        status: nextStatus,
        attempts: nextAttempt,
        errorDetails: null,
        updatedAt: new Date(),
      })
      .where(and(eq(printJobs.id, id), eq(printJobs.restaurantId, ctx.tenantId)))
      .returning();

    await tx.insert(printJobAttempts).values({
      restaurantId: ctx.tenantId,
      printJobId: job.id,
      printerId: job.printerId ?? null,
      attemptNumber: nextAttempt,
      status: nextStatus === 'QUEUED' ? 'PENDING' : 'SENT',
      adapter: existing.printerRoute === 'EDGE_HUB' ? `BRIDGE_${existing.protocol}` : 'BROWSER',
    });

    return { job, status: 200 as const };
  });

  if ('error' in outcome) {
    return c.json({ error: outcome.error }, outcome.status);
  }
  return c.json({ printJob: outcome.job });
});

printRoutes.post('/prints/:id/cancel', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid print job ID' }, 400);

  const outcome = await withTenantTx(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(printJobs)
      .where(and(eq(printJobs.id, id), eq(printJobs.restaurantId, ctx.tenantId)));

    if (!existing) return { error: 'Print job not found', status: 404 as const };
    if (existing.status === 'PRINTED') {
      return { error: 'Cannot cancel an already printed job', status: 409 as const };
    }

    const [job] = await tx
      .update(printJobs)
      .set({
        status: 'CANCELLED',
        errorDetails: 'Cancelled from Print Activity by operator (bill unchanged)',
        updatedAt: new Date(),
      })
      .where(and(eq(printJobs.id, id), eq(printJobs.restaurantId, ctx.tenantId)))
      .returning();

    return { job, status: 200 as const };
  });

  if ('error' in outcome) return c.json({ error: outcome.error }, outcome.status);
  return c.json({ printJob: outcome.job });
});
