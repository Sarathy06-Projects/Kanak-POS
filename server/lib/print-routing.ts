export type PrintWorkflowType = 'RECEIPT' | 'KOT' | 'BAR' | 'PACKING' | 'COUNTER';

export interface WorkflowRouteRule {
  enabled: boolean;
  primaryPrinterId: string | null;
  backupPrinterId: string | null;
  extraPrinterIds: string[];
  allowBrowserFallback?: boolean;
}

export interface PrintRoutingConfig {
  receipt: WorkflowRouteRule;
  kot: WorkflowRouteRule;
  bar: WorkflowRouteRule;
  packing: WorkflowRouteRule;
}

export interface KotTemplateConfig {
  paperWidth: '58mm' | '80mm';
  headerTitle: string;
  stationLabel: string;
  showKotNumber: boolean;
  showOrderType: boolean;
  showTableNumber: boolean;
  showTimestamp: boolean;
  showModifiers: boolean;
  showSpecialInstructions: boolean;
  showStationName: boolean;
  enableCutCommand: boolean;
  fontSize: 'NORMAL' | 'LARGE';
  footerText: string;
}

export const DEFAULT_KOT_TEMPLATE_CONFIG: KotTemplateConfig = {
  paperWidth: '80mm',
  headerTitle: 'KITCHEN ORDER TICKET',
  stationLabel: 'MAIN KITCHEN',
  showKotNumber: true,
  showOrderType: true,
  showTableNumber: true,
  showTimestamp: true,
  showModifiers: true,
  showSpecialInstructions: true,
  showStationName: true,
  enableCutCommand: true,
  fontSize: 'NORMAL',
  footerText: '',
};

export const DEFAULT_PRINT_ROUTING_CONFIG: PrintRoutingConfig = {
  receipt: {
    enabled: true,
    primaryPrinterId: null,
    backupPrinterId: null,
    extraPrinterIds: [],
    allowBrowserFallback: true,
  },
  kot: {
    enabled: true,
    primaryPrinterId: null,
    backupPrinterId: null,
    extraPrinterIds: [],
  },
  bar: {
    enabled: false,
    primaryPrinterId: null,
    backupPrinterId: null,
    extraPrinterIds: [],
  },
  packing: {
    enabled: false,
    primaryPrinterId: null,
    backupPrinterId: null,
    extraPrinterIds: [],
  },
};

export function normalizePrintRoutingConfig(
  raw: Partial<PrintRoutingConfig> | Record<string, unknown> | null | undefined,
  defaults?: { defaultReceiptPrinterId?: string | null; defaultKitchenPrinterId?: string | null }
): PrintRoutingConfig {
  const src = (raw || {}) as Partial<PrintRoutingConfig>;
  const normalizeRule = (
    r: Partial<WorkflowRouteRule> | undefined,
    fallback: WorkflowRouteRule
  ): WorkflowRouteRule => ({
    enabled: typeof r?.enabled === 'boolean' ? r.enabled : fallback.enabled,
    primaryPrinterId: r?.primaryPrinterId ?? fallback.primaryPrinterId ?? null,
    backupPrinterId: r?.backupPrinterId ?? fallback.backupPrinterId ?? null,
    extraPrinterIds: Array.isArray(r?.extraPrinterIds) ? r.extraPrinterIds : [],
    ...(fallback.allowBrowserFallback !== undefined
      ? {
          allowBrowserFallback:
            typeof r?.allowBrowserFallback === 'boolean'
              ? r.allowBrowserFallback
              : fallback.allowBrowserFallback,
        }
      : {}),
  });

  return {
    receipt: normalizeRule(src.receipt, {
      ...DEFAULT_PRINT_ROUTING_CONFIG.receipt,
      primaryPrinterId: defaults?.defaultReceiptPrinterId ?? null,
    }),
    kot: normalizeRule(src.kot, {
      ...DEFAULT_PRINT_ROUTING_CONFIG.kot,
      primaryPrinterId: defaults?.defaultKitchenPrinterId ?? null,
    }),
    bar: normalizeRule(src.bar, DEFAULT_PRINT_ROUTING_CONFIG.bar),
    packing: normalizeRule(src.packing, DEFAULT_PRINT_ROUTING_CONFIG.packing),
  };
}

export interface RoutablePrinterInfo {
  id: string;
  name: string;
  connectionStatus: string;
  connectionType: string;
  assignedRole: string;
  isDefault: boolean;
  backupPrinterId?: string | null;
}

export interface DeterministicRouteResolution {
  workflow: PrintWorkflowType;
  status: 'ROUTED' | 'BACKUP_FAILOVER' | 'BROWSER_FALLBACK' | 'BLOCKED' | 'DISABLED';
  selectedPrinterIds: string[];
  primaryPrinterId: string | null;
  usedBackup: boolean;
  reason: string;
  categoryOverrides: Array<{ categoryId: string; categoryName: string; printerId: string }>;
}

/**
 * Deterministically resolves exact destination printers for a workflow & set of categories
 * without producing duplicate print jobs or silently dropping blocked orders.
 */
