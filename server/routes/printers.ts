import crypto from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { getAdminDb } from '../db/client.js';
import { withTenantReadBatch, withTenantTx, type TenantContext } from '../db/rls.js';
import {
  auditLogs,
  billItems,
  bills,
  categories,
  printBridges,
  printJobAttempts,
  printJobs,
  restaurantPrinters,
  restaurants,
} from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import {
  buildConnectionTestReceipt,
  compileKotPrintPayload,
  compileReceiptPrintPayload,
} from '../lib/escpos-engine.js';
import {
  getDefaultCapabilitiesForProtocol,
  type PrinterCapabilitiesProfile,
  type PrinterConnectionType,
  type PrinterProtocolType,
} from '../lib/printer-registry.js';
import {
  DEFAULT_KOT_TEMPLATE_CONFIG,
  normalizePrintRoutingConfig,
} from '../lib/print-routing.js';
import { sanitizeRestaurantForRole } from '../lib/security.js';
import {
  bridgeHeartbeatSchema,
  bridgeJobAckSchema,
  createBridgeSchema,
  createPrinterSchema,
  kotTemplateUpdateSchema,
  pairBridgeSchema,
  parseUuidParam,
  printerConnectionStatusSchema,
  printRoutingUpdateSchema,
  updateFullPrinterSettingsSchema,
  updatePrinterSchema,
} from '../lib/validators.js';
import { encryptWhatsappToken } from '../lib/whatsapp-crypto.js';

export const printerRoutes = new Hono<AppEnv>();
export const bridgeAgentRoutes = new Hono<AppEnv>();

const PAIRING_CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const BRIDGE_ONLINE_WINDOW_MS = 90 * 1000;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function generatePairingCode(): string {
  const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `KNK-BRG-${raw}`;
}

function generateBridgeToken(): string {
  return `knk_brg_${crypto.randomBytes(32).toString('base64url')}`;
}

function sanitizePrinter<T extends { encryptedSecret?: string | null }>(row: T): Omit<T, 'encryptedSecret'> & { hasSecretCredential: boolean } {
  const { encryptedSecret, ...rest } = row;
  return {
    ...rest,
    hasSecretCredential: Boolean(encryptedSecret),
  };
}

function sanitizeBridge<
  T extends { tokenHash?: string | null; pairingCodeHash?: string | null; lastSeenAt?: Date | null; status: string },
>(row: T) {
  const { tokenHash, pairingCodeHash, ...rest } = row;
  const isRecentlySeen =
    row.lastSeenAt && Date.now() - new Date(row.lastSeenAt).getTime() <= BRIDGE_ONLINE_WINDOW_MS;
  const effectiveStatus =
    row.status === 'REVOKED'
      ? 'REVOKED'
      : row.status === 'PENDING_PAIRING'
        ? 'PENDING_PAIRING'
        : isRecentlySeen
          ? 'ONLINE'
          : 'OFFLINE';

  return {
    ...rest,
    status: effectiveStatus,
    isPaired: Boolean(tokenHash),
    hasActivePairingCode: Boolean(pairingCodeHash),
  };
}

function resolveCurrencyFormat(paise: number, currency: string): string {
  const value = (paise / 100).toFixed(2);
  return currency === 'USD' ? `$${value}` : `₹${value}`;
}

async function authenticateBridgeToken(authHeader: string | undefined) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || !token.startsWith('knk_brg_')) {
    return null;
  }
  const incomingHash = sha256Hex(token);
  const adminDb = getAdminDb();
  const [bridge] = await adminDb
    .select()
    .from(printBridges)
    .where(eq(printBridges.tokenHash, incomingHash))
    .limit(1);

  if (!bridge || bridge.status === 'REVOKED' || !bridge.tokenHash) {
    return null;
  }

  const a = Buffer.from(bridge.tokenHash, 'hex');
  const b = Buffer.from(incomingHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const ctx: TenantContext = {
    userId: bridge.id,
    displayName: `Bridge:${bridge.name}`,
    tenantId: bridge.restaurantId,
    role: 'OWNER',
  };
  return { bridge, ctx };
}

