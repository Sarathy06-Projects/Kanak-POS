import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  PlugZap,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Unplug,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { formatDateTimeInTz } from '../../lib/currency';
import { buildVirtualEscPosReceipt } from '../../lib/escpos-engine';
import { probePrinterViaLocalBridge } from '../../lib/print-engine';
import { buildSampleReceipt } from '../../lib/printer-sample';
import type { PaperWidth, PrinterDetailResponse, PrintJob } from '../../lib/types';
import { AppleSegmented, AppleSwitch } from '../../components/AppleControls';
import { PrinterCenterLayout } from '../../components/printer/PrinterCenterLayout';

type DetailTab = 'overview' | 'configuration' | 'assignments' | 'history' | 'diagnostics';

const ALL_PURPOSES = [
  { id: 'RECEIPT', label: 'Customer Receipts' },
  { id: 'KITCHEN', label: 'Kitchen Order Tickets (KOT)' },
  { id: 'BAR', label: 'Bar / Beverage Station' },
  { id: 'PACKING', label: 'Packing Slips' },
  { id: 'COUNTER', label: 'Counter Copy' },
  { id: 'BACKUP', label: 'Backup Failover' },
] as const;

export function PrinterDetailPage() {
  const { printerId } = useParams<{ printerId: string }>();
  const navigate = useNavigate();
  const { restaurant, effectiveRole, printReceipt } = useAuth();
  const { showToast } = useToast();
  const isOwner = effectiveRole === 'OWNER';
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  const [tab, setTab] = useState<DetailTab>('overview');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<PrinterDetailResponse | null>(null);
  const [saving, setSaving] = useState(false);

  // Editable config state
  const [name, setName] = useState('');
  const [location, setLocation] = useState('Main Counter');
  const [paperWidth, setPaperWidth] = useState<PaperWidth>('80mm');
  const [encoding, setEncoding] = useState('CP437');
  const [ipAddress, setIpAddress] = useState('');
  const [port, setPort] = useState('9100');
  const [purposes, setPurposes] = useState<string[]>(['RECEIPT']);
  const [isDefault, setIsDefault] = useState(false);

  // Diagnostics state
  const [diagLog, setDiagLog] = useState<Array<{ check: string; ok: boolean; detail: string }>>([]);

  const loadDetail = useCallback(async () => {
    if (!printerId) return;
    setLoading(true);
    try {
      const res = await api.getPrinterDetail(printerId);
      setDetail(res);
      setName(res.printer.name);
      setLocation(res.printer.location || 'Main Counter');
      setPaperWidth(res.printer.paperWidth);
      setEncoding(res.printer.capabilities.characterEncoding || 'CP437');
      setIpAddress(res.printer.connectionConfig.ipAddress || '');
      setPort(String(res.printer.connectionConfig.port || 9100));
      setPurposes(
        res.printer.assignedPurposes?.length
          ? res.printer.assignedPurposes
          : [res.printer.assignedRole]
      );
      setIsDefault(res.printer.isDefault);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load printer detail', 'error');
    } finally {
      setLoading(false);
    }
  }, [printerId, showToast]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    try {
      await api.updatePrinter(detail.printer.id, {
        name: name.trim() || detail.printer.name,
        location: location.trim() || 'Main Counter',
        paperWidth,
        isDefault,
        assignedPurposes: purposes,
        capabilities: {
          ...detail.printer.capabilities,
          characterEncoding: encoding,
        },
        connectionConfig: {
          ...detail.printer.connectionConfig,
          ...(ipAddress.trim() ? { ipAddress: ipAddress.trim(), port: Number(port) || 9100 } : {}),
        },
      });
      showToast('Printer configuration updated.', 'success');
      await loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunDiagnostics = async () => {
    if (!detail) return;
    const p = detail.printer;
    const checks: Array<{ check: string; ok: boolean; detail: string }> = [];

    if (p.connectionType === 'BROWSER') {
      checks.push({
        check: 'Browser Print Transport',
        ok: typeof window !== 'undefined' && typeof window.print === 'function',
        detail: 'OS print dialog / Save as PDF available in browser.',
      });
    } else {
      const probe = await probePrinterViaLocalBridge(p);
      const onlineCloudBridge = detail.bridge?.status === 'ONLINE' ? detail.bridge : null;
      if (!probe.ok && probe.errorCode === 'BRIDGE_UNAVAILABLE' && onlineCloudBridge) {
        checks.push({
          check: `Cloud Bridge Relay (${onlineCloudBridge.name})`,
          ok: true,
          detail:
            'Local bridge is running on the counter PC and connected to Kanak Cloud; queued hardware jobs dispatch automatically.',
        });
      } else {
        checks.push({
          check: `Local Bridge & ${p.connectionType} Probe`,
          ok: probe.ok,
          detail: probe.ok
            ? 'Bridge reached endpoint cleanly.'
            : probe.errorMessage || 'Local bridge unreachable or printer offline.',
        });
      }
    }

    const compiled = buildVirtualEscPosReceipt(
      {
        restaurantName: restaurant?.name || 'Kanak POS',
        billNumber: 'DIAG-CHECK',
        dateTimeText: new Date().toISOString(),
        items: [{ name: 'Diagnostic Test Line', quantity: 1, unitPriceFormatted: 'Rs. 1.00', lineTotalFormatted: 'Rs. 1.00' }],
        subtotalFormatted: 'Rs. 1.00',
        totalFormatted: 'Rs. 1.00',
        paperWidth: p.paperWidth,
        showLogo: p.capabilities.supportsImage,
        showQrCode: p.capabilities.supportsQrCode,
        showBarcode: p.capabilities.supportsBarcode,
        enableCutCommand: p.capabilities.supportsCut,
      },
      p.capabilities
    );

    checks.push({
      check: 'ESC/POS Capability & Status Query (DLE EOT 1)',
      ok: compiled.rendered.errors.length === 0 && compiled.rendered.statusQueried,
      detail: `${compiled.bytes.length} bytes generated cleanly; ${compiled.commands.length} commands parsed.`,
    });

    setDiagLog(checks);
    showToast('Printer diagnostics completed.', 'info');
  };

  const handleReprint = async (job: PrintJob) => {
    if (!job.billId || !detail) {
      if (restaurant && detail) {
        const s = buildSampleReceipt(restaurant);
        await printReceipt(
          {
            restaurant: { ...restaurant, receiptPaperWidth: detail.printer.paperWidth },
            bill: s.bill,
            items: s.items,
            isTestPrint: true,
          },
          'TEST',
          { printer: detail.printer }
        );
        await loadDetail();
      }
      return;
    }
    try {
      const res = await api.getBill(job.billId);
      await printReceipt(
        { restaurant: res.restaurant, bill: res.bill, items: res.items },
        'REPRINT',
        { printer: detail.printer }
      );
      await loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reprint failed', 'error');
    }
  };

  if (loading && !detail) {
    return (
      <PrinterCenterLayout title="Printer Details" subtitle="Loading printer profile...">
        <div className="rounded-xl border border-black/[0.08] bg-white p-10 text-center text-xs text-[#6E6E73]">
          Loading printer telemetry...
        </div>
      </PrinterCenterLayout>
    );
  }

  if (!detail) {
    return (
      <PrinterCenterLayout title="Printer Not Found" subtitle="The requested device does not exist.">
        <Link to="/printer/devices" className="apple-btn-secondary inline-flex">
          <ArrowLeft className="h-4 w-4" />
          Back to Printers
        </Link>
      </PrinterCenterLayout>
    );
  }

  const p = detail.printer;

  return (
    <PrinterCenterLayout
      title={p.name}
      subtitle={`${p.manufacturer} ${p.model} · ${p.connectionType} · ${p.location || 'Main Counter'}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/printer/devices" className="apple-btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            All Printers
          </Link>
          <button
            type="button"
            onClick={async () => {
              if (!restaurant) return;
              const sample = buildSampleReceipt(restaurant);
              await printReceipt(
                {
                  restaurant: { ...restaurant, receiptPaperWidth: p.paperWidth },
                  bill: sample.bill,
                  items: sample.items,
                  isTestPrint: true,
                },
                'TEST',
                { printer: p }
              );
              await loadDetail();
            }}
            className="apple-btn-secondary"
          >
            <Printer className="h-4 w-4" />
            Test Print
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm(`Delete "${p.name}"?`)) return;
                await api.deletePrinter(p.id);
                navigate('/printer/devices');
              }}
              className="apple-btn-secondary text-[#C41E15]"
            >
              <Trash2 className="h-4 w-4" />
              Remove
            </button>
          )}
        </div>
      }
    >
      {/* Detail Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-black/[0.07] pb-2.5">
        {(
          [
            ['overview', 'Overview'],
            ['configuration', 'Configuration'],
            ['assignments', 'Assignments'],
            ['history', `Print History (${detail.recentJobs.length})`],
            ['diagnostics', 'Diagnostics'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === k
                ? 'bg-[#0071E3] text-white'
                : 'border border-black/[0.08] bg-white text-[#3A3A3C] hover:bg-black/[0.04]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview */}
      {tab === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-4 lg:col-span-7">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">Device Information &amp; Connection</h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[#6E6E73]">Connection State</div>
                <div className="mt-0.5 font-bold text-[#1D1D1F]">{p.connectionStatus}</div>
              </div>
              <div>
                <div className="text-[#6E6E73]">Location</div>
                <div className="mt-0.5 font-semibold text-[#1D1D1F]">{p.location || 'Main Counter'}</div>
              </div>
              <div>
                <div className="text-[#6E6E73]">Transport / Language</div>
                <div className="mt-0.5 font-semibold text-[#1D1D1F]">
                  {p.connectionType} · {p.protocol}
                </div>
              </div>
              <div>
                <div className="text-[#6E6E73]">Local Bridge</div>
                <div className="mt-0.5 font-semibold text-[#1D1D1F]">
                  {detail.bridge ? `${detail.bridge.name} (${detail.bridge.status})` : 'No Bridge Linked'}
                </div>
              </div>
              <div>
                <div className="text-[#6E6E73]">Last Heartbeat / Connected</div>
                <div className="mt-0.5 text-[#1D1D1F]">
                  {p.lastConnectedAt ? formatDateTimeInTz(p.lastConnectedAt, tz) : 'Never'}
                </div>
              </div>
              <div>
                <div className="text-[#6E6E73]">Last Successful Test / Print</div>
                <div className="mt-0.5 text-[#1D1D1F]">
                  {p.lastTestPrintAt ? formatDateTimeInTz(p.lastTestPrintAt, tz) : 'Not verified'}
                </div>
              </div>
            </div>

            {p.lastError && (
              <div className="rounded-lg border border-[#FF3B30]/25 bg-[#FF3B30]/10 p-3 text-xs text-[#C41E15]">
                Last Error: {p.lastError}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-3 lg:col-span-5">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">Printer Capabilities</h2>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                ['Encoding', p.capabilities.characterEncoding],
                ['Alignment', p.capabilities.supportsAlignment ? 'Yes' : 'No'],
                ['Bold Text', p.capabilities.supportsBold ? 'Yes' : 'No'],
                ['Bitmap Logo', p.capabilities.supportsImage ? 'Yes' : 'No'],
                ['QR Code', p.capabilities.supportsQrCode ? 'Yes' : 'No'],
                ['Barcode', p.capabilities.supportsBarcode ? 'Yes' : 'No'],
                ['Auto Cutter', p.capabilities.supportsCut ? 'Yes' : 'No'],
                ['Cash Drawer', p.capabilities.supportsCashDrawer ? 'Yes' : 'No'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between rounded-lg bg-[#F5F5F7] px-3 py-2">
                  <span className="text-[#6E6E73]">{k}</span>
                  <span className="font-semibold text-[#1D1D1F]">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Configuration */}
      {tab === 'configuration' && (
        <form onSubmit={handleSaveConfig} className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-4 text-xs max-w-2xl">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-[#3A3A3C]">Display Name</label>
              <input
                type="text"
                disabled={!isOwner}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="apple-input"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3A3A3C]">Location</label>
              <input
                type="text"
                disabled={!isOwner}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="apple-input"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3A3A3C]">Paper Width</label>
              <AppleSegmented
                value={paperWidth}
                onChange={setPaperWidth}
                fullWidth
                options={[
                  { value: '58mm', label: '58mm' },
                  { value: '80mm', label: '80mm' },
                ]}
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3A3A3C]">Character Encoding</label>
              <select
                disabled={!isOwner}
                value={encoding}
                onChange={(e) => setEncoding(e.target.value)}
                className="apple-input"
              >
                <option value="CP437">CP437</option>
                <option value="CP858">CP858</option>
                <option value="UTF-8">UTF-8</option>
              </select>
            </div>
            {(p.connectionType === 'LAN' || p.connectionType === 'WIFI') && (
              <>
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">IP Address</label>
                  <input
                    type="text"
                    disabled={!isOwner}
                    value={ipAddress}
                    onChange={(e) => setIpAddress(e.target.value)}
                    className="apple-input font-mono-receipt"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">TCP Port</label>
                  <input
                    type="number"
                    disabled={!isOwner}
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                    className="apple-input font-mono-receipt"
                  />
                </div>
              </>
            )}
          </div>

          {isOwner && (
            <button type="submit" disabled={saving} className="apple-btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          )}
        </form>
      )}

      {/* Tab 3: Assignments */}
      {tab === 'assignments' && (
        <form onSubmit={handleSaveConfig} className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-4 text-xs max-w-2xl">
          <div>
            <h2 className="text-sm font-semibold text-[#1D1D1F]">Workflow Purposes</h2>
            <p className="text-[#6E6E73]">
              Choose which print jobs this printer accepts. Configure primary/backup workflows in{' '}
              <Link to="/printer/routing" className="text-[#0071E3] hover:underline">
                Print Routing
              </Link>.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {ALL_PURPOSES.map((opt) => {
              const checked = purposes.includes(opt.id);
              return (
                <label
                  key={opt.id}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-black/[0.08] px-3 py-2.5"
                >
                  <span className="font-medium text-[#1D1D1F]">{opt.label}</span>
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? Array.from(new Set([...purposes, opt.id]))
                        : purposes.filter((x) => x !== opt.id);
                      setPurposes(next.length ? next : [opt.id]);
                    }}
                    className="accent-[#0071E3]"
                  />
                </label>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-lg bg-[#F5F5F7] px-3.5 py-2.5">
            <span className="font-semibold text-[#1D1D1F]">
              Set as default {p.assignedRole} printer
            </span>
            <AppleSwitch checked={isDefault} onChange={setIsDefault} label="Default printer" />
          </div>

          <div>
            <div className="mb-1.5 font-semibold text-[#3A3A3C]">
              Assigned Menu Categories ({detail.assignedCategories.length})
            </div>
            {detail.assignedCategories.length === 0 ? (
              <div className="rounded-lg bg-[#F5F5F7] p-3 text-[#6E6E73]">
                No category overrides directly pinned here. Manage category mapping in Print Routing.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {detail.assignedCategories.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-full bg-[#0071E3]/10 px-2.5 py-0.5 font-semibold text-[#0071E3]"
                  >
                    {c.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {isOwner && (
            <button type="submit" disabled={saving} className="apple-btn-primary">
              <Save className="h-4 w-4" />
              Save Assignments
            </button>
          )}
        </form>
      )}

      {/* Tab 4: Print History */}
      {tab === 'history' && (
        <div className="rounded-xl border border-black/[0.08] bg-white overflow-hidden">
          {detail.recentJobs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E6E73]">
              No print jobs recorded for this printer yet.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F5F7] text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                <tr>
                  <th className="px-4 py-2.5">Bill / Ref</th>
                  <th className="px-4 py-2.5">Purpose / Type</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Attempts</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {detail.recentJobs.map((j) => (
                  <tr key={j.id}>
                    <td className="px-4 py-2.5 font-mono-receipt font-semibold text-[#1D1D1F]">
                      {j.billNumber || 'TEST'}
                    </td>
                    <td className="px-4 py-2.5 text-[#3A3A3C]">
                      {j.printPurpose || 'RECEIPT'} · {j.jobType}
                    </td>
                    <td className="px-4 py-2.5 font-semibold">{j.status}</td>
                    <td className="px-4 py-2.5">{j.attempts}</td>
                    <td className="px-4 py-2.5 text-[#6E6E73]">
                      {formatDateTimeInTz(j.createdAt, tz)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleReprint(j)}
                        className="inline-flex items-center gap-1 rounded border border-black/10 px-2.5 py-1 text-[11px] font-semibold hover:bg-black/[0.04]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reprint
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Tab 5: Diagnostics */}
      {tab === 'diagnostics' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-4 text-xs lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1D1D1F]">Live Printer Diagnostics</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleRunDiagnostics}
                  className="apple-btn-primary min-h-8 px-3 text-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Run Connection &amp; Status Query
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.updatePrinterConnectionStatus(p.id, {
                      connectionStatus: 'DISCONNECTED',
                      verifiedBy: 'MANUAL_DISCONNECT',
                    });
                    await loadDetail();
                  }}
                  className="apple-btn-secondary min-h-8 px-3 text-xs"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Mark Offline
                </button>
              </div>
            </div>

            {diagLog.length === 0 ? (
              <div className="rounded-lg border border-dashed border-black/12 bg-[#F5F5F7]/60 p-6 text-center text-[#6E6E73]">
                Click &ldquo;Run Connection &amp; Status Query&rdquo; to probe local bridge connectivity and validate ESC/POS command generation.
              </div>
            ) : (
              <div className="space-y-2">
                {diagLog.map((d) => (
                  <div
                    key={d.check}
                    className={`flex items-start gap-2.5 rounded-lg border p-3 ${
                      d.ok
                        ? 'border-[#34C759]/30 bg-[#34C759]/[0.06] text-[#17722F]'
                        : 'border-[#FF3B30]/30 bg-[#FF3B30]/[0.06] text-[#C41E15]'
                    }`}
                  >
                    {d.ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <div>
                      <div className="font-semibold">{d.check}</div>
                      <div className="mt-0.5">{d.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div>
              <div className="mb-1.5 font-semibold text-[#3A3A3C]">
                Attempt Error Logs ({detail.attempts.filter((a) => a.errorMessage).length})
              </div>
              {detail.attempts.filter((a) => a.errorMessage).length === 0 ? (
                <p className="text-[#6E6E73]">No recent hardware transmission errors recorded.</p>
              ) : (
                <div className="space-y-1.5">
                  {detail.attempts
                    .filter((a) => a.errorMessage)
                    .map((a) => (
                      <div key={a.id} className="rounded-lg bg-[#FF3B30]/[0.06] p-2.5 text-[#9B1C1C]">
                        Attempt #{a.attemptNumber} ({a.adapter}): {a.errorMessage}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-2.5 text-xs text-[#3A3A3C] lg:col-span-5">
            <div className="flex items-center gap-2 font-semibold text-[#1D1D1F]">
              <PlugZap className="h-4 w-4 text-[#0071E3]" />
              Troubleshooting Guide ({p.connectionType})
            </div>
            <p>
              • Ensure power LED is solid and thermal roll is inserted with paper feeding cleanly under the platen roller.
            </p>
            {(p.connectionType === 'LAN' || p.connectionType === 'WIFI') && (
              <p>
                • Confirm static IP ({p.connectionConfig.ipAddress || 'not set'}) and TCP port{' '}
                {p.connectionConfig.port || 9100} respond from the billing PC running Kanak Print Bridge.
              </p>
            )}
            {p.connectionType === 'USB' && (
              <p>
                • On Windows, assign a shared USB/Windows queue or run Kanak Print Bridge on the counter computer so browser tabs can reach raw USB/Spooler ports.
              </p>
            )}
            <p>
              • To test receipt layout safely without hardware attached, use{' '}
              <Link to="/printer/virtual-lab" className="font-semibold text-[#0071E3] hover:underline">
                Virtual Printer Lab
              </Link>.
            </p>
          </div>
        </div>
      )}
    </PrinterCenterLayout>
  );
}