export function resolveDeterministicPrintRoute(params: {
  workflow: PrintWorkflowType;
  printers: RoutablePrinterInfo[];
  routingConfig: PrintRoutingConfig;
  categories?: Array<{ id: string; name: string; printerId: string | null }>;
  requestedCategoryIds?: string[];
}): DeterministicRouteResolution {
  const { workflow, printers, routingConfig, categories = [], requestedCategoryIds = [] } = params;
  const printerMap = new Map(printers.map((p) => [p.id, p]));

  const ruleKey =
    workflow === 'RECEIPT'
      ? 'receipt'
      : workflow === 'BAR'
        ? 'bar'
        : workflow === 'PACKING' || workflow === 'COUNTER'
          ? 'packing'
          : 'kot';
  const rule = routingConfig[ruleKey];

  if (!rule.enabled) {
    return {
      workflow,
      status: 'DISABLED',
      selectedPrinterIds: [],
      primaryPrinterId: null,
      usedBackup: false,
      reason: `${workflow} workflow routing is currently disabled.`,
      categoryOverrides: [],
    };
  }

  const categoryOverrides: Array<{ categoryId: string; categoryName: string; printerId: string }> = [];
  if (workflow === 'KOT' || workflow === 'BAR') {
    for (const cid of requestedCategoryIds) {
      const cat = categories.find((c) => c.id === cid);
      if (cat?.printerId && printerMap.has(cat.printerId)) {
        categoryOverrides.push({
          categoryId: cat.id,
          categoryName: cat.name,
          printerId: cat.printerId,
        });
      }
    }
  }

  const uniqueDestIds = new Set<string>();
  let usedBackup = false;
  let primaryStatusReason = '';

  // Category-level destinations take precedence for their matching items when online
  for (const co of categoryOverrides) {
    const p = printerMap.get(co.printerId);
    if (p && p.connectionStatus !== 'DISCONNECTED' && p.connectionStatus !== 'ERROR') {
      uniqueDestIds.add(p.id);
    } else if (p) {
      const backupId = p.backupPrinterId || rule.backupPrinterId;
      const backup = backupId ? printerMap.get(backupId) : null;
      if (backup && backup.connectionStatus !== 'DISCONNECTED' && backup.connectionStatus !== 'ERROR') {
        uniqueDestIds.add(backup.id);
        usedBackup = true;
      }
    }
  }

  const primary = rule.primaryPrinterId ? printerMap.get(rule.primaryPrinterId) ?? null : null;
  const backup = rule.backupPrinterId
    ? printerMap.get(rule.backupPrinterId) ?? null
    : primary?.backupPrinterId
      ? printerMap.get(primary.backupPrinterId) ?? null
      : null;

  const isHealthy = (p: RoutablePrinterInfo | null) =>
    Boolean(p && p.connectionStatus !== 'ERROR' && p.connectionStatus !== 'DISCONNECTED');

  if (primary) {
    if (isHealthy(primary)) {
      uniqueDestIds.add(primary.id);
      primaryStatusReason = `Routed to primary ${workflow} printer (${primary.name}).`;
    } else if (backup && isHealthy(backup)) {
      uniqueDestIds.add(backup.id);
      usedBackup = true;
      primaryStatusReason = `Primary printer "${primary.name}" is ${primary.connectionStatus}; failed over cleanly to backup "${backup.name}".`;
    } else if (workflow === 'RECEIPT' && rule.allowBrowserFallback) {
      return {
        workflow,
        status: 'BROWSER_FALLBACK',
        selectedPrinterIds: [],
        primaryPrinterId: primary.id,
        usedBackup: false,
        reason: `Primary printer "${primary.name}" unavailable; permitted Browser Print fallback active.`,
        categoryOverrides,
      };
    } else if (uniqueDestIds.size === 0) {
      return {
        workflow,
        status: 'BLOCKED',
        selectedPrinterIds: [],
        primaryPrinterId: primary.id,
        usedBackup: false,
        reason: `Destination printer "${primary.name}" is ${primary.connectionStatus} with no online backup.`,
        categoryOverrides,
      };
    }
  } else if (uniqueDestIds.size === 0) {
    if (workflow === 'RECEIPT' && rule.allowBrowserFallback) {
      return {
        workflow,
        status: 'BROWSER_FALLBACK',
        selectedPrinterIds: [],
        primaryPrinterId: null,
        usedBackup: false,
        reason: 'No hardware receipt printer assigned; routing via Browser Print dialog.',
        categoryOverrides,
      };
    }
    return {
      workflow,
      status: 'BLOCKED',
      selectedPrinterIds: [],
      primaryPrinterId: null,
      usedBackup: false,
      reason: `No primary ${workflow} printer assigned in Print Routing.`,
      categoryOverrides,
    };
  }

  for (const extraId of rule.extraPrinterIds || []) {
    const extra = printerMap.get(extraId);
    if (extra && isHealthy(extra)) {
      uniqueDestIds.add(extra.id);
    }
  }

  return {
    workflow,
    status: usedBackup ? 'BACKUP_FAILOVER' : 'ROUTED',
    selectedPrinterIds: Array.from(uniqueDestIds),
    primaryPrinterId: primary?.id ?? null,
    usedBackup,
    reason: primaryStatusReason || `Routed to ${uniqueDestIds.size} destination printer(s).`,
    categoryOverrides,
  };
}