printerRoutes.get('/printers/overview', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [
    restaurantRows,
    printerRows,
    bridgeRows,
    lastSuccessRows,
    recentJobsRows,
    categoryRows,
    recentAuditRows,
  ] = await withTenantReadBatch(ctx, (db) => [
    db.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)),
    db
      .select()
      .from(restaurantPrinters)
      .where(eq(restaurantPrinters.restaurantId, ctx.tenantId))
      .orderBy(desc(restaurantPrinters.isDefault), restaurantPrinters.name),
    db
      .select()
      .from(printBridges)
      .where(eq(printBridges.restaurantId, ctx.tenantId))
      .orderBy(desc(printBridges.createdAt)),
    db
      .select()
      .from(printJobs)
      .where(and(eq(printJobs.restaurantId, ctx.tenantId), eq(printJobs.status, 'PRINTED')))
      .orderBy(desc(printJobs.createdAt))
      .limit(1),
    db
      .select({
        id: printJobs.id,
        billId: printJobs.billId,
        billNumber: bills.billNumber,
        printerId: printJobs.printerId,
        printerNameSnapshot: printJobs.printerNameSnapshot,
        printPurpose: printJobs.printPurpose,
        jobType: printJobs.jobType,
        printerRoute: printJobs.printerRoute,
        status: printJobs.status,
        attempts: printJobs.attempts,
        errorDetails: printJobs.errorDetails,
        createdAt: printJobs.createdAt,
      })
      .from(printJobs)
      .leftJoin(bills, eq(printJobs.billId, bills.id))
      .where(eq(printJobs.restaurantId, ctx.tenantId))
      .orderBy(desc(printJobs.createdAt))
      .limit(50),
    db
      .select()
      .from(categories)
      .where(and(eq(categories.restaurantId, ctx.tenantId), eq(categories.isActive, true)))
      .orderBy(categories.displayOrder),
    db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.restaurantId, ctx.tenantId),
          inArray(auditLogs.action, [
            'PRINTER_CREATED',
            'PRINTER_UPDATED',
            'PRINTER_DELETED',
            'PRINTER_SETTINGS_UPDATED',
            'PRINT_ROUTING_UPDATED',
            'KOT_TEMPLATE_UPDATED',
            'PRINT_BRIDGE_REGISTERED',
            'PRINT_BRIDGE_TOKEN_ROTATED',
            'PRINT_BRIDGE_REVOKED',
            'BILL_REPRINTED',
          ])
        )
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(20),
  ]);

  const rest = restaurantRows[0] ?? null;
  const printers = printerRows.map(sanitizePrinter);
  const bridges = bridgeRows.map(sanitizeBridge);

  const connectedCount = printers.filter((p) => p.connectionStatus === 'CONNECTED').length;
  const offlinePrinters = printers.filter((p) => p.connectionStatus === 'DISCONNECTED').length;
  const attentionPrinters = printers.filter(
    (p) =>
      p.connectionStatus === 'ERROR' ||
      p.connectionStatus === 'REQUIRES_SETUP' ||
      Boolean(p.lastError)
  ).length;

  const jobsToday = recentJobsRows.filter((j) => new Date(j.createdAt) >= todayStart);
  const failedJobsCount = recentJobsRows.filter((j) => j.status === 'FAILED').length;
  const pendingJobsCount = recentJobsRows.filter((j) =>
    ['PENDING', 'QUEUED', 'SENT'].includes(j.status)
  ).length;

  const defaultReceiptPrinter =
    printers.find((p) => p.id === rest?.defaultReceiptPrinterId) ||
    printers.find((p) => p.assignedRole === 'RECEIPT' && p.isDefault) ||
    null;
  const defaultKitchenPrinter =
    printers.find((p) => p.id === rest?.defaultKitchenPrinterId) ||
    printers.find((p) => p.assignedRole === 'KITCHEN' && p.isDefault) ||
    null;

  const routingConfig = normalizePrintRoutingConfig(rest?.printRoutingConfig, {
    defaultReceiptPrinterId: defaultReceiptPrinter?.id ?? null,
    defaultKitchenPrinterId: defaultKitchenPrinter?.id ?? null,
  });

  const onlineBridgeCount = bridges.filter((b) => b.status === 'ONLINE').length;
  const lastBridgeHeartbeat =
    bridges
      .map((b) => (b.lastSeenAt ? new Date(b.lastSeenAt).getTime() : 0))
      .sort((a, b) => b - a)[0] || null;

  const attentionItems: Array<{
    id: string;
    severity: 'ERROR' | 'WARNING' | 'INFO';
    category:
      | 'PRINTER_DISCONNECTED'
      | 'BRIDGE_UNAVAILABLE'
      | 'FAILED_PRINT_JOB'
      | 'UNASSIGNED_WORKFLOW'
      | 'CONFIG_ERROR';
    title: string;
    detail: string;
    targetPath: string;
    targetLabel: string;
  }> = [];

  for (const p of printers) {
    if (p.lastError || p.connectionStatus === 'ERROR') {
      attentionItems.push({
        id: `err_${p.id}`,
        severity: 'ERROR',
        category: 'CONFIG_ERROR',
        title: `${p.name} reported an error`,
        detail: p.lastError || 'Printer connection check failed or returned an error state.',
        targetPath: `/printer/devices/${p.id}`,
        targetLabel: 'Inspect Printer',
      });
    } else if (p.connectionStatus === 'DISCONNECTED') {
      attentionItems.push({
        id: `disc_${p.id}`,
        severity: 'WARNING',
        category: 'PRINTER_DISCONNECTED',
        title: `${p.name} is offline`,
        detail: `${p.connectionType} · ${p.location}. Reconnect or verify power & cabling.`,
        targetPath: `/printer/devices/${p.id}`,
        targetLabel: 'Diagnose',
      });
    } else if (p.connectionStatus === 'REQUIRES_SETUP') {
      attentionItems.push({
        id: `setup_${p.id}`,
        severity: 'WARNING',
        category: 'CONFIG_ERROR',
        title: `${p.name} requires verification`,
        detail: 'Run a connection check and test print before putting this printer into live service.',
        targetPath: `/printer/devices/${p.id}`,
        targetLabel: 'Verify Now',
      });
    }
  }

  const hasBridgeDependentPrinters = printers.some(
    (p) => p.connectionType !== 'BROWSER' && p.protocol !== 'BROWSER'
  );
  if (hasBridgeDependentPrinters && onlineBridgeCount === 0) {
    attentionItems.push({
      id: 'bridge_offline',
      severity: 'WARNING',
      category: 'BRIDGE_UNAVAILABLE',
      title: 'Kanak Local Print Bridge unavailable',
      detail:
        'No paired Print Bridge heartbeat detected in the last 90 seconds. Hardware ESC/POS jobs stay queued until a bridge connects.',
      targetPath: '/printer',
      targetLabel: 'Bridge Setup',
    });
  }

  if (failedJobsCount > 0) {
    attentionItems.push({
      id: 'failed_jobs',
      severity: 'ERROR',
      category: 'FAILED_PRINT_JOB',
      title: `${failedJobsCount} failed print job${failedJobsCount === 1 ? '' : 's'} need recovery`,
      detail: 'Review error details and retry safely from Print Activity without duplicating sales.',
      targetPath: '/printer/activity?status=FAILED',
      targetLabel: 'Open Print Activity',
    });
  }

  if (routingConfig.kot.enabled && !routingConfig.kot.primaryPrinterId && printers.length > 0) {
    attentionItems.push({
      id: 'unassigned_kot',
      severity: 'INFO',
      category: 'UNASSIGNED_WORKFLOW',
      title: 'Kitchen Order Ticket (KOT) destination unassigned',
      detail: 'Assign a primary kitchen printer in Print Routing or disable KOT workflow.',
      targetPath: '/printer/routing',
      targetLabel: 'Configure Routing',
    });
  }

  const recentActivity = [
    ...recentJobsRows.slice(0, 12).map((j) => ({
      id: `job_${j.id}`,
      kind:
        j.jobType === 'REPRINT'
          ? ('REPRINT' as const)
          : j.status === 'FAILED'
            ? ('FAILED_PRINT' as const)
            : ('PRINT_JOB' as const),
      title: `${j.jobType === 'REPRINT' ? 'Reprinted' : j.printPurpose} ${j.billNumber || 'Test Print'}`,
      subtitle: `${j.printerNameSnapshot || 'Browser Print'} · ${j.status}`,
      status: j.status,
      timestamp: j.createdAt,
    })),
    ...recentAuditRows.slice(0, 10).map((a) => ({
      id: `audit_${a.id}`,
      kind: 'CONFIG' as const,
      title: a.action.replaceAll('_', ' '),
      subtitle: `By ${a.actorName}${
        typeof a.metadata?.name === 'string' ? ` · ${a.metadata.name}` : ''
      }`,
      status: 'INFO',
      timestamp: a.createdAt,
    })),
  ]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 16);

  const overallStatus =
    connectedCount > 0
      ? 'CONNECTED'
      : printers.length > 0
        ? 'DISCONNECTED'
        : 'REQUIRES_SETUP';

  return c.json({
    overview: {
      totalPrinters: printers.length,
      connectedPrinters: connectedCount,
      offlinePrinters,
      attentionPrinters,
      disconnectedPrinters: offlinePrinters + attentionPrinters,
      jobsTodayCount: jobsToday.length,
      failedJobsCount,
      pendingJobsCount,
      defaultReceiptPrinter,
      defaultKitchenPrinter,
      lastSuccessfulPrint: lastSuccessRows[0] ?? null,
      connectionStatus: overallStatus,
      onlineBridgeCount,
      lastBridgeHeartbeat: lastBridgeHeartbeat ? new Date(lastBridgeHeartbeat).toISOString() : null,
    },
    printers,
    bridges,
    categories: categoryRows,
    routingConfig,
    kotTemplateConfig: rest?.kotTemplateConfig ?? DEFAULT_KOT_TEMPLATE_CONFIG,
    attentionItems,
    recentActivity,
    restaurant: sanitizeRestaurantForRole(rest, ctx.role),
  });
});

