import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Printer,
  Plus,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Edit3,
  Star,
  PlugZap,
  Unplug,
  Terminal,
  Copy,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Save,
  RotateCcw,
  HelpCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { formatDateTimeInTz } from '../lib/currency';
import { PRINTER_COMPATIBILITY_REGISTRY } from '../lib/printer-registry';
import {
  checkLocalBridgeHealth,
  probePrinterViaLocalBridge,
  type LocalBridgeHealth,
} from '../lib/print-engine';
import type {
  Bill,
  BillItem,
  PrintBridge,
  PrinterOverviewResponse,
  PrinterRoute,
  PrintJob,
  ReceiptAlignment,
  ReceiptPaperWidth,
  RestaurantPrinter,
} from '../lib/types';
import { ReceiptTemplate } from '../components/ReceiptTemplate';
import { AppleSegmented, AppleSwitch } from '../components/AppleControls';
import { AddPrinterWizardModal } from '../components/printer/AddPrinterWizardModal';

type PrinterTab = 'printers' | 'settings' | 'history' | 'matrix';

function StatusBadge({ status }: { status: RestaurantPrinter['connectionStatus'] }) {
  const styles: Record<RestaurantPrinter['connectionStatus'], { label: string; cls: string }> = {
    CONNECTED: { label: 'Connected', cls: 'bg-[#34C759]/12 text-[#17722F]' },
    DISCONNECTED: { label: 'Disconnected', cls: 'bg-black/[0.06] text-[#6E6E73]' },
    CONNECTING: { label: 'Connecting', cls: 'bg-[#0071E3]/12 text-[#0071E3]' },
    ERROR: { label: 'Error', cls: 'bg-[#FF3B30]/12 text-[#C41E15]' },
    REQUIRES_SETUP: { label: 'Requires Setup', cls: 'bg-[#FF9500]/14 text-[#9A5300]' },
  };
  const item = styles[status] || styles.REQUIRES_SETUP;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function PrinterSettingsPage() {
  const { restaurant, effectiveRole, updateRestaurantState, printReceipt } = useAuth();
  const { showToast } = useToast();
  const isOwner = effectiveRole === 'OWNER';
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  const [activeTab, setActiveTab] = useState<PrinterTab>('printers');
  const [loading, setLoading] = useState(true);
  const [overviewData, setOverviewData] = useState<PrinterOverviewResponse | null>(null);
  const [localBridge, setLocalBridge] = useState<LocalBridgeHealth | null>(null);

  // Add / Edit Wizard
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingPrinter, setEditingPrinter] = useState<RestaurantPrinter | null>(null);
  const [busyPrinterId, setBusyPrinterId] = useState<string | null>(null);

  // Bridge Pairing
  const [bridgeName, setBridgeName] = useState('Counter Windows PC');
  const [creatingBridge, setCreatingBridge] = useState(false);
  const [newPairingSecret, setNewPairingSecret] = useState<{
    bridgeName: string;
    pairingCode: string;
    expiresAt: string;
  } | null>(null);

  // Settings Tab State
  const [paperWidth, setPaperWidth] = useState<ReceiptPaperWidth>(
    restaurant?.receiptPaperWidth || '80mm'
  );
  const [marginMm, setMarginMm] = useState<number>(restaurant?.receiptMarginMm ?? 2);
  const [alignment, setAlignment] = useState<ReceiptAlignment>(
    restaurant?.receiptAlignment || 'CENTER'
  );
  const [printerRoute, setPrinterRoute] = useState<PrinterRoute>(
    restaurant?.printerRoute || 'BROWSER'
  );
  const [printerName, setPrinterName] = useState<string>(
    restaurant?.printerName || 'OS Print Dialog'
  );
  const [receiptFooter, setReceiptFooter] = useState<string>(
    restaurant?.receiptFooter || 'Thank you for dining with us!'
  );
  const [defaultReceiptPrinterId, setDefaultReceiptPrinterId] = useState<string>(
    restaurant?.defaultReceiptPrinterId || ''
  );
  const [defaultKitchenPrinterId, setDefaultKitchenPrinterId] = useState<string>(
    restaurant?.defaultKitchenPrinterId || ''
  );
  const [autoPrintAfterBilling, setAutoPrintAfterBilling] = useState<boolean>(
    restaurant?.autoPrintAfterBilling ?? false
  );
  const [printCopies, setPrintCopies] = useState<number>(restaurant?.printCopies ?? 1);
  const [enableCutCommand, setEnableCutCommand] = useState<boolean>(
    restaurant?.enableCutCommand ?? true
  );
  const [showReceiptLogo, setShowReceiptLogo] = useState<boolean>(
    restaurant?.showReceiptLogo ?? true
  );
  const [showReceiptAddress, setShowReceiptAddress] = useState<boolean>(
    restaurant?.showReceiptAddress ?? true
  );
  const [showReceiptInvoiceNumber, setShowReceiptInvoiceNumber] = useState<boolean>(
    restaurant?.showReceiptInvoiceNumber ?? true
  );
  const [showReceiptPaymentDetails, setShowReceiptPaymentDetails] = useState<boolean>(
    restaurant?.showReceiptPaymentDetails ?? true
  );
  const [showReceiptQrCode, setShowReceiptQrCode] = useState<boolean>(
    restaurant?.showReceiptQrCode ?? false
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // History Filters
  const [printJobs, setPrintJobs] = useState<PrintJob[]>([]);
  const [historyStatus, setHistoryStatus] = useState<string>('ALL');
  const [historyPrinterId, setHistoryPrinterId] = useState<string>('');
  const [historyFrom, setHistoryFrom] = useState<string>('');
  const [historyTo, setHistoryTo] = useState<string>('');
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  // Matrix Search
  const [matrixSearch, setMatrixSearch] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [ov, bridgeHealth] = await Promise.all([
        api.getPrintersOverview(),
        checkLocalBridgeHealth(),
      ]);
      setOverviewData(ov);
      setLocalBridge(bridgeHealth);
      if (ov.restaurant) {
        updateRestaurantState(ov.restaurant);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load printer data', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, updateRestaurantState]);

  const loadPrintHistory = useCallback(async () => {
    try {
      const res = await api.listPrintJobs(true, {
        status: historyStatus,
        printerId: historyPrinterId || undefined,
        from: historyFrom || undefined,
        to: historyTo || undefined,
      });
      setPrintJobs(res.printJobs);
    } catch {
      // ignore
    }
  }, [historyStatus, historyPrinterId, historyFrom, historyTo]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadPrintHistory();
  }, [loadPrintHistory]);

  useEffect(() => {
    if (!restaurant) return;
    setPaperWidth(restaurant.receiptPaperWidth);
    setMarginMm(restaurant.receiptMarginMm);
    setAlignment(restaurant.receiptAlignment);
    setPrinterRoute(restaurant.printerRoute);
    setPrinterName(restaurant.printerName);
    setReceiptFooter(restaurant.receiptFooter);
    setDefaultReceiptPrinterId(restaurant.defaultReceiptPrinterId || '');
    setDefaultKitchenPrinterId(restaurant.defaultKitchenPrinterId || '');
    setAutoPrintAfterBilling(restaurant.autoPrintAfterBilling ?? false);
    setPrintCopies(restaurant.printCopies ?? 1);
    setEnableCutCommand(restaurant.enableCutCommand ?? true);
    setShowReceiptLogo(restaurant.showReceiptLogo ?? true);
    setShowReceiptAddress(restaurant.showReceiptAddress ?? true);
    setShowReceiptInvoiceNumber(restaurant.showReceiptInvoiceNumber ?? true);
    setShowReceiptPaymentDetails(restaurant.showReceiptPaymentDetails ?? true);
    setShowReceiptQrCode(restaurant.showReceiptQrCode ?? false);
  }, [restaurant]);

  const printers = overviewData?.printers ?? [];
  const bridges = overviewData?.bridges ?? [];
  const overview = overviewData?.overview;

  const sampleBill: Bill | null = restaurant
    ? {
        id: 'test-bill',
        restaurantId: restaurant.id,
        billNumber: `${restaurant.billPrefix}-TEST`,
        status: 'FINALIZED',
        idempotencyKey: null,
        subtotalPaise: 33000,
        discountType: 'NONE',
        discountValueBps: 0,
        discountPaise: 0,
        taxablePaise: 33000,
        taxPaise: 1650,
        cgstPaise: 825,
        sgstPaise: 825,
        roundOffPaise: 0,
        totalPaise: 34650,
        taxModeSnapshot: restaurant.taxMode,
        taxLabelSnapshot: restaurant.taxLabel,
        taxRateBpsSnapshot: restaurant.taxRateBps,
        splitGstSnapshot: restaurant.splitGst,
        currency: restaurant.currency,
        paymentMethod: 'UPI',
        customerName: 'Test Print',
        billNote: null,
        createdByUserId: 'test',
        createdByName: 'Counter Staff',
        finalizedAt: new Date().toISOString(),
        cancelledAt: null,
        cancelledByUserId: null,
        cancelledByName: null,
        cancellationReason: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
    : null;

  const sampleItems: BillItem[] = restaurant
    ? [
        {
          id: 't1',
          restaurantId: restaurant.id,
          billId: 'test-bill',
          menuItemId: null,
          itemNameSnapshot: 'Masala Dosa',
          unitPricePaiseSnapshot: 9000,
          quantity: 1,
          taxTreatmentSnapshot: 'GST 5%',
          lineTotalPaise: 9000,
          createdAt: new Date().toISOString(),
        },
        {
          id: 't2',
          restaurantId: restaurant.id,
          billId: 'test-bill',
          menuItemId: null,
          itemNameSnapshot: 'Filter Coffee',
          unitPricePaiseSnapshot: 4000,
          quantity: 1,
          taxTreatmentSnapshot: 'GST 5%',
          lineTotalPaise: 4000,
          createdAt: new Date().toISOString(),
        },
      ]
    : [];

  const handleConnectProbe = async (p: RestaurantPrinter) => {
    setBusyPrinterId(p.id);
    try {
      if (p.connectionType === 'BROWSER') {
        await api.updatePrinterConnectionStatus(p.id, {
          connectionStatus: 'CONNECTED',
          verifiedBy: 'BROWSER_GRANT',
        });
        showToast(`${p.name} browser print fallback ready.`, 'success');
      } else {
        const probe = await probePrinterViaLocalBridge(p);
        if (probe.ok) {
          await api.updatePrinterConnectionStatus(p.id, {
            connectionStatus: 'CONNECTED',
            verifiedBy: 'BRIDGE_PROBE',
          });
          showToast(`${p.name} verified and connected.`, 'success');
        } else {
          await api.updatePrinterConnectionStatus(p.id, {
            connectionStatus: 'ERROR',
            lastError: probe.errorMessage || 'Printer did not respond',
            verifiedBy: 'BRIDGE_PROBE',
          });
          showToast(probe.errorMessage || 'Printer connection check failed.', 'error');
        }
      }
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Connection check failed', 'error');
    } finally {
      setBusyPrinterId(null);
    }
  };

  const handleDisconnectPrinter = async (p: RestaurantPrinter) => {
    setBusyPrinterId(p.id);
    try {
      await api.updatePrinterConnectionStatus(p.id, {
        connectionStatus: 'DISCONNECTED',
        verifiedBy: 'MANUAL_DISCONNECT',
      });
      showToast(`${p.name} disconnected.`, 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to disconnect', 'error');
    } finally {
      setBusyPrinterId(null);
    }
  };

  const handleTestPrint = async (p?: RestaurantPrinter) => {
    if (!restaurant || !sampleBill) return;
    if (p) setBusyPrinterId(p.id);
    try {
      await printReceipt(
        {
          restaurant: {
            ...restaurant,
            receiptPaperWidth: p?.paperWidth || paperWidth,
            receiptMarginMm: marginMm,
            receiptAlignment: alignment,
            printerRoute: p && p.connectionType !== 'BROWSER' ? 'EDGE_HUB' : printerRoute,
            printerName: p?.name || printerName,
            receiptFooter,
            enableCutCommand,
            showReceiptLogo,
            showReceiptAddress,
            showReceiptInvoiceNumber,
            showReceiptPaymentDetails,
            showReceiptQrCode,
          },
          bill: sampleBill,
          items: sampleItems,
          isTestPrint: true,
        },
        'TEST',
        { printer: p ?? null }
      );
      await Promise.all([loadAll(), loadPrintHistory()]);
    } finally {
      if (p) setBusyPrinterId(null);
    }
  };

  const handleSetDefault = async (p: RestaurantPrinter) => {
    setBusyPrinterId(p.id);
    try {
      await api.setDefaultPrinter(p.id);
      showToast(`${p.name} set as default ${p.assignedRole.toLowerCase()} printer.`, 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update default printer', 'error');
    } finally {
      setBusyPrinterId(null);
    }
  };

  const handleDeletePrinter = async (p: RestaurantPrinter) => {
    if (!window.confirm(`Delete printer "${p.name}"? Print history entries remain preserved.`)) {
      return;
    }
    setBusyPrinterId(p.id);
    try {
      await api.deletePrinter(p.id);
      showToast(`Deleted "${p.name}".`, 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete printer', 'error');
    } finally {
      setBusyPrinterId(null);
    }
  };

  const handleCreateBridge = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingBridge(true);
    try {
      const res = await api.createPrintBridge({
        name: bridgeName.trim() || 'Windows Counter Bridge',
        platform: 'WINDOWS',
      });
      setNewPairingSecret({
        bridgeName: res.bridge.name,
        pairingCode: res.pairingCode,
        expiresAt: res.expiresAt,
      });
      showToast('Pairing code generated (valid for 10 minutes).', 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create bridge pairing', 'error');
    } finally {
      setCreatingBridge(false);
    }
  };

  const handleRotateBridge = async (b: PrintBridge) => {
    try {
      const res = await api.rotateBridgePairing(b.id);
      setNewPairingSecret({
        bridgeName: res.bridge.name,
        pairingCode: res.pairingCode,
        expiresAt: res.expiresAt,
      });
      showToast('Previous bridge token revoked and new pairing code issued.', 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to rotate pairing code', 'error');
    }
  };

  const handleRevokeBridge = async (b: PrintBridge) => {
    if (!window.confirm(`Revoke access for bridge "${b.name}"?`)) return;
    try {
      await api.revokePrintBridge(b.id);
      showToast(`Bridge "${b.name}" revoked.`, 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to revoke bridge', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await api.updateFullPrinterSettings({
        receiptPaperWidth: paperWidth,
        receiptMarginMm: marginMm,
        receiptAlignment: alignment,
        printerRoute,
        printerName,
        receiptFooter,
        defaultReceiptPrinterId: defaultReceiptPrinterId || null,
        defaultKitchenPrinterId: defaultKitchenPrinterId || null,
        autoPrintAfterBilling,
        printCopies,
        enableCutCommand,
        showReceiptLogo,
        showReceiptAddress,
        showReceiptInvoiceNumber,
        showReceiptPaymentDetails,
        showReceiptQrCode,
      });
      updateRestaurantState(res.restaurant);
      showToast('Printer & receipt settings saved.', 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRetryJob = async (job: PrintJob) => {
    if (job.status === 'UNKNOWN') {
      const proceed = window.confirm(
        'This print job timed out previously with an unknown hardware state. Have you checked the paper tray to make sure it did not already print?'
      );
      if (!proceed) return;
    }
    setRetryingJobId(job.id);
    try {
      await api.retryPrintJob(job.id);
      showToast('Print job queued for retry.', 'success');
      await loadPrintHistory();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retry blocked', 'error');
    } finally {
      setRetryingJobId(null);
    }
  };

  const filteredMatrix = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    if (!q) return PRINTER_COMPATIBILITY_REGISTRY;
    return PRINTER_COMPATIBILITY_REGISTRY.filter(
      (m) =>
        m.manufacturer.toLowerCase().includes(q) ||
        m.model.toLowerCase().includes(q) ||
        m.seriesLabel.toLowerCase().includes(q)
    );
  }, [matrixSearch]);

  if (loading) {
    return <div className="p-12 text-center text-sm text-[#86868B]">Loading printer workspace...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
            Thermal Hardware &amp; Bridge Connectivity
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
            Printer Management
          </h1>
          <p className="mt-1 text-[13.5px] text-[#6E6E73]">
            Connect your existing USB, LAN, Wi-Fi, Serial, or Windows receipt printers and manage print history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleTestPrint()}
            className="apple-btn-secondary"
          >
            <Printer className="h-4 w-4" />
            Browser Test Print
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setEditingPrinter(null);
                setWizardOpen(true);
              }}
              className="apple-btn-primary"
            >
              <Plus className="h-4 w-4" />
              Add Printer
            </button>
          )}
        </div>
      </div>

      {/* Section A: Printer Overview */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Total Printers
          </div>
          <div className="mt-1 text-2xl font-bold text-[#1D1D1F]">
            {overview?.totalPrinters ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Connected
          </div>
          <div className="mt-1 text-2xl font-bold text-[#17722F]">
            {overview?.connectedPrinters ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Disconnected
          </div>
          <div className="mt-1 text-2xl font-bold text-[#6E6E73]">
            {overview?.disconnectedPrinters ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Default Receipt
          </div>
          <div className="mt-1 truncate text-sm font-semibold text-[#1D1D1F]">
            {overview?.defaultReceiptPrinter?.name || 'Browser Fallback'}
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Default Kitchen
          </div>
          <div className="mt-1 truncate text-sm font-semibold text-[#1D1D1F]">
            {overview?.defaultKitchenPrinter?.name || 'Not Assigned'}
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Last Success Print
          </div>
          <div className="mt-1 truncate text-xs font-medium text-[#1D1D1F]">
            {overview?.lastSuccessfulPrint
              ? formatDateTimeInTz(overview.lastSuccessfulPrint.createdAt, tz)
              : 'None recorded'}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-black/[0.07] pb-3">
        {(
          [
            ['printers', 'Connected Printers & Bridge'],
            ['settings', 'Printer & Receipt Settings'],
            ['history', 'Print History'],
            ['matrix', 'Compatibility & Troubleshooting'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`min-h-9 rounded-full px-4 text-xs font-semibold transition-colors ${
              activeTab === key
                ? 'bg-[#1D1D1F] text-white'
                : 'bg-white text-[#3A3A3C] border border-black/[0.08] hover:bg-black/[0.04]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Connected Printers & Print Bridge */}
      {activeTab === 'printers' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Registered Printers */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#1D1D1F]">
                Registered Printers ({printers.length})
              </h2>
              <button
                type="button"
                onClick={loadAll}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0071E3] hover:underline"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Status
              </button>
            </div>

            {!printers.length ? (
              <div className="rounded-2xl border border-dashed border-black/15 bg-white p-10 text-center">
                <Printer className="mx-auto h-9 w-9 text-[#86868B]" />
                <div className="mt-3 text-sm font-semibold text-[#1D1D1F]">
                  No hardware printers configured yet
                </div>
                <p className="mx-auto mt-1 max-w-md text-xs text-[#6E6E73]">
                  Browser print fallback is always available. Use the Add Printer wizard to configure your USB, LAN, Wi-Fi, Serial, or Windows receipt printer.
                </p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPrinter(null);
                      setWizardOpen(true);
                    }}
                    className="apple-btn-primary mt-4"
                  >
                    <Plus className="h-4 w-4" />
                    Launch Connection Wizard
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {printers.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-semibold text-[#1D1D1F]">{p.name}</span>
                          <StatusBadge status={p.connectionStatus} />
                          {p.isDefault && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#0071E3]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0071E3]">
                              <Star className="h-3 w-3" />
                              Default {p.assignedRole}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs text-[#6E6E73]">
                          {p.manufacturer} · {p.model} · <span className="font-medium text-[#1D1D1F]">{p.connectionType}</span> · {p.protocol} · {p.paperWidth}
                        </div>
                        {p.connectionConfig?.ipAddress && (
                          <div className="mt-0.5 font-mono-receipt text-[11px] text-[#6E6E73]">
                            Endpoint: {p.connectionConfig.ipAddress}:{p.connectionConfig.port || 9100}
                          </div>
                        )}
                        {p.connectionConfig?.windowsPrinterName && (
                          <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                            OS Queue: {p.connectionConfig.windowsPrinterName}
                          </div>
                        )}
                      </div>

                      <div className="text-right text-[11px] text-[#86868B]">
                        <div>
                          Connected: {p.lastConnectedAt ? formatDateTimeInTz(p.lastConnectedAt, tz) : 'Never'}
                        </div>
                        <div>
                          Test Print: {p.lastTestPrintAt ? formatDateTimeInTz(p.lastTestPrintAt, tz) : 'Not verified'}
                        </div>
                      </div>
                    </div>

                    {p.lastError && (
                      <div className="rounded-xl border border-[#FF3B30]/20 bg-[#FF3B30]/[0.06] px-3 py-2 text-xs text-[#C41E15]">
                        {p.lastError}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 border-t border-black/[0.06] pt-3">
                      <button
                        type="button"
                        disabled={busyPrinterId === p.id}
                        onClick={() => handleConnectProbe(p)}
                        className="apple-btn-secondary min-h-8 px-3 text-xs"
                      >
                        <PlugZap className="h-3.5 w-3.5" />
                        {p.connectionStatus === 'CONNECTED' ? 'Reconnect Check' : 'Connect'}
                      </button>

                      {p.connectionStatus === 'CONNECTED' && (
                        <button
                          type="button"
                          disabled={busyPrinterId === p.id}
                          onClick={() => handleDisconnectPrinter(p)}
                          className="apple-btn-secondary min-h-8 px-3 text-xs"
                        >
                          <Unplug className="h-3.5 w-3.5" />
                          Disconnect
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyPrinterId === p.id}
                        onClick={() => handleTestPrint(p)}
                        className="apple-btn-secondary min-h-8 px-3 text-xs"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Test Print
                      </button>

                      {isOwner && !p.isDefault && (
                        <button
                          type="button"
                          disabled={busyPrinterId === p.id}
                          onClick={() => handleSetDefault(p)}
                          className="apple-btn-secondary min-h-8 px-3 text-xs"
                        >
                          <Star className="h-3.5 w-3.5" />
                          Set Default
                        </button>
                      )}

                      {isOwner && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPrinter(p);
                              setWizardOpen(true);
                            }}
                            className="apple-btn-secondary min-h-8 px-3 text-xs"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busyPrinterId === p.id}
                            onClick={() => handleDeletePrinter(p)}
                            className="ml-auto inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#C41E15] hover:bg-[#FF3B30]/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Kanak Print Bridge + Android / iPad Guidance */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#1D1D1F]">Kanak Print Bridge</h2>
                  <p className="mt-0.5 text-xs text-[#6E6E73]">
                    Lightweight local utility for USB, Windows Driver, LAN, and Serial printers
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    localBridge?.reachable
                      ? 'bg-[#34C759]/12 text-[#17722F]'
                      : 'bg-black/[0.06] text-[#6E6E73]'
                  }`}
                >
                  {localBridge?.reachable ? 'Local Bridge Active' : 'Not Detected on This Device'}
                </span>
              </div>

              <div className="rounded-xl border border-black/[0.06] bg-[#F5F5F7] p-3 text-xs text-[#3A3A3C]">
                {localBridge?.reachable ? (
                  <div className="space-y-1">
                    <div className="font-semibold text-[#17722F]">
                      Connected to local agent ({localBridge.platform})
                    </div>
                    <div>
                      Paired: {localBridge.paired ? localBridge.bridgeName || 'Yes' : 'Not paired yet'}
                    </div>
                    {localBridge.pendingCloudSyncCount > 0 && (
                      <div className="text-[#9A5300]">
                        Offline queue: {localBridge.pendingCloudSyncCount} ACKs waiting to sync
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    Install &amp; run <code className="font-mono-receipt">print-bridge</code> on your Windows billing PC to enable silent USB/LAN/Serial thermal printing from Desktop, Android tablets, and iPads.
                  </div>
                )}
              </div>

              {isOwner && (
                <form onSubmit={handleCreateBridge} className="flex gap-2">
                  <input
                    type="text"
                    value={bridgeName}
                    onChange={(e) => setBridgeName(e.target.value)}
                    placeholder="Windows Counter PC"
                    className="apple-input flex-1"
                  />
                  <button
                    type="submit"
                    disabled={creatingBridge}
                    className="apple-btn-primary shrink-0 px-4 text-xs"
                  >
                    <Terminal className="h-3.5 w-3.5" />
                    {creatingBridge ? 'Creating...' : 'Pair Bridge'}
                  </button>
                </form>
              )}

              {newPairingSecret && (
                <div className="space-y-2 rounded-xl border border-[#0071E3]/30 bg-[#0071E3]/[0.06] p-3.5 text-xs">
                  <div className="font-semibold text-[#1D1D1F]">
                    One-time Pairing Code for {newPairingSecret.bridgeName}
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 font-mono-receipt text-sm font-bold">
                      {newPairingSecret.pairingCode}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(newPairingSecret.pairingCode);
                        showToast('Pairing code copied.', 'info');
                      }}
                      className="apple-btn-secondary min-h-8 px-2.5 text-xs"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <code className="block overflow-x-auto rounded-lg bg-[#1D1D1F] p-2.5 font-mono-receipt text-[11px] text-white">
                    node src/cli.mjs pair --api {window.location.origin} --code {newPairingSecret.pairingCode}
                  </code>
                </div>
              )}

              {bridges.length > 0 && (
                <div className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.08]">
                  {bridges.map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1D1D1F]">{b.name}</div>
                        <div className="text-[11px] text-[#6E6E73]">
                          {b.platform} · {b.status}
                          {b.lastSeenAt ? ` · Seen ${formatDateTimeInTz(b.lastSeenAt, tz)}` : ''}
                        </div>
                      </div>
                      {isOwner && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRotateBridge(b)}
                            className="rounded-lg border border-black/10 px-2 py-1 text-[11px] font-medium hover:bg-black/[0.04]"
                          >
                            Rotate
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeBridge(b)}
                            className="rounded-lg px-2 py-1 text-[11px] font-medium text-[#C41E15] hover:bg-[#FF3B30]/10"
                          >
                            Revoke
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 text-xs text-[#6E6E73] space-y-2">
              <div className="font-semibold text-[#1D1D1F]">
                Android Tablets, iPads &amp; Browser Print Fallback
              </div>
              <p>
                • <strong>iPad Safari &amp; Android Chrome</strong>: Browsers block raw USB &amp; Classic Bluetooth SPP access. Pair a local Windows PC with Kanak Print Bridge on your counter Wi-Fi to print remotely from tablets, or use <strong>Browser Print Fallback</strong> (OS Print / AirPrint).
              </p>
              <p>
                • <strong>Browser Print Fallback</strong> opens the system print dialog and requires confirming the print modal manually.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Printer & Receipt Settings */}
      {activeTab === 'settings' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleSaveSettings} className="space-y-5 lg:col-span-7">
            {/* General Settings */}
            <section className="rounded-2xl border border-black/[0.08] bg-white p-6 space-y-4">
              <h2 className="text-[15px] font-semibold text-[#1D1D1F]">General Printer Settings</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Default Receipt Printer
                  </label>
                  <select
                    disabled={!isOwner}
                    value={defaultReceiptPrinterId}
                    onChange={(e) => setDefaultReceiptPrinterId(e.target.value)}
                    className="apple-input"
                  >
                    <option value="">Browser OS Print Fallback</option>
                    {printers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.connectionType})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Default Kitchen Printer (KOT)
                  </label>
                  <select
                    disabled={!isOwner}
                    value={defaultKitchenPrinterId}
                    onChange={(e) => setDefaultKitchenPrinterId(e.target.value)}
                    className="apple-input"
                  >
                    <option value="">Not Assigned</option>
                    {printers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.connectionType})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Default Paper Size
                  </label>
                  <AppleSegmented
                    value={paperWidth}
                    onChange={setPaperWidth}
                    fullWidth
                    options={[
                      { value: '58mm', label: '58mm Thermal' },
                      { value: '80mm', label: '80mm Thermal' },
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Print Copies ({printCopies})
                  </label>
                  <select
                    disabled={!isOwner}
                    value={printCopies}
                    onChange={(e) => setPrintCopies(Number(e.target.value))}
                    className="apple-input"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'Copy' : 'Copies'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.07]">
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="text-xs font-semibold text-[#1D1D1F]">
                      Auto-print after successful billing
                    </div>
                    <div className="text-[11px] text-[#6E6E73]">
                      Triggers receipt print automatically when a bill is finalized
                    </div>
                  </div>
                  <AppleSwitch
                    checked={autoPrintAfterBilling}
                    onChange={setAutoPrintAfterBilling}
                    label="Auto print"
                  />
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="text-xs font-semibold text-[#1D1D1F]">
                      Enable auto-cut command (when supported)
                    </div>
                    <div className="text-[11px] text-[#6E6E73]">
                      Skipped safely on printers without an auto-cutter
                    </div>
                  </div>
                  <AppleSwitch
                    checked={enableCutCommand}
                    onChange={setEnableCutCommand}
                    label="Enable cut command"
                  />
                </div>
              </div>
            </section>

            {/* Receipt Visibility Settings */}
            <section className="rounded-2xl border border-black/[0.08] bg-white p-6 space-y-4">
              <h2 className="text-[15px] font-semibold text-[#1D1D1F]">Receipt Formatting</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Alignment
                  </label>
                  <AppleSegmented
                    value={alignment}
                    onChange={setAlignment}
                    fullWidth
                    options={[
                      { value: 'CENTER', label: 'Centered' },
                      { value: 'LEFT', label: 'Left Aligned' },
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Margin ({marginMm}mm)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    value={marginMm}
                    onChange={(e) => setMarginMm(Number(e.target.value))}
                    className="mt-2 w-full accent-[#0071E3]"
                  />
                </div>
              </div>

              <div className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.07]">
                {[
                  ['Show restaurant logo', showReceiptLogo, setShowReceiptLogo],
                  ['Show restaurant address', showReceiptAddress, setShowReceiptAddress],
                  ['Show invoice number', showReceiptInvoiceNumber, setShowReceiptInvoiceNumber],
                  ['Show payment details', showReceiptPaymentDetails, setShowReceiptPaymentDetails],
                  ['Include QR code when supported', showReceiptQrCode, setShowReceiptQrCode],
                ].map(([label, checked, setter]) => (
                  <div key={String(label)} className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-xs font-medium text-[#1D1D1F]">{String(label)}</span>
                    <AppleSwitch
                      checked={Boolean(checked)}
                      onChange={setter as (next: boolean) => void}
                      label={String(label)}
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Custom Receipt Footer
                </label>
                <input
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="apple-input"
                />
              </div>

              {/* Advanced Settings Accordion */}
              <div className="rounded-xl border border-black/[0.07]">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-[#3A3A3C]"
                >
                  <span>Advanced Settings (Route &amp; Driver Label)</span>
                  {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {showAdvanced && (
                  <div className="grid gap-3 border-t border-black/[0.06] p-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#3A3A3C]">
                        Active Fallback Route
                      </label>
                      <select
                        value={printerRoute}
                        onChange={(e) => setPrinterRoute(e.target.value as PrinterRoute)}
                        className="apple-input"
                      >
                        <option value="BROWSER">Browser Print Dialog</option>
                        <option value="EDGE_HUB">Kanak Print Bridge (EDGE_HUB)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#3A3A3C]">
                        Display Printer Label
                      </label>
                      <input
                        type="text"
                        value={printerName}
                        onChange={(e) => setPrinterName(e.target.value)}
                        className="apple-input"
                      />
                    </div>
                  </div>
                )}
              </div>

              {isOwner && (
                <button type="submit" disabled={savingSettings} className="apple-btn-primary">
                  <Save className="h-4 w-4" />
                  {savingSettings ? 'Saving...' : 'Save Printer Settings'}
                </button>
              )}
            </section>
          </form>

          {/* Right: Live Receipt Preview */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5">
              <h2 className="mb-3 text-[15px] font-semibold text-[#1D1D1F]">
                Live {paperWidth} Receipt Preview
              </h2>
              {restaurant && sampleBill && (
                <div className="overflow-x-auto rounded-xl bg-[#F5F5F7] p-4">
                  <ReceiptTemplate
                    restaurant={{
                      ...restaurant,
                      showReceiptLogo,
                      showReceiptAddress,
                      showReceiptInvoiceNumber,
                      showReceiptPaymentDetails,
                    }}
                    bill={sampleBill}
                    items={sampleItems}
                    paperWidthOverride={paperWidth}
                    alignmentOverride={alignment}
                    marginMmOverride={marginMm}
                    footerOverride={receiptFooter}
                    isTestPrint
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Print History */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-black/[0.08] bg-white p-4">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#6E6E73]">Status</label>
              <select
                value={historyStatus}
                onChange={(e) => setHistoryStatus(e.target.value)}
                className="apple-input h-9 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="PRINTED">Successful</option>
                <option value="FAILED">Failed</option>
                <option value="PENDING">Pending / Queued</option>
                <option value="UNKNOWN">Unknown Timeout</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#6E6E73]">Printer</label>
              <select
                value={historyPrinterId}
                onChange={(e) => setHistoryPrinterId(e.target.value)}
                className="apple-input h-9 text-xs"
              >
                <option value="">All Printers</option>
                {printers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#6E6E73]">From</label>
              <input
                type="date"
                value={historyFrom}
                onChange={(e) => setHistoryFrom(e.target.value)}
                className="apple-input h-9 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#6E6E73]">To</label>
              <input
                type="date"
                value={historyTo}
                onChange={(e) => setHistoryTo(e.target.value)}
                className="apple-input h-9 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={loadPrintHistory}
              className="apple-btn-secondary min-h-9 px-3.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Apply Filters
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
            {!printJobs.length ? (
              <div className="p-10 text-center text-xs text-[#86868B]">
                No print jobs match these filters.
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06]">
                {printJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-receipt font-semibold text-[#1D1D1F]">
                          {job.billNumber || (job.jobType === 'TEST' ? 'TEST-PRINT' : 'BILL')}
                        </span>
                        <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-semibold text-[#3A3A3C]">
                          {job.jobType}
                        </span>
                        <span className="text-[#6E6E73]">
                          {job.printerNameSnapshot || (job.printerRoute === 'BROWSER' ? 'Browser Print' : 'Print Bridge')} · {job.paperWidth}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#86868B]">
                        {formatDateTimeInTz(job.createdAt, tz)} · Attempts: {job.attempts}
                        {job.errorDetails ? ` · Error: ${job.errorDetails}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          job.status === 'PRINTED'
                            ? 'bg-[#34C759]/12 text-[#17722F]'
                            : job.status === 'FAILED' || job.status === 'UNKNOWN'
                              ? 'bg-[#FF3B30]/12 text-[#C41E15]'
                              : 'bg-[#FF9500]/12 text-[#9A5300]'
                        }`}
                      >
                        {job.status === 'PRINTED' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {job.status}
                      </span>

                      {(job.status === 'FAILED' || job.status === 'UNKNOWN') && (
                        <button
                          type="button"
                          disabled={retryingJobId === job.id}
                          onClick={() => handleRetryJob(job)}
                          className="apple-btn-secondary min-h-8 px-2.5 text-[11px]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Compatibility Matrix & Troubleshooting */}
      {activeTab === 'matrix' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#1D1D1F]">
                  Indian Thermal Printer Candidate Matrix
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  These are candidate compatibility profiles. Physical Test Print is required on your exact hardware to mark a printer verified.
                </p>
              </div>
              <input
                type="text"
                value={matrixSearch}
                onChange={(e) => setMatrixSearch(e.target.value)}
                placeholder="Filter brands/models..."
                className="apple-input h-9 sm:w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-black/[0.08] text-[11px] uppercase text-[#86868B]">
                  <tr>
                    <th className="py-2 pr-3">Manufacturer</th>
                    <th className="py-2 pr-3">Model / Series</th>
                    <th className="py-2 pr-3">Connections</th>
                    <th className="py-2 pr-3">Protocol</th>
                    <th className="py-2 pr-3">Paper</th>
                    <th className="py-2">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {filteredMatrix.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-3 font-semibold text-[#1D1D1F]">{row.manufacturer}</td>
                      <td className="py-2.5 pr-3">{row.model}</td>
                      <td className="py-2.5 pr-3 text-[#6E6E73]">
                        {row.recommendedConnections.join(', ')}
                      </td>
                      <td className="py-2.5 pr-3 font-mono-receipt">{row.defaultProtocol}</td>
                      <td className="py-2.5 pr-3">{row.paperWidths.join(' / ')}</td>
                      <td className="py-2.5">
                        <span className="rounded-full bg-[#FF9500]/12 px-2 py-0.5 text-[10px] font-semibold text-[#9A5300]">
                          Candidate · Test Required
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {[
              {
                title: 'Printer not detected',
                tips: [
                  'Confirm power LED is solid green and USB/LAN cable is seated.',
                  'Check Windows Printers & Scanners for the installed queue name.',
                  'Verify the selected connection type matches your cable (USB vs LAN vs Serial).',
                  'Use Manual Setup in Step 2 if auto-scan does not detect it.',
                ],
              },
              {
                title: 'Print bridge unavailable',
                tips: [
                  'Start kanak-print-bridge on the billing Windows PC (port 17420).',
                  'Ensure the bridge was paired with a valid 10-minute pairing code.',
                  'On Android/iPad, confirm the Windows bridge PC has internet access to receive queued jobs.',
                ],
              },
              {
                title: 'Incorrect characters (Tamil / regional text)',
                tips: [
                  'Standard thermal ROM codepages (CP437/CP858) cannot natively render Tamil glyphs.',
                  'Use Windows Driver / Browser Print fallback, or enable UTF-8 image fallback when supported.',
                ],
              },
              {
                title: 'Wrong paper alignment or size',
                tips: [
                  'Match Kanak 58mm vs 80mm setting to the physical roll width inside the printer.',
                  'Set Windows printing preferences paper size to 80mm/58mm Roll Paper and disable scaling.',
                ],
              },
            ].map((guide) => (
              <div
                key={guide.title}
                className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1D1D1F]">
                  <HelpCircle className="h-4 w-4 text-[#0071E3]" />
                  {guide.title}
                </div>
                <ul className="space-y-1 text-xs text-[#6E6E73]">
                  {guide.tips.map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isOwner && (
        <div className="flex items-center gap-2 rounded-xl border border-[#FF9500]/25 bg-[#FF9500]/10 px-4 py-3 text-xs text-[#9A5300]">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          You are viewing Printer Management as a Cashier. Adding, editing, deleting, or pairing printers requires Owner permissions.
        </div>
      )}

      <AddPrinterWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        restaurant={restaurant}
        editingPrinter={editingPrinter}
        onSaved={() => {
          loadAll();
        }}
      />
    </div>
  );
}
