import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Printer,
  RefreshCw,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { formatDateTimeInTz } from '../../lib/currency';
import { checkLocalBridgeHealth, type LocalBridgeHealth } from '../../lib/print-engine';
import type { PrinterOverviewResponse } from '../../lib/types';
import { AddPrinterWizardModal } from '../../components/printer/AddPrinterWizardModal';
import { BridgeManagementSection } from '../../components/printer/BridgeManagementSection';
import { PrinterCenterLayout } from '../../components/printer/PrinterCenterLayout';

export function PrinterOverviewPage() {
  const { restaurant, effectiveRole } = useAuth();
  const { showToast } = useToast();
  const isOwner = effectiveRole === 'OWNER';
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PrinterOverviewResponse | null>(null);
  const [localBridge, setLocalBridge] = useState<LocalBridgeHealth | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, br] = await Promise.all([
        api.getPrintersOverview(),
        checkLocalBridgeHealth(),
      ]);
      setData(ov);
      setLocalBridge(br);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load printer overview', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const ov = data?.overview;
  const printers = data?.printers ?? [];
  const bridges = data?.bridges ?? [];
  const attentionItems = data?.attentionItems ?? [];
  const recentActivity = data?.recentActivity ?? [];

  const total = ov?.totalPrinters ?? 0;
  const online = ov?.connectedPrinters ?? 0;
  const healthPct = total > 0 ? Math.round((online / total) * 100) : 100;

  return (
    <PrinterCenterLayout
      title="Printer Management Center"
      subtitle="Monitor hardware health, printer routing, local bridge status, and print activity across your restaurant."
      onAddPrinter={() => setWizardOpen(true)}
      actions={
        <button type="button" onClick={loadAll} className="apple-btn-secondary">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      {/* Unified Metrics Strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.06] sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: 'Registered Printers', value: String(total), tone: 'default' },
          { label: 'Online', value: String(online), tone: 'green' },
          { label: 'Offline', value: String(ov?.offlinePrinters ?? 0), tone: 'amber' },
          { label: 'Attention Needed', value: String(ov?.attentionPrinters ?? 0), tone: 'red' },
          { label: 'Print Jobs Today', value: String(ov?.jobsTodayCount ?? 0), tone: 'default' },
          { label: 'Failed Jobs', value: String(ov?.failedJobsCount ?? 0), tone: 'red' },
          {
            label: 'Last Successful Print',
            value: ov?.lastSuccessfulPrint
              ? formatDateTimeInTz(ov.lastSuccessfulPrint.createdAt, tz)
              : 'None yet',
            tone: 'small',
          },
        ].map((metric) => (
          <div key={metric.label} className="bg-white px-4 py-3.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#86868B]">
              {metric.label}
            </div>
            <div
              className={`mt-1 truncate ${
                metric.tone === 'small'
                  ? 'text-xs font-semibold text-[#1D1D1F]'
                  : metric.tone === 'green'
                    ? 'text-xl font-bold text-[#17722F]'
                    : metric.tone === 'red' && Number(metric.value) > 0
                      ? 'text-xl font-bold text-[#C41E15]'
                      : metric.tone === 'amber' && Number(metric.value) > 0
                        ? 'text-xl font-bold text-[#9A5300]'
                        : 'text-xl font-bold text-[#1D1D1F]'
              }`}
            >
              {metric.value}
            </div>
          </div>
        ))}
      </div>

      {/* Infrastructure Health + Attention Center */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Attention Center & Infrastructure Health */}
        <div className="space-y-5 lg:col-span-7">
          {/* Printer Health & Telemetry Summary */}
          <div className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#1D1D1F]">Infrastructure Health</h2>
                <p className="text-xs text-[#6E6E73]">
                  Live database state and bridge heartbeat telemetry
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  ov?.connectionStatus === 'CONNECTED'
                    ? 'bg-[#34C759]/12 text-[#17722F]'
                    : ov?.connectionStatus === 'REQUIRES_SETUP'
                      ? 'bg-black/[0.06] text-[#6E6E73]'
                      : 'bg-[#FF9500]/14 text-[#9A5300]'
                }`}
              >
                {total === 0
                  ? 'Browser Print Active (No Hardware Paired)'
                  : `${healthPct}% Online (${online}/${total})`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-black/[0.06] pt-3.5 text-xs sm:grid-cols-4">
              <div>
                <div className="text-[#6E6E73]">Local Bridge</div>
                <div className="mt-0.5 font-semibold text-[#1D1D1F]">
                  {(ov?.onlineBridgeCount ?? 0) > 0 || localBridge?.reachable
                    ? 'Connected'
                    : 'Not Connected'}
                </div>
              </div>
              <div>
                <div className="text-[#6E6E73]">Last Heartbeat</div>
                <div className="mt-0.5 font-semibold text-[#1D1D1F]">
                  {ov?.lastBridgeHeartbeat
                    ? formatDateTimeInTz(ov.lastBridgeHeartbeat, tz)
                    : 'No heartbeat'}
                </div>
              </div>
              <div>
                <div className="text-[#6E6E73]">Pending Jobs</div>
                <div className="mt-0.5 font-semibold text-[#1D1D1F]">
                  {ov?.pendingJobsCount ?? 0} in queue
                </div>
              </div>
              <div>
                <div className="text-[#6E6E73]">Receipt / KOT</div>
                <div className="mt-0.5 truncate font-semibold text-[#1D1D1F]">
                  {ov?.defaultReceiptPrinter?.name || 'Browser'} /{' '}
                  {ov?.defaultKitchenPrinter?.name || 'Unassigned'}
                </div>
              </div>
            </div>
          </div>

          {/* Attention Center */}
          <div className="rounded-xl border border-black/[0.08] bg-white">
            <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#1D1D1F]">Attention Center</h2>
                <p className="text-xs text-[#6E6E73]">
                  Hardware disconnects, failed jobs, unassigned routes, and configuration issues
                </p>
              </div>
              <span className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-[#3A3A3C]">
                {attentionItems.length} active
              </span>
            </div>

            {attentionItems.length === 0 ? (
              <div className="flex items-center gap-3 px-5 py-6 text-xs text-[#17722F]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>All configured printers, bridges, and print routes are healthy.</span>
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06]">
                {attentionItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      {item.severity === 'ERROR' ? (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C41E15]" />
                      ) : item.category === 'PRINTER_DISCONNECTED' ||
                        item.category === 'BRIDGE_UNAVAILABLE' ? (
                        <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5300]" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5300]" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1D1D1F]">{item.title}</div>
                        <div className="mt-0.5 text-[#6E6E73]">{item.detail}</div>
                      </div>
                    </div>

                    <Link
                      to={item.targetPath}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0071E3] hover:bg-[#0071E3]/[0.05]"
                    >
                      {item.targetLabel}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Recent Activity Timeline */}
        <div className="rounded-xl border border-black/[0.08] bg-white lg:col-span-5">
          <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[#1D1D1F]">Recent Activity</h2>
              <p className="text-xs text-[#6E6E73]">
                Latest prints, failures, reprints &amp; configuration changes
              </p>
            </div>
            <Link to="/printer/activity" className="text-xs font-semibold text-[#0071E3] hover:underline">
              View All
            </Link>
          </div>

          {recentActivity.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-[#86868B]">
              <Printer className="mx-auto mb-2 h-6 w-6 opacity-50" />
              No print jobs or configuration changes recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-black/[0.05] max-h-[380px] overflow-y-auto">
              {recentActivity.map((act) => (
                <div key={act.id} className="flex items-start justify-between gap-3 px-5 py-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#1D1D1F]">{act.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#6E6E73]">{act.subtitle}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        act.status === 'PRINTED'
                          ? 'bg-[#34C759]/12 text-[#17722F]'
                          : act.status === 'FAILED'
                            ? 'bg-[#FF3B30]/12 text-[#C41E15]'
                            : act.status === 'INFO'
                              ? 'bg-black/[0.06] text-[#3A3A3C]'
                              : 'bg-[#0071E3]/10 text-[#0071E3]'
                      }`}
                    >
                      {act.status}
                    </span>
                    <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#86868B]">
                      <Clock className="h-2.5 w-2.5" />
                      {formatDateTimeInTz(act.timestamp, tz)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Local Print Bridge Management */}
      <BridgeManagementSection
        bridges={bridges}
        printers={printers}
        localBridge={localBridge}
        timezone={tz}
        isOwner={isOwner}
        onRefresh={loadAll}
      />

      {/* Guided Add Printer Wizard */}
      <AddPrinterWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        restaurant={data?.restaurant ?? restaurant}
        onSaved={() => {
          setWizardOpen(false);
          loadAll();
        }}
      />
    </PrinterCenterLayout>
  );
}