printerRoutes.get('/printers/routing', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const [restaurantRows, printerRows, categoryRows] = await withTenantReadBatch(ctx, (db) => [
    db.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)),
    db
      .select()
      .from(restaurantPrinters)
      .where(eq(restaurantPrinters.restaurantId, ctx.tenantId))
      .orderBy(restaurantPrinters.name),
    db
      .select()
      .from(categories)
      .where(and(eq(categories.restaurantId, ctx.tenantId), eq(categories.isActive, true)))
      .orderBy(categories.displayOrder),
  ]);

  const rest = restaurantRows[0] ?? null;
  const printers = printerRows.map(sanitizePrinter);
  const routingConfig = normalizePrintRoutingConfig(rest?.printRoutingConfig, {
    defaultReceiptPrinterId: rest?.defaultReceiptPrinterId ?? null,
    defaultKitchenPrinterId: rest?.defaultKitchenPrinterId ?? null,
  });

  return c.json({
    routingConfig,
    categories: categoryRows,
    printers,
  });
});

printerRoutes.put('/printers/routing', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = printRoutingUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid routing configuration' }, 400);
  }

  const input = parsed.data;
  const outcome = await withTenantTx(ctx, async (tx) => {
    const ownedPrinters = await tx
      .select({ id: restaurantPrinters.id })
      .from(restaurantPrinters)
      .where(eq(restaurantPrinters.restaurantId, ctx.tenantId));
    const validIds = new Set(ownedPrinters.map((p) => p.id));

    const referencedIds = [
      input.routingConfig.receipt.primaryPrinterId,
      input.routingConfig.receipt.backupPrinterId,
      ...input.routingConfig.receipt.extraPrinterIds,
      input.routingConfig.kot.primaryPrinterId,
      input.routingConfig.kot.backupPrinterId,
      ...input.routingConfig.kot.extraPrinterIds,
      input.routingConfig.bar.primaryPrinterId,
      input.routingConfig.bar.backupPrinterId,
      ...input.routingConfig.bar.extraPrinterIds,
      input.routingConfig.packing.primaryPrinterId,
      input.routingConfig.packing.backupPrinterId,
      ...input.routingConfig.packing.extraPrinterIds,
      ...(input.categoryAssignments || []).map((ca) => ca.printerId),
    ].filter((id): id is string => Boolean(id));

    for (const refId of referencedIds) {
      if (!validIds.has(refId)) {
        return { error: 'One or more assigned printers do not belong to this restaurant', status: 400 as const };
      }
    }

    const [updatedRest] = await tx
      .update(restaurants)
      .set({
        printRoutingConfig: input.routingConfig,
        defaultReceiptPrinterId: input.routingConfig.receipt.primaryPrinterId ?? null,
        defaultKitchenPrinterId: input.routingConfig.kot.primaryPrinterId ?? null,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, ctx.tenantId))
      .returning();

    for (const ca of input.categoryAssignments || []) {
      await tx
        .update(categories)
        .set({ printerId: ca.printerId ?? null, updatedAt: new Date() })
        .where(and(eq(categories.id, ca.categoryId), eq(categories.restaurantId, ctx.tenantId)));
    }

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'PRINT_ROUTING_UPDATED',
      entityType: 'RESTAURANT',
      entityId: ctx.tenantId,
      metadata: {
        categoryAssignmentsCount: input.categoryAssignments?.length ?? 0,
      },
    });

    const updatedCats = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.restaurantId, ctx.tenantId), eq(categories.isActive, true)))
      .orderBy(categories.displayOrder);

    return {
      routingConfig: input.routingConfig,
      categories: updatedCats,
      restaurant: sanitizeRestaurantForRole(updatedRest, ctx.role),
      status: 200 as const,
    };
  });

  if ('error' in outcome) return c.json({ error: outcome.error }, outcome.status);
  return c.json(outcome);
});

printerRoutes.put('/printers/kot-template', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = kotTemplateUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid KOT template' }, 400);
  }

  const [updated] = await withTenantTx(ctx, async (tx) => {
    const rows = await tx
      .update(restaurants)
      .set({
        kotTemplateConfig: parsed.data,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, ctx.tenantId))
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'KOT_TEMPLATE_UPDATED',
      entityType: 'RESTAURANT',
      entityId: ctx.tenantId,
      metadata: { paperWidth: parsed.data.paperWidth, stationLabel: parsed.data.stationLabel },
    });

    return rows;
  });

  return c.json({
    kotTemplateConfig: updated?.kotTemplateConfig ?? parsed.data,
    restaurant: sanitizeRestaurantForRole(updated, ctx.role),
  });
});

printerRoutes.get('/printers/:id', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid printer ID' }, 400);

  const [printerRows, jobRows, attemptRows, catRows, bridgeRows, restRows] =
    await withTenantReadBatch(ctx, (db) => [
      db
        .select()
        .from(restaurantPrinters)
        .where(and(eq(restaurantPrinters.id, id), eq(restaurantPrinters.restaurantId, ctx.tenantId)))
        .limit(1),
      db
        .select({
          id: printJobs.id,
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
          errorDetails: printJobs.errorDetails,
          acknowledgedAt: printJobs.acknowledgedAt,
          createdAt: printJobs.createdAt,
          updatedAt: printJobs.updatedAt,
        })
        .from(printJobs)
        .leftJoin(bills, eq(printJobs.billId, bills.id))
        .where(and(eq(printJobs.printerId, id), eq(printJobs.restaurantId, ctx.tenantId)))
        .orderBy(desc(printJobs.createdAt))
        .limit(30),
      db
        .select()
        .from(printJobAttempts)
        .where(and(eq(printJobAttempts.printerId, id), eq(printJobAttempts.restaurantId, ctx.tenantId)))
        .orderBy(desc(printJobAttempts.createdAt))
        .limit(30),
      db
        .select()
        .from(categories)
        .where(and(eq(categories.printerId, id), eq(categories.restaurantId, ctx.tenantId))),
      db
        .select()
        .from(printBridges)
        .where(eq(printBridges.restaurantId, ctx.tenantId)),
      db.select().from(restaurants).where(eq(restaurants.id, ctx.tenantId)).limit(1),
    ]);

  const printer = printerRows[0];
  if (!printer) return c.json({ error: 'Printer not found' }, 404);

  const rest = restRows[0] ?? null;
  const bridges = bridgeRows.map(sanitizeBridge);
  const linkedBridge =
    bridges.find((b) => b.id === printer.connectionConfig?.bridgeId) ||
    bridges.find((b) => b.status === 'ONLINE') ||
    bridges[0] ||
    null;

  return c.json({
    printer: sanitizePrinter(printer),
    assignedCategories: catRows,
    recentJobs: jobRows,
    attempts: attemptRows,
    bridge: linkedBridge,
    routingConfig: normalizePrintRoutingConfig(rest?.printRoutingConfig, {
      defaultReceiptPrinterId: rest?.defaultReceiptPrinterId ?? null,
      defaultKitchenPrinterId: rest?.defaultKitchenPrinterId ?? null,
    }),
  });
});

