import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Printer,
  Edit3,
  Trash2,
  PlugZap,
  Unplug,
  Eye,
  Star,
  Plus,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { formatDateTimeInTz } from '../../lib/currency';
import { buildSampleReceipt } from '../../lib/printer-sample';
import { probePrinterViaLocalBridge } from '../../lib/print-engine';
import type { PrinterOverviewResponse, RestaurantPrinter } from '../../lib/types';
import { AddPrinterWizardModal } from '../../components/printer/AddPrinterWizardModal';
import { PrinterCenterLayout } from '../../components/printer/PrinterCenterLayout';

type InventoryFilter =
  | 'ALL'
  | 'ONLINE'
  | 'OFFLINE'
  | 'ATTENTION'
  | 'RECEIPT'
  | 'KITCHEN'
  | 'UNASSIGNED';

function StatusBadge({ status }: { status: RestaurantPrinter['connectionStatus'] }) {
  const map: Record<RestaurantPrinter['connectionStatus'], { label: string; cls: string }> = {
    CONNECTED: { label: 'Online', cls: 'bg-[#34C759]/12 text-[#17722F]' },
    DISCONNECTED: { label: 'Offline', cls: 'bg-black/[0.06] text-[#6E6E73]' },
    CONNECTING: { label: 'Connecting', cls: 'bg-[#0071E3]/12 text-[#0071E3]' },
    ERROR: { label: 'Error', cls: 'bg-[#FF3B30]/12 text-[#C41E15]' },
    REQUIRES_SETUP: { label: 'Attention Required', cls: 'bg-[#FF9500]/14 text-[#9A5300]' },
  };
  const badge = map[status] || map.REQUIRES_SETUP;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
      {badge.label}
    </span>
  );
}

