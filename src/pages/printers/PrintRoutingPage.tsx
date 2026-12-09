import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Save,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import {
  DEFAULT_PRINT_ROUTING_CONFIG,
  normalizePrintRoutingConfig,
  resolveDeterministicPrintRoute,
  type PrintWorkflowType,
} from '../../lib/print-routing';
import type {
  Category,
  PrintRoutingConfigClient,
  RestaurantPrinter,
} from '../../lib/types';
import { AppleSwitch } from '../../components/AppleControls';
import { PrinterCenterLayout } from '../../components/printer/PrinterCenterLayout';

const WORKFLOW_META: Array<{
  key: keyof PrintRoutingConfigClient;
  workflow: PrintWorkflowType;
  title: string;
  desc: string;
}> = [
  {
    key: 'receipt',
    workflow: 'RECEIPT',
    title: 'Customer Billing Receipt',
    desc: 'Customer tax invoice and counter settlement receipts.',
  },
  {
    key: 'kot',
    workflow: 'KOT',
    title: 'Kitchen Order Ticket (KOT)',
    desc: 'Food preparation slips separated from customer billing.',
  },
  {
    key: 'bar',
    workflow: 'BAR',
    title: 'Beverage / Bar Station',
    desc: 'Dedicated routing for drinks, coffee, and mocktails.',
  },
  {
    key: 'packing',
    workflow: 'PACKING',
    title: 'Packing & Delivery Counter',
    desc: 'Takeaway/delivery dispatch slips at the packing desk.',
  },
];