printerRoutes.post('/printers', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = createPrinterSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid printer configuration' }, 400);
  }

  const input = parsed.data;
  const capabilities =
    input.capabilities ?? getDefaultCapabilitiesForProtocol(input.protocol, input.paperWidth);

  const created = await withTenantTx(ctx, async (tx) => {
    if (input.isDefault) {
      await tx
        .update(restaurantPrinters)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(restaurantPrinters.restaurantId, ctx.tenantId),
            eq(restaurantPrinters.assignedRole, input.assignedRole)
          )
        );
    }

    const initialStatus =
      input.connectionType === 'BROWSER' ? 'CONNECTED' : 'REQUIRES_SETUP';

    const [printer] = await tx
      .insert(restaurantPrinters)
      .values({
        restaurantId: ctx.tenantId,
        name: input.name,
        manufacturer: input.manufacturer,
        model: input.model,
        modelMatchType: input.modelMatchType,
        connectionType: input.connectionType,
        protocol: input.protocol,
        paperWidth: input.paperWidth,
        location: input.location ?? 'Main Counter',
        assignedRole: input.assignedRole,
        assignedPurposes:
          input.assignedPurposes && input.assignedPurposes.length > 0
            ? input.assignedPurposes
            : [input.assignedRole],
        isDefault: input.isDefault,
        backupPrinterId: input.backupPrinterId ?? null,
        connectionConfig: input.connectionConfig ?? {},
        encryptedSecret: input.secretCredential
          ? encryptWhatsappToken(input.secretCredential)
          : null,
        capabilities,
        connectionStatus: initialStatus,
      })
      .returning();

    if (input.isDefault && (input.assignedRole === 'RECEIPT' || input.assignedRole === 'KITCHEN')) {
      await tx
        .update(restaurants)
        .set({
          ...(input.assignedRole === 'RECEIPT'
            ? {
                defaultReceiptPrinterId: printer.id,
                printerName: printer.name,
                receiptPaperWidth: printer.paperWidth,
                printerRoute: printer.connectionType === 'BROWSER' ? 'BROWSER' : 'EDGE_HUB',
              }
            : {
                defaultKitchenPrinterId: printer.id,
              }),
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, ctx.tenantId));
    }

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'PRINTER_CREATED',
      entityType: 'PRINTER',
      entityId: printer.id,
      metadata: {
        name: printer.name,
        manufacturer: printer.manufacturer,
        model: printer.model,
        connectionType: printer.connectionType,
        protocol: printer.protocol,
        assignedRole: printer.assignedRole,
      },
    });

    return printer;
  });

  return c.json({ printer: sanitizePrinter(created) }, 201);
});

printerRoutes.patch('/printers/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid printer ID' }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = updatePrinterSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid printer update' }, 400);
  }
  const input = parsed.data;

  const updated = await withTenantTx(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(restaurantPrinters)
      .where(and(eq(restaurantPrinters.id, id), eq(restaurantPrinters.restaurantId, ctx.tenantId)));

    if (!existing) return null;

    const targetRole = input.assignedRole ?? existing.assignedRole;
    if (input.isDefault) {
      await tx
        .update(restaurantPrinters)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(restaurantPrinters.restaurantId, ctx.tenantId),
            eq(restaurantPrinters.assignedRole, targetRole)
          )
        );
    }

    const [row] = await tx
      .update(restaurantPrinters)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.manufacturer !== undefined ? { manufacturer: input.manufacturer } : {}),
        ...(input.model !== undefined ? { model: input.model } : {}),
        ...(input.modelMatchType !== undefined ? { modelMatchType: input.modelMatchType } : {}),
        ...(input.connectionType !== undefined ? { connectionType: input.connectionType } : {}),
        ...(input.protocol !== undefined ? { protocol: input.protocol } : {}),
        ...(input.paperWidth !== undefined ? { paperWidth: input.paperWidth } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.assignedRole !== undefined ? { assignedRole: input.assignedRole } : {}),
        ...(input.assignedPurposes !== undefined
          ? { assignedPurposes: input.assignedPurposes }
          : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        ...(input.backupPrinterId !== undefined ? { backupPrinterId: input.backupPrinterId } : {}),
        ...(input.connectionConfig !== undefined
          ? { connectionConfig: { ...existing.connectionConfig, ...input.connectionConfig } }
          : {}),
        ...(input.capabilities !== undefined ? { capabilities: input.capabilities } : {}),
        ...(input.secretCredential !== undefined
          ? {
              encryptedSecret: input.secretCredential
                ? encryptWhatsappToken(input.secretCredential)
                : null,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(restaurantPrinters.id, id), eq(restaurantPrinters.restaurantId, ctx.tenantId)))
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'PRINTER_UPDATED',
      entityType: 'PRINTER',
      entityId: row.id,
      metadata: { name: row.name, connectionType: row.connectionType, protocol: row.protocol },
    });

    return row;
  });

  if (!updated) return c.json({ error: 'Printer not found' }, 404);
  return c.json({ printer: sanitizePrinter(updated) });
});