export function PrinterInventoryPage() {
  const { restaurant, effectiveRole, printReceipt } = useAuth();
  const { showToast } = useToast();
  const isOwner = effectiveRole === 'OWNER';
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PrinterOverviewResponse | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<InventoryFilter>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingPrinter, setEditingPrinter] = useState<RestaurantPrinter | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPrintersOverview();
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load printers', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const printers = data?.printers ?? [];
  const categories = data?.categories ?? [];
  const routing = data?.routingConfig;

  const isPrinterAssigned = useCallback(
    (p: RestaurantPrinter) => {
      if (p.isDefault) return true;
      if (categories.some((c) => c.printerId === p.id)) return true;
      if (!routing) return false;
      const rules = [routing.receipt, routing.kot, routing.bar, routing.packing];
      return rules.some(
        (r) =>
          r.primaryPrinterId === p.id ||
          r.backupPrinterId === p.id ||
          (r.extraPrinterIds || []).includes(p.id)
      );
    },
    [categories, routing]
  );

  const filteredPrinters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return printers.filter((p) => {
      if (q) {
        const hay = `${p.name} ${p.manufacturer} ${p.model} ${p.location || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'ONLINE') return p.connectionStatus === 'CONNECTED';
      if (filter === 'OFFLINE') return p.connectionStatus === 'DISCONNECTED';
      if (filter === 'ATTENTION') {
        return (
          p.connectionStatus === 'ERROR' ||
          p.connectionStatus === 'REQUIRES_SETUP' ||
          Boolean(p.lastError)
        );
      }
      if (filter === 'RECEIPT') {
        return p.assignedRole === 'RECEIPT' || p.assignedPurposes?.includes('RECEIPT');
      }
      if (filter === 'KITCHEN') {
        return (
          p.assignedRole === 'KITCHEN' ||
          p.assignedRole === 'BAR' ||
          p.assignedPurposes?.includes('KITCHEN') ||
          p.assignedPurposes?.includes('BAR')
        );
      }
      if (filter === 'UNASSIGNED') return !isPrinterAssigned(p);
      return true;
    });
  }, [printers, search, filter, isPrinterAssigned]);

  const handleTestPrint = async (p: RestaurantPrinter) => {
    const activeRest = data?.restaurant ?? restaurant;
    if (!activeRest) return;
    setBusyId(p.id);
    try {
      const sample = buildSampleReceipt(activeRest);
      await printReceipt(
        {
          restaurant: {
            ...activeRest,
            receiptPaperWidth: p.paperWidth,
            printerRoute: p.connectionType !== 'BROWSER' ? 'EDGE_HUB' : 'BROWSER',
            printerName: p.name,
          },
          bill: sample.bill,
          items: sample.items,
          isTestPrint: true,
        },
        'TEST',
        { printer: p }
      );
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleConnection = async (p: RestaurantPrinter) => {
    setBusyId(p.id);
    try {
      if (p.connectionStatus === 'CONNECTED') {
        await api.updatePrinterConnectionStatus(p.id, {
          connectionStatus: 'DISCONNECTED',
          verifiedBy: 'MANUAL_DISCONNECT',
        });
        showToast(`${p.name} disconnected.`, 'info');
      } else if (p.connectionType === 'BROWSER') {
        await api.updatePrinterConnectionStatus(p.id, {
          connectionStatus: 'CONNECTED',
          verifiedBy: 'BROWSER_GRANT',
        });
        showToast(`${p.name} marked online (Browser Print).`, 'success');
      } else {
        const probe = await probePrinterViaLocalBridge(p);
        const onlineCloudBridge = (data?.bridges || []).find((b) => b.status === 'ONLINE');
        if (!probe.ok && probe.errorCode === 'BRIDGE_UNAVAILABLE' && onlineCloudBridge) {
          showToast(
            `Cloud bridge "${onlineCloudBridge.name}" is online on the counter PC. Use Test Print to verify from this browser.`,
            'info'
          );
          return;
        }
        await api.updatePrinterConnectionStatus(p.id, {
          connectionStatus: probe.ok ? 'CONNECTED' : 'ERROR',
          lastError: probe.ok ? null : probe.errorMessage || 'Bridge probe failed',
          verifiedBy: 'BRIDGE_PROBE',
        });
        showToast(
          probe.ok ? `${p.name} verified via Local Bridge.` : probe.errorMessage || 'Probe failed',
          probe.ok ? 'success' : 'error'
        );
      }
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Connection update failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetDefault = async (p: RestaurantPrinter) => {
    setBusyId(p.id);
    try {
      await api.setDefaultPrinter(p.id);
      showToast(`Assigned ${p.name} as default for ${p.assignedRole}.`, 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to assign default', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (p: RestaurantPrinter) => {
    if (!window.confirm(`Remove "${p.name}" from inventory? Print activity logs remain intact.`)) {
      return;
    }
    setBusyId(p.id);
    try {
      await api.deletePrinter(p.id);
      showToast(`Removed ${p.name}.`, 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PrinterCenterLayout
      title="Printer Inventory"
      subtitle="Manage registered hardware devices, connection types, stations, and verification states."
      onAddPrinter={() => {
        setEditingPrinter(null);
        setWizardOpen(true);
      }}
    >
      {/* Search + Filter Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-black/[0.08] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, model, or location..."
            className="apple-input min-h-9 pl-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ALL', 'All Printers'],
              ['ONLINE', 'Online'],
              ['OFFLINE', 'Offline'],
              ['ATTENTION', 'Attention Required'],
              ['RECEIPT', 'Receipt Printers'],
              ['KITCHEN', 'Kitchen Printers'],
              ['UNASSIGNED', 'Unassigned'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                filter === k
                  ? 'bg-[#1D1D1F] text-white'
                  : 'border border-black/[0.08] bg-[#F5F5F7]/70 text-[#3A3A3C] hover:bg-black/[0.05]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory Table or Empty State */}
      {loading ? (
        <div className="rounded-xl border border-black/[0.08] bg-white p-10 text-center text-xs text-[#6E6E73]">
          Loading registered printers...
        </div>
      ) : printers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-black/15 bg-white p-12 text-center">
          <Printer className="mx-auto h-9 w-9 text-[#86868B]" />
          <h2 className="mt-3 text-sm font-semibold text-[#1D1D1F]">
            No printers registered for this restaurant
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#6E6E73]">
            Browser print fallback works immediately without hardware setup. Run the guided wizard when ready to register your USB, Ethernet/LAN, Wi-Fi, Bluetooth, or Windows printer.
          </p>
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setEditingPrinter(null);
                setWizardOpen(true);
              }}
              className="apple-btn-primary mt-4 text-xs"
            >
              <Plus className="h-4 w-4" />
              Add Printer via Guided Setup
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-black/[0.08] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-black/[0.06] bg-[#F5F5F7] text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                <tr>
                  <th className="px-4 py-3">Printer Name</th>
                  <th className="px-4 py-3">Manufacturer &amp; Model</th>
                  <th className="px-4 py-3">Connection</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Assigned Purpose</th>
                  <th className="px-4 py-3">Paper</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Successful Print</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {filteredPrinters.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-[#6E6E73]">
                      No printers match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  filteredPrinters.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F5F5F7]/50">
                      <td className="px-4 py-3">
                        <Link
                          to={`/printer/devices/${p.id}`}
                          className="font-semibold text-[#1D1D1F] hover:text-[#0071E3] hover:underline"
                        >
                          {p.name}
                        </Link>
                        {p.isDefault && (
                          <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-[#0071E3]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#0071E3]">
                            <Star className="h-2.5 w-2.5" />
                            Default
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#3A3A3C]">
                        <div className="font-medium">{p.manufacturer}</div>
                        <div className="text-[11px] text-[#6E6E73]">{p.model}</div>
                      </td>
                      <td className="px-4 py-3 text-[#3A3A3C]">
                        <div className="font-medium">{p.connectionType}</div>
                        <div className="text-[11px] text-[#6E6E73]">{p.protocol}</div>
                      </td>
                      <td className="px-4 py-3 text-[#3A3A3C]">{p.location || 'Main Counter'}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(p.assignedPurposes?.length ? p.assignedPurposes : [p.assignedRole]).map(
                            (role) => (
                              <span
                                key={role}
                                className="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-semibold text-[#3A3A3C]"
                              >
                                {role}
                              </span>
                            )
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-receipt font-semibold text-[#1D1D1F]">
                        {p.paperWidth}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={p.connectionStatus} />
                      </td>
                      <td className="px-4 py-3 text-[#6E6E73]">
                        {p.lastTestPrintAt
                          ? formatDateTimeInTz(p.lastTestPrintAt, tz)
                          : p.lastConnectedAt
                            ? formatDateTimeInTz(p.lastConnectedAt, tz)
                            : 'Not verified'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            to={`/printer/devices/${p.id}`}
                            title="View Details"
                            className="rounded border border-black/10 p-1.5 text-[#3A3A3C] hover:bg-black/[0.04]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => handleTestPrint(p)}
                            title="Send Test Print"
                            className="rounded border border-black/10 p-1.5 text-[#3A3A3C] hover:bg-black/[0.04]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => handleToggleConnection(p)}
                            title={p.connectionStatus === 'CONNECTED' ? 'Disconnect' : 'Connect / Probe'}
                            className="rounded border border-black/10 p-1.5 text-[#3A3A3C] hover:bg-black/[0.04]"
                          >
                            {p.connectionStatus === 'CONNECTED' ? (
                              <Unplug className="h-3.5 w-3.5" />
                            ) : (
                              <PlugZap className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {isOwner && (
                            <>
                              {!p.isDefault && (
                                <button
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() => handleSetDefault(p)}
                                  title="Assign as Default"
                                  className="rounded border border-black/10 p-1.5 text-[#3A3A3C] hover:bg-black/[0.04]"
                                >
                                  <Star className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPrinter(p);
                                  setWizardOpen(true);
                                }}
                                title="Edit Configuration"
                                className="rounded border border-black/10 p-1.5 text-[#3A3A3C] hover:bg-black/[0.04]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => handleRemove(p)}
                                title="Remove Printer"
                                className="rounded border border-black/10 p-1.5 text-[#C41E15] hover:bg-[#FF3B30]/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AddPrinterWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        restaurant={data?.restaurant ?? restaurant}
        editingPrinter={editingPrinter}
        onSaved={() => {
          setWizardOpen(false);
          loadAll();
        }}
      />
    </PrinterCenterLayout>
  );
}