export function PrintRoutingPage() {
  const { effectiveRole } = useAuth();
  const { showToast } = useToast();
  const isOwner = effectiveRole === 'OWNER';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printers, setPrinters] = useState<RestaurantPrinter[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [routing, setRouting] = useState<PrintRoutingConfigClient>(DEFAULT_PRINT_ROUTING_CONFIG);
  const [categoryMap, setCategoryMap] = useState<Record<string, string>>({});

  // Dry-run simulator workflow selector
  const [testWorkflow, setTestWorkflow] = useState<PrintWorkflowType>('KOT');
  const [testCatIds, setTestCatIds] = useState<string[]>([]);

  const loadRouting = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPrintRouting();
      setPrinters(res.printers);
      setCategories(res.categories);
      setRouting(normalizePrintRoutingConfig(res.routingConfig as unknown as Record<string, unknown>));
      const catInit: Record<string, string> = {};
      for (const c of res.categories) {
        catInit[c.id] = c.printerId || '';
      }
      setCategoryMap(catInit);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load print routing', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadRouting();
  }, [loadRouting]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.savePrintRouting({
        routingConfig: routing,
        categoryAssignments: categories.map((c) => ({
          categoryId: c.id,
          printerId: categoryMap[c.id] ? categoryMap[c.id] : null,
        })),
      });
      showToast('Print routing rules saved deterministically.', 'success');
      await loadRouting();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save routing', 'error');
    } finally {
      setSaving(false);
    }
  };

  const dryRunResolution = useMemo(() => {
    return resolveDeterministicPrintRoute({
      workflow: testWorkflow,
      printers,
      routingConfig: routing,
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        printerId: categoryMap[c.id] || null,
      })),
      requestedCategoryIds: testCatIds,
    });
  }, [testWorkflow, printers, routing, categories, categoryMap, testCatIds]);

  return (
    <PrinterCenterLayout
      title="Print Routing Center"
      subtitle="Assign primary printers, optional backup failovers, and category stations deterministically without duplicate jobs."
      actions={
        isOwner ? (
          <button
            type="button"
            disabled={saving || loading}
            onClick={handleSave}
            className="apple-btn-primary"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving Rules...' : 'Save Routing Rules'}
          </button>
        ) : undefined
      }
    >
      {/* Workflow Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {WORKFLOW_META.map((wf) => {
          const rule = routing[wf.key];
          const primaryPrinter = printers.find((p) => p.id === rule.primaryPrinterId) || null;
          const primaryUnhealthy =
            primaryPrinter &&
            (primaryPrinter.connectionStatus === 'DISCONNECTED' ||
              primaryPrinter.connectionStatus === 'ERROR');

          return (
            <div
              key={wf.key}
              className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-4 text-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#1D1D1F]">{wf.title}</h2>
                  <p className="mt-0.5 text-[#6E6E73]">{wf.desc}</p>
                </div>
                <AppleSwitch
                  checked={rule.enabled}
                  onChange={(val) =>
                    setRouting((prev) => ({
                      ...prev,
                      [wf.key]: { ...prev[wf.key], enabled: val },
                    }))
                  }
                  label={`Enable ${wf.title}`}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">
                    Primary Printer
                  </label>
                  <select
                    disabled={!isOwner || !rule.enabled}
                    value={rule.primaryPrinterId || ''}
                    onChange={(e) =>
                      setRouting((prev) => ({
                        ...prev,
                        [wf.key]: {
                          ...prev[wf.key],
                          primaryPrinterId: e.target.value || null,
                        },
                      }))
                    }
                    className="apple-input text-xs"
                  >
                    <option value="">
                      {wf.key === 'receipt' ? 'Browser Print Fallback' : 'Not Assigned'}
                    </option>
                    {printers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.connectionStatus})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">
                    Backup Failover Printer
                  </label>
                  <select
                    disabled={!isOwner || !rule.enabled}
                    value={rule.backupPrinterId || ''}
                    onChange={(e) =>
                      setRouting((prev) => ({
                        ...prev,
                        [wf.key]: {
                          ...prev[wf.key],
                          backupPrinterId: e.target.value || null,
                        },
                      }))
                    }
                    className="apple-input text-xs"
                  >
                    <option value="">None (Block &amp; Show Alert if Offline)</option>
                    {printers
                      .filter((p) => p.id !== rule.primaryPrinterId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.connectionType})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {wf.key === 'receipt' && (
                <label className="flex cursor-pointer items-center justify-between rounded-lg bg-[#F5F5F7] px-3 py-2">
                  <span className="font-medium text-[#3A3A3C]">
                    Permit Browser Print fallback if primary hardware is offline
                  </span>
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={Boolean(rule.allowBrowserFallback)}
                    onChange={(e) =>
                      setRouting((prev) => ({
                        ...prev,
                        receipt: { ...prev.receipt, allowBrowserFallback: e.target.checked },
                      }))
                    }
                    className="accent-[#0071E3]"
                  />
                </label>
              )}

              {primaryUnhealthy && (
                <div className="flex items-center gap-2 rounded-lg border border-[#FF9500]/30 bg-[#FF9500]/10 px-3 py-2 text-[11px] font-medium text-[#9A5300]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Primary printer &ldquo;{primaryPrinter.name}&rdquo; is currently{' '}
                    {primaryPrinter.connectionStatus}. Failover or retry recovery will apply.
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Category-Based Routing + Live Deterministic Route Checker */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-black/[0.08] bg-white overflow-hidden lg:col-span-7">
          <div className="border-b border-black/[0.06] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">
              Menu Category Station Routing (KOT / Bar)
            </h2>
            <p className="text-xs text-[#6E6E73]">
              Route food &amp; drink categories directly to specific printers (e.g. Beverages → Bar Printer).
            </p>
          </div>

          {categories.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E6E73]">
              Create menu categories first in Menu Management to configure category station routing.
            </div>
          ) : (
            <div className="divide-y divide-black/[0.06]">
              {categories.map((cat) => {
                const assignedId = categoryMap[cat.id] || '';
                const assignedPrinter = printers.find((p) => p.id === assignedId) || null;
                return (
                  <div
                    key={cat.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="flex items-center gap-2 font-semibold text-[#1D1D1F]">
                      <span>{cat.name}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#86868B]" />
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        disabled={!isOwner}
                        value={assignedId}
                        onChange={(e) =>
                          setCategoryMap((prev) => ({ ...prev, [cat.id]: e.target.value }))
                        }
                        className="apple-input min-h-8 w-56 text-xs"
                      >
                        <option value="">Inherit Default KOT Printer</option>
                        {printers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.location || p.assignedRole})
                          </option>
                        ))}
                      </select>
                      {assignedPrinter && assignedPrinter.connectionStatus === 'DISCONNECTED' && (
                        <span className="rounded bg-[#FF9500]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#9A5300]">
                          Offline
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Deterministic Route Evaluator */}
        <div className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-4 text-xs lg:col-span-5">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-[#0071E3]" />
            <h2 className="text-sm font-semibold text-[#1D1D1F]">
              Deterministic Route Inspector
            </h2>
          </div>
          <p className="text-[#6E6E73]">
            Verify exact printer selection and failover behavior before printing real orders.
          </p>

          <div>
            <label className="mb-1 block font-semibold text-[#3A3A3C]">Workflow</label>
            <select
              value={testWorkflow}
              onChange={(e) => setTestWorkflow(e.target.value as PrintWorkflowType)}
              className="apple-input text-xs"
            >
              <option value="RECEIPT">Customer Billing Receipt</option>
              <option value="KOT">Kitchen Order Ticket (KOT)</option>
              <option value="BAR">Bar / Beverage Station</option>
              <option value="PACKING">Packing Slip</option>
            </select>
          </div>

          {categories.length > 0 && (testWorkflow === 'KOT' || testWorkflow === 'BAR') && (
            <div>
              <label className="mb-1.5 block font-semibold text-[#3A3A3C]">
                Sample Categories in Order
              </label>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((c) => {
                  const active = testCatIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setTestCatIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        active
                          ? 'bg-[#0071E3] text-white'
                          : 'border border-black/10 bg-[#F5F5F7] text-[#3A3A3C]'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div
            className={`rounded-lg border p-3.5 space-y-1.5 ${
              dryRunResolution.status === 'BLOCKED'
                ? 'border-[#FF3B30]/30 bg-[#FF3B30]/[0.07] text-[#C41E15]'
                : dryRunResolution.status === 'BACKUP_FAILOVER'
                  ? 'border-[#FF9500]/30 bg-[#FF9500]/10 text-[#9A5300]'
                  : 'border-[#34C759]/30 bg-[#34C759]/[0.08] text-[#17722F]'
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              {dryRunResolution.status === 'BLOCKED' ? (
                <XCircle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>Outcome: {dryRunResolution.status}</span>
            </div>
            <div>{dryRunResolution.reason}</div>
            {dryRunResolution.selectedPrinterIds.length > 0 && (
              <div className="pt-1 font-semibold text-[#1D1D1F]">
                Destinations:{' '}
                {dryRunResolution.selectedPrinterIds
                  .map((id) => printers.find((p) => p.id === id)?.name || id)
                  .join(', ')}
              </div>
            )}
          </div>
        </div>
      </div>
    </PrinterCenterLayout>
  );
}