printerRoutes.post('/printers/:id/set-default', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid printer ID' }, 400);

  const result = await withTenantTx(ctx, async (tx) => {
    const [target] = await tx
      .select()
      .from(restaurantPrinters)
      .where(and(eq(restaurantPrinters.id, id), eq(restaurantPrinters.restaurantId, ctx.tenantId)));

    if (!target) return null;

    await tx
      .update(restaurantPrinters)
      .set({ isDefault: false, updatedAt: new Date() })
      .where(
        and(
          eq(restaurantPrinters.restaurantId, ctx.tenantId),
          eq(restaurantPrinters.assignedRole, target.assignedRole)
        )
      );

    const [updated] = await tx
      .update(restaurantPrinters)
      .set({ isDefault: true, updatedAt: new Date() })
      .where(and(eq(restaurantPrinters.id, id), eq(restaurantPrinters.restaurantId, ctx.tenantId)))
      .returning();

    if (target.assignedRole === 'RECEIPT' || target.assignedRole === 'KITCHEN') {
      await tx
        .update(restaurants)
        .set({
          ...(target.assignedRole === 'RECEIPT'
            ? {
                defaultReceiptPrinterId: updated.id,
                printerName: updated.name,
                receiptPaperWidth: updated.paperWidth,
                printerRoute: updated.connectionType === 'BROWSER' ? 'BROWSER' : 'EDGE_HUB',
              }
            : {
                defaultKitchenPrinterId: updated.id,
              }),
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, ctx.tenantId));
    }

    return updated;
  });

  if (!result) return c.json({ error: 'Printer not found' }, 404);
  return c.json({ printer: sanitizePrinter(result) });
});

printerRoutes.post('/printers/:id/connection-status', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid printer ID' }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = printerConnectionStatusSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid status update' }, 400);
  }

  const { connectionStatus, lastError, verifiedBy } = parsed.data;

  // Never allow claiming CONNECTED without an authentic verification event
  if (connectionStatus === 'CONNECTED' && verifiedBy === 'MANUAL_DISCONNECT') {
    return c.json({ error: 'Cannot mark printer connected without an actual connection check' }, 400);
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(restaurantPrinters)
      .set({
        connectionStatus,
        lastError: lastError ?? null,
        ...(connectionStatus === 'CONNECTED' ? { lastConnectedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(restaurantPrinters.id, id), eq(restaurantPrinters.restaurantId, ctx.tenantId)))
      .returning();

    return row ?? null;
  });

  if (!updated) return c.json({ error: 'Printer not found' }, 404);
  return c.json({ printer: sanitizePrinter(updated) });
});

printerRoutes.post('/printers/:id/test-print', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid printer ID' }, 400);

  const result = await withTenantTx(ctx, async (tx) => {
    const [printer] = await tx
      .select()
      .from(restaurantPrinters)
      .where(and(eq(restaurantPrinters.id, id), eq(restaurantPrinters.restaurantId, ctx.tenantId)));

    if (!printer) return { error: 'Printer not found', status: 404 as const };

    const [rest] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));

    const compiled = buildConnectionTestReceipt({
      restaurantName: rest?.name || 'KANAK POS Restaurant',
      dateTimeText: new Date().toLocaleString('en-IN', {
        timeZone: rest?.timezone || 'Asia/Kolkata',
      }),
      paperWidth: (printer.paperWidth === '58mm' ? '58mm' : '80mm'),
      connectionType: printer.connectionType as PrinterConnectionType,
      protocol: printer.protocol as PrinterProtocolType,
      capabilities: printer.capabilities as PrinterCapabilitiesProfile,
      enableCutCommand: rest?.enableCutCommand ?? true,
    });

    const requiresBridge =
      printer.connectionType !== 'BROWSER' && printer.protocol !== 'BROWSER';

    const [job] = await tx
      .insert(printJobs)
      .values({
        restaurantId: ctx.tenantId,
        billId: null,
        printerId: printer.id,
        printerNameSnapshot: printer.name,
        printPurpose: 'TEST',
        protocol: printer.protocol,
        jobType: 'TEST',
        printerRoute: requiresBridge ? 'EDGE_HUB' : 'BROWSER',
        paperWidth: printer.paperWidth,
        status: requiresBridge ? 'QUEUED' : 'SENT',
        attempts: 1,
        triggeredByUserId: ctx.userId,
      })
      .returning();

    await tx.insert(printJobAttempts).values({
      restaurantId: ctx.tenantId,
      printJobId: job.id,
      printerId: printer.id,
      attemptNumber: 1,
      status: requiresBridge ? 'PENDING' : 'SENT',
      adapter: requiresBridge ? `BRIDGE_${printer.connectionType}` : 'BROWSER',
    });

    return {
      job,
      printer: sanitizePrinter(printer),
      compiled,
      status: 201 as const,
    };
  });

  if ('error' in result) return c.json({ error: result.error }, result.status);
  return c.json(result, result.status);
});

printerRoutes.delete('/printers/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid printer ID' }, 400);

  const deleted = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .delete(restaurantPrinters)
      .where(and(eq(restaurantPrinters.id, id), eq(restaurantPrinters.restaurantId, ctx.tenantId)))
      .returning();

    if (!row) return null;

    await tx
      .update(restaurants)
      .set({
        defaultReceiptPrinterId: sql`CASE WHEN default_receipt_printer_id = ${id} THEN NULL ELSE default_receipt_printer_id END`,
        defaultKitchenPrinterId: sql`CASE WHEN default_kitchen_printer_id = ${id} THEN NULL ELSE default_kitchen_printer_id END`,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, ctx.tenantId));

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'PRINTER_DELETED',
      entityType: 'PRINTER',
      entityId: row.id,
      metadata: { name: row.name, manufacturer: row.manufacturer, model: row.model },
    });

    return row;
  });

  if (!deleted) return c.json({ error: 'Printer not found' }, 404);
  return c.json({ deleted: sanitizePrinter(deleted) });
});

printerRoutes.put('/printers/settings', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = updateFullPrinterSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid printer settings' }, 400);
  }

  const input = parsed.data;
  const updated = await withTenantTx(ctx, async (tx) => {
    if (input.defaultReceiptPrinterId) {
      const [p] = await tx
        .select({ id: restaurantPrinters.id })
        .from(restaurantPrinters)
        .where(
          and(
            eq(restaurantPrinters.id, input.defaultReceiptPrinterId),
            eq(restaurantPrinters.restaurantId, ctx.tenantId)
          )
        );
      if (!p) throw new Error('Selected default receipt printer does not belong to this restaurant');
    }
    if (input.defaultKitchenPrinterId) {
      const [p] = await tx
        .select({ id: restaurantPrinters.id })
        .from(restaurantPrinters)
        .where(
          and(
            eq(restaurantPrinters.id, input.defaultKitchenPrinterId),
            eq(restaurantPrinters.restaurantId, ctx.tenantId)
          )
        );
      if (!p) throw new Error('Selected default kitchen printer does not belong to this restaurant');
    }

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
        defaultReceiptPrinterId: input.defaultReceiptPrinterId ?? null,
        defaultKitchenPrinterId: input.defaultKitchenPrinterId ?? null,
        autoPrintAfterBilling: input.autoPrintAfterBilling,
        printCopies: input.printCopies,
        enableCutCommand: input.enableCutCommand,
        showReceiptLogo: input.showReceiptLogo,
        showReceiptAddress: input.showReceiptAddress,
        showReceiptInvoiceNumber: input.showReceiptInvoiceNumber,
        showReceiptPaymentDetails: input.showReceiptPaymentDetails,
        showReceiptGstDetails: input.showReceiptGstDetails ?? true,
        showReceiptCustomerInfo: input.showReceiptCustomerInfo ?? true,
        showReceiptCashierInfo: input.showReceiptCashierInfo ?? true,
        showReceiptQrCode: input.showReceiptQrCode,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, ctx.tenantId))
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'PRINTER_SETTINGS_UPDATED',
      entityType: 'RESTAURANT',
      entityId: ctx.tenantId,
      metadata: {
        paperWidth: input.receiptPaperWidth,
        autoPrintAfterBilling: input.autoPrintAfterBilling,
        printCopies: input.printCopies,
      },
    });

    return row;
  }).catch((err) => ({ error: err instanceof Error ? err.message : 'Failed to update printer settings' }));

  if ('error' in updated) {
    return c.json({ error: updated.error }, 400);
  }
  return c.json({ restaurant: sanitizeRestaurantForRole(updated, ctx.role) });
});

// ---- Print Bridges Management ----

printerRoutes.get('/print-bridges', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const [rows] = await withTenantReadBatch(ctx, (db) => [
    db
      .select()
      .from(printBridges)
      .where(eq(printBridges.restaurantId, ctx.tenantId))
      .orderBy(desc(printBridges.createdAt)),
  ]);
  return c.json({ bridges: rows.map(sanitizeBridge) });
});

printerRoutes.post('/print-bridges', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = createBridgeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid bridge input' }, 400);
  }

  const pairingCode = generatePairingCode();
  const pairingCodeHash = sha256Hex(pairingCode);
  const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS);
  const normalizedName = parsed.data.name.trim();

  const created = await withTenantTx(ctx, async (tx) => {
    // Prevent duplicate PENDING_PAIRING rows for the same bridge name or stale pending codes
    const existingPending = await tx
      .select()
      .from(printBridges)
      .where(
        and(
          eq(printBridges.restaurantId, ctx.tenantId),
          eq(printBridges.status, 'PENDING_PAIRING')
        )
      );

    const matchingPending = existingPending.find(
      (b) => b.name.trim().toLowerCase() === normalizedName.toLowerCase()
    );

    if (matchingPending) {
      const [refreshed] = await tx
        .update(printBridges)
        .set({
          name: normalizedName,
          platform: parsed.data.platform,
          localEndpoint: parsed.data.localEndpoint,
          pairingCodeHash,
          pairingCodeExpiresAt: expiresAt,
          updatedAt: new Date(),
        })
        .where(
          and(eq(printBridges.id, matchingPending.id), eq(printBridges.restaurantId, ctx.tenantId))
        )
        .returning();

      await tx.insert(auditLogs).values({
        restaurantId: ctx.tenantId,
        actorUserId: ctx.userId,
        actorName: ctx.displayName,
        action: 'PRINT_BRIDGE_TOKEN_ROTATED',
        entityType: 'PRINT_BRIDGE',
        entityId: refreshed.id,
        metadata: { name: refreshed.name, deduplicatedPending: true },
      });

      return refreshed;
    }

    const [row] = await tx
      .insert(printBridges)
      .values({
        restaurantId: ctx.tenantId,
        name: normalizedName,
        platform: parsed.data.platform,
        localEndpoint: parsed.data.localEndpoint,
        status: 'PENDING_PAIRING',
        pairingCodeHash,
        pairingCodeExpiresAt: expiresAt,
      })
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'PRINT_BRIDGE_REGISTERED',
      entityType: 'PRINT_BRIDGE',
      entityId: row.id,
      metadata: { name: row.name, platform: row.platform },
    });

    return row;
  });

  return c.json(
    {
      bridge: sanitizeBridge(created),
      pairingCode,
      expiresAt: expiresAt.toISOString(),
    },
    201
  );
});

printerRoutes.post('/print-bridges/:id/rotate-pairing', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid bridge ID' }, 400);

  const pairingCode = generatePairingCode();
  const pairingCodeHash = sha256Hex(pairingCode);
  const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS);

  const updated = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(printBridges)
      .set({
        status: 'PENDING_PAIRING',
        tokenHash: null,
        pairingCodeHash,
        pairingCodeExpiresAt: expiresAt,
        updatedAt: new Date(),
      })
      .where(and(eq(printBridges.id, id), eq(printBridges.restaurantId, ctx.tenantId)))
      .returning();

    if (row) {
      await tx.insert(auditLogs).values({
        restaurantId: ctx.tenantId,
        actorUserId: ctx.userId,
        actorName: ctx.displayName,
        action: 'PRINT_BRIDGE_TOKEN_ROTATED',
        entityType: 'PRINT_BRIDGE',
        entityId: row.id,
        metadata: { name: row.name },
      });
    }
    return row ?? null;
  });

  if (!updated) return c.json({ error: 'Print bridge not found' }, 404);
  return c.json({
    bridge: sanitizeBridge(updated),
    pairingCode,
    expiresAt: expiresAt.toISOString(),
  });
});

printerRoutes.post('/print-bridges/:id/revoke', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid bridge ID' }, 400);

  const updated = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(printBridges)
      .set({
        status: 'REVOKED',
        tokenHash: null,
        pairingCodeHash: null,
        pairingCodeExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(printBridges.id, id), eq(printBridges.restaurantId, ctx.tenantId)))
      .returning();

    if (row) {
      await tx.insert(auditLogs).values({
        restaurantId: ctx.tenantId,
        actorUserId: ctx.userId,
        actorName: ctx.displayName,
        action: 'PRINT_BRIDGE_REVOKED',
        entityType: 'PRINT_BRIDGE',
        entityId: row.id,
        metadata: { name: row.name },
      });
    }
    return row ?? null;
  });

  if (!updated) return c.json({ error: 'Print bridge not found' }, 404);
  return c.json({ bridge: sanitizeBridge(updated) });
});

printerRoutes.delete('/print-bridges/:id', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const id = parseUuidParam(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid bridge ID' }, 400);

  const deleted = await withTenantTx(ctx, async (tx) => {
    const [row] = await tx
      .delete(printBridges)
      .where(and(eq(printBridges.id, id), eq(printBridges.restaurantId, ctx.tenantId)))
      .returning();
    return row ?? null;
  });

  if (!deleted) return c.json({ error: 'Print bridge not found' }, 404);
  return c.json({ deleted: sanitizeBridge(deleted) });
});

// ---- Public/Token-Authenticated Local Kanak Print Bridge Endpoints ----

bridgeAgentRoutes.post('/print-bridge-agent/pair', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = pairBridgeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid pairing payload' }, 400);
  }

  const codeHash = sha256Hex(parsed.data.pairingCode.trim().toUpperCase());
  const adminDb = getAdminDb();

  const [match] = await adminDb
    .select()
    .from(printBridges)
    .where(eq(printBridges.pairingCodeHash, codeHash))
    .limit(1);

  if (!match || !match.pairingCodeExpiresAt || match.pairingCodeExpiresAt < new Date()) {
    return c.json({ error: 'Invalid or expired pairing code. Generate a fresh pairing code in Kanak POS.' }, 401);
  }

  const rawToken = generateBridgeToken();
  const nextTokenHash = sha256Hex(rawToken);

  const [updated] = await adminDb
    .update(printBridges)
    .set({
      name: parsed.data.bridgeName || match.name,
      platform: parsed.data.platform || match.platform,
      appVersion: parsed.data.appVersion || match.appVersion,
      status: 'ONLINE',
      tokenHash: nextTokenHash,
      pairingCodeHash: null,
      pairingCodeExpiresAt: null,
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(printBridges.id, match.id))
    .returning();

  return c.json({
    bridgeId: updated.id,
    restaurantId: updated.restaurantId,
    bridgeName: updated.name,
    bridgeToken: rawToken,
  });
});

bridgeAgentRoutes.post('/print-bridge-agent/heartbeat', async (c) => {
  const auth = await authenticateBridgeToken(c.req.header('Authorization'));
  if (!auth) {
    return c.json({ error: 'Unauthorized or revoked bridge token' }, 401);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = bridgeHeartbeatSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid heartbeat payload' }, 400);
  }

  await withTenantTx(auth.ctx, async (tx) => {
    await tx
      .update(printBridges)
      .set({
        status: 'ONLINE',
        appVersion: parsed.data.appVersion || auth.bridge.appVersion,
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(printBridges.id, auth.bridge.id), eq(printBridges.restaurantId, auth.ctx.tenantId)));

    for (const ps of parsed.data.printerStates || []) {
      await tx
        .update(restaurantPrinters)
        .set({
          connectionStatus: ps.connectionStatus,
          lastError: ps.lastError ?? null,
          ...(ps.connectionStatus === 'CONNECTED' ? { lastConnectedAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(restaurantPrinters.id, ps.printerId),
            eq(restaurantPrinters.restaurantId, auth.ctx.tenantId)
          )
        );
    }
  });

  return c.json({ ok: true, restaurantId: auth.ctx.tenantId });
});

bridgeAgentRoutes.get('/print-bridge-agent/jobs', async (c) => {
  const auth = await authenticateBridgeToken(c.req.header('Authorization'));
  if (!auth) {
    return c.json({ error: 'Unauthorized or revoked bridge token' }, 401);
  }

  const jobs = await withTenantTx(auth.ctx, async (tx) => {
    const [rest] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, auth.ctx.tenantId));

    const queued = await tx
      .select()
      .from(printJobs)
      .where(
        and(
          eq(printJobs.restaurantId, auth.ctx.tenantId),
          eq(printJobs.printerRoute, 'EDGE_HUB'),
          inArray(printJobs.status, ['QUEUED', 'PENDING'])
        )
      )
      .orderBy(printJobs.createdAt)
      .limit(10);

    if (!queued.length) return [];

    // Atomically mark claimed jobs SENT so concurrent serverless polls cannot double-print the same job
    const pulledIds = queued.map((j) => j.id);
    await tx
      .update(printJobs)
      .set({ status: 'SENT', updatedAt: new Date() })
      .where(and(eq(printJobs.restaurantId, auth.ctx.tenantId), inArray(printJobs.id, pulledIds)));

    const printers = await tx
      .select()
      .from(restaurantPrinters)
      .where(eq(restaurantPrinters.restaurantId, auth.ctx.tenantId));
    const printerMap = new Map(printers.map((p) => [p.id, p]));

    const billIds = queued.map((j) => j.billId).filter((id): id is string => Boolean(id));
    const billRows = billIds.length
      ? await tx
          .select()
          .from(bills)
          .where(and(eq(bills.restaurantId, auth.ctx.tenantId), inArray(bills.id, billIds)))
      : [];
    const billMap = new Map(billRows.map((b) => [b.id, b]));

    const itemRows = billIds.length
      ? await tx
          .select()
          .from(billItems)
          .where(and(eq(billItems.restaurantId, auth.ctx.tenantId), inArray(billItems.billId, billIds)))
      : [];

    const itemsByBill = new Map<string, typeof itemRows>();
    for (const item of itemRows) {
      const list = itemsByBill.get(item.billId) || [];
      list.push(item);
      itemsByBill.set(item.billId, list);
    }

    return queued.map((job) => {
      const printer = job.printerId ? printerMap.get(job.printerId) : undefined;
      const protocol = (printer?.protocol || job.protocol || 'ESC_POS') as PrinterProtocolType;
      const capabilities = (printer?.capabilities ||
        getDefaultCapabilitiesForProtocol(
          protocol,
          job.paperWidth === '58mm' ? '58mm' : '80mm'
        )) as PrinterCapabilitiesProfile;

      let compiled;
      if (job.jobType === 'TEST') {
        compiled = buildConnectionTestReceipt({
          restaurantName: rest?.name || 'KANAK POS',
          dateTimeText: new Date().toLocaleString('en-IN', {
            timeZone: rest?.timezone || 'Asia/Kolkata',
          }),
          paperWidth: job.paperWidth === '58mm' ? '58mm' : '80mm',
          connectionType: (printer?.connectionType || 'WINDOWS_DRIVER') as PrinterConnectionType,
          protocol,
          capabilities,
          enableCutCommand: rest?.enableCutCommand ?? true,
        });
      } else if (
        job.printPurpose === 'KOT' ||
        job.printPurpose === 'KITCHEN' ||
        job.printPurpose === 'BAR'
      ) {
        const bill = job.billId ? billMap.get(job.billId) : undefined;
        const lines = job.billId ? itemsByBill.get(job.billId) || [] : [];
        const kotCfg = {
          ...DEFAULT_KOT_TEMPLATE_CONFIG,
          ...((rest?.kotTemplateConfig as Record<string, unknown> | null) || {}),
        };
        compiled = compileKotPrintPayload(
          {
            kotNumber: bill?.billNumber || job.id.slice(0, 8).toUpperCase(),
            orderType: bill?.orderType || 'DINE IN',
            tableName: bill?.tableNameSnapshot || null,
            dateTimeText: new Date(bill?.finalizedAt || bill?.createdAt || job.createdAt).toLocaleString(
              'en-IN',
              { timeZone: rest?.timezone || 'Asia/Kolkata' }
            ),
            stationName:
              job.printPurpose === 'BAR' ? 'BAR STATION' : kotCfg.stationLabel || 'MAIN KITCHEN',
            headerTitle: kotCfg.headerTitle || 'KITCHEN ORDER TICKET',
            specialInstructions: bill?.billNote || null,
            items: lines.map((li) => ({
              name: li.itemNameSnapshot,
              quantity: li.quantity,
            })),
            paperWidth: job.paperWidth === '58mm' ? '58mm' : '80mm',
            fontSize: kotCfg.fontSize === 'LARGE' ? 'LARGE' : 'NORMAL',
            showKotNumber: kotCfg.showKotNumber,
            showOrderType: kotCfg.showOrderType,
            showTableNumber: kotCfg.showTableNumber,
            showTimestamp: kotCfg.showTimestamp,
            showStationName: kotCfg.showStationName,
            enableCutCommand: kotCfg.enableCutCommand,
            footerText: kotCfg.footerText || '',
          },
          capabilities
        );
      } else {
        const bill = job.billId ? billMap.get(job.billId) : undefined;
        const lines = job.billId ? itemsByBill.get(job.billId) || [] : [];
        const cur = bill?.currency || rest?.currency || 'INR';

        compiled = compileReceiptPrintPayload(
          {
            restaurantName: rest?.name || 'KANAK POS',
            address: rest?.showReceiptAddress !== false ? rest?.address : null,
            phone: rest?.showPhoneOnReceipt !== false ? rest?.phone : null,
            gstin: rest?.showGstinOnReceipt !== false ? rest?.gstin : null,
            fssaiNumber: rest?.showFssaiOnReceipt !== false ? rest?.fssaiNumber : null,
            billNumber: bill?.billNumber || 'DRAFT',
            dateTimeText: new Date(bill?.finalizedAt || bill?.createdAt || job.createdAt).toLocaleString(
              'en-IN',
              { timeZone: rest?.timezone || 'Asia/Kolkata' }
            ),
            statusLabel: bill?.status,
            customerName: bill?.customerName,
            paymentMethod: bill?.paymentMethod,
            items: lines.map((li) => ({
              name: li.itemNameSnapshot,
              quantity: li.quantity,
              unitPriceFormatted: resolveCurrencyFormat(li.unitPricePaiseSnapshot, cur),
              lineTotalFormatted: resolveCurrencyFormat(li.lineTotalPaise, cur),
            })),
            subtotalFormatted: resolveCurrencyFormat(bill?.subtotalPaise ?? 0, cur),
            discountFormatted:
              bill && bill.discountPaise > 0
                ? `-${resolveCurrencyFormat(bill.discountPaise, cur)}`
                : null,
            taxLines:
              bill && bill.taxPaise > 0
                ? bill.splitGstSnapshot
                  ? [
                      { label: 'CGST', amountFormatted: resolveCurrencyFormat(bill.cgstPaise, cur) },
                      { label: 'SGST', amountFormatted: resolveCurrencyFormat(bill.sgstPaise, cur) },
                    ]
                  : [
                      {
                        label: bill.taxLabelSnapshot || 'GST',
                        amountFormatted: resolveCurrencyFormat(bill.taxPaise, cur),
                      },
                    ]
                : [],
            roundOffFormatted:
              bill && bill.roundOffPaise !== 0
                ? resolveCurrencyFormat(bill.roundOffPaise, cur)
                : null,
            totalFormatted: resolveCurrencyFormat(bill?.totalPaise ?? 0, cur),
            footerText: rest?.receiptFooter || 'Thank you for dining with us!',
            paperWidth: job.paperWidth === '58mm' ? '58mm' : '80mm',
            alignment: rest?.receiptAlignment === 'LEFT' ? 'LEFT' : 'CENTER',
            showAddress: rest?.showReceiptAddress ?? true,
            showInvoiceNumber: rest?.showReceiptInvoiceNumber ?? true,
            showPaymentDetails: rest?.showReceiptPaymentDetails ?? true,
            showQrCode: rest?.showReceiptQrCode ?? false,
            enableCutCommand: rest?.enableCutCommand ?? true,
            copies: rest?.printCopies ?? 1,
          },
          { protocol, capabilities }
        );
      }

      return {
        jobId: job.id,
        billId: job.billId,
        jobType: job.jobType,
        paperWidth: job.paperWidth,
        copies: rest?.printCopies ?? 1,
        printer: printer
          ? {
              id: printer.id,
              name: printer.name,
              connectionType: printer.connectionType,
              protocol: printer.protocol,
              connectionConfig: printer.connectionConfig,
            }
          : null,
        compiled,
      };
    });
  });

  return c.json({ jobs });
});

bridgeAgentRoutes.post('/print-bridge-agent/jobs/:jobId/ack', async (c) => {
  const auth = await authenticateBridgeToken(c.req.header('Authorization'));
  if (!auth) {
    return c.json({ error: 'Unauthorized or revoked bridge token' }, 401);
  }
  const jobId = parseUuidParam(c.req.param('jobId'));
  if (!jobId) return c.json({ error: 'Invalid print job ID' }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = bridgeJobAckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid ack payload' }, 400);
  }

  const updated = await withTenantTx(auth.ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(printJobs)
      .where(and(eq(printJobs.id, jobId), eq(printJobs.restaurantId, auth.ctx.tenantId)));

    if (!existing) return null;

    const [job] = await tx
      .update(printJobs)
      .set({
        status: parsed.data.status,
        errorDetails: parsed.data.errorMessage ?? null,
        acknowledgedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(printJobs.id, jobId), eq(printJobs.restaurantId, auth.ctx.tenantId)))
      .returning();

    await tx.insert(printJobAttempts).values({
      restaurantId: auth.ctx.tenantId,
      printJobId: job.id,
      printerId: parsed.data.printerId ?? existing.printerId ?? null,
      attemptNumber: existing.attempts,
      status: parsed.data.status,
      adapter: parsed.data.adapter,
      errorCode: parsed.data.errorCode ?? null,
      errorMessage: parsed.data.errorMessage ?? null,
    });

    const targetPrinterId = parsed.data.printerId ?? existing.printerId;
    if (targetPrinterId) {
      await tx
        .update(restaurantPrinters)
        .set({
          connectionStatus:
            parsed.data.status === 'PRINTED'
              ? 'CONNECTED'
              : parsed.data.status === 'FAILED'
                ? 'ERROR'
                : 'DISCONNECTED',
          lastError: parsed.data.errorMessage ?? null,
          ...(parsed.data.status === 'PRINTED'
            ? {
                lastConnectedAt: new Date(),
                ...(existing.jobType === 'TEST' ? { lastTestPrintAt: new Date() } : {}),
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(restaurantPrinters.id, targetPrinterId),
            eq(restaurantPrinters.restaurantId, auth.ctx.tenantId)
          )
        );
    }

    return job;
  });

  if (!updated) return c.json({ error: 'Print job not found' }, 404);
  return c.json({ printJob: updated });
});
