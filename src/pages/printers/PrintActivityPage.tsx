import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { formatDateTimeInTz, formatMoney } from '../../lib/currency';
import { buildSampleReceipt } from '../../lib/printer-sample';
import type { PrintJob, PrintJobDetailResponse } from '../../lib/types';
import { PrinterCenterLayout } from '../../components/printer/PrinterCenterLayout';

type StatusFilter = 'ALL' | 'PRINTED' | 'FAILED' | 'PENDING' | 'CANCELLED';
type PurposeFilter = 'ALL' | 'RECEIPT' | 'KOT';

function renderJobStateLabel(status: PrintJob['status']): { label: string; cls: string } {
  switch (status) {
    case 'PRINTED':
      return { label: 'Printed (Acknowledged)', cls: 'bg-[#34C759]/12 text-[#17722F]' };
    case 'FAILED':
      return { label: 'Failed', cls: 'bg-[#FF3B30]/12 text-[#C41E15]' };
    case 'QUEUED':
      return { label: 'Queued (Awaiting Bridge)', cls: 'bg-[#0071E3]/10 text-[#0071E3]' };
    case 'SENT':
      return { label: 'Sent to Driver / Dialog', cls: 'bg-[#0071E3]/10 text-[#0071E3]' };
    case 'PENDING':
      return { label: 'Pending', cls: 'bg-[#FF9500]/12 text-[#9A5300]' };
    case 'CANCELLED':
      return { label: 'Cancelled', cls: 'bg-black/[0.06] text-[#6E6E73]' };
    default:
      return { label: 'Unknown / Timeout', cls: 'bg-[#FF9500]/14 text-[#9A5300]' };
  }
}

export function PrintActivityPage() {
  const { restaurant, printReceipt } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    () => (searchParams.get('status')?.toUpperCase() as StatusFilter) || 'ALL'
  );
  const [purposeFilter, setPurposeFilter] = useState<PurposeFilter>('ALL');

  // Slide-over job drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [jobDetail, setJobDetail] = useState<PrintJobDetailResponse | null>(null);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listPrintJobs(true, {
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        purpose: purposeFilter === 'ALL' ? undefined : purposeFilter,
      });
      setJobs(res.printJobs);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load print activity', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, purposeFilter, showToast]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const openJobDrawer = async (jobId: string) => {
    setDrawerOpen(true);
    setDrawerLoading(true);
    try {
      const res = await api.getPrintJobDetail(jobId);
      setJobDetail(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load job details', 'error');
      setDrawerOpen(false);
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleSafeRetry = async (job: PrintJob) => {
    try {
      await api.retryPrintJob(job.id);
      if (job.printerRoute === 'BROWSER') {
        if (job.billId) {
          const billRes = await api.getBill(job.billId);
          await printReceipt(
            { restaurant: billRes.restaurant, bill: billRes.bill, items: billRes.items },
            'REPRINT'
          );
        } else if (restaurant) {
          const sample = buildSampleReceipt(restaurant);
          await printReceipt(
            { restaurant, bill: sample.bill, items: sample.items, isTestPrint: true },
            'TEST'
          );
        }
      } else {
        showToast('Print job re-queued cleanly for Local Print Bridge (bill unchanged).', 'success');
      }
      await loadJobs();
      if (drawerOpen && jobDetail?.printJob.id === job.id) {
        openJobDrawer(job.id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retry failed', 'error');
    }
  };

  const handleCancel = async (job: PrintJob) => {
    try {
      await api.cancelPrintJob(job.id);
      showToast('Print job cancelled safely.', 'info');
      await loadJobs();
      if (drawerOpen && jobDetail?.printJob.id === job.id) {
        openJobDrawer(job.id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cancel failed', 'error');
    }
  };

  return (
    <PrinterCenterLayout
      title="Print Activity"
      subtitle="Trace every receipt and kitchen print job, inspect ESC/POS routing & retry attempts, and recover failures safely."
      actions={
        <button type="button" onClick={loadJobs} className="apple-btn-secondary">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.08] bg-white p-4">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ALL', 'All Statuses'],
              ['PRINTED', 'Successful'],
              ['FAILED', 'Failed'],
              ['PENDING', 'Pending'],
              ['CANCELLED', 'Cancelled'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setStatusFilter(k)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                statusFilter === k
                  ? 'bg-[#1D1D1F] text-white'
                  : 'border border-black/[0.08] bg-[#F5F5F7]/70 text-[#3A3A3C] hover:bg-black/[0.05]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ALL', 'All Workflows'],
              ['RECEIPT', 'Customer Receipts'],
              ['KOT', 'KOT / Kitchen / Bar'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setPurposeFilter(k)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                purposeFilter === k
                  ? 'bg-[#0071E3] text-white'
                  : 'border border-black/[0.08] bg-white text-[#3A3A3C] hover:bg-black/[0.04]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Activity Table */}
      <div className="overflow-hidden rounded-xl border border-black/[0.08] bg-white">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#6E6E73]">Loading print activity...</div>
        ) : jobs.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#6E6E73]">
            No print jobs match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-black/[0.06] bg-[#F5F5F7] text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                <tr>
                  <th className="px-4 py-3">Job ID</th>
                  <th className="px-4 py-3">Bill / Order Ref</th>
                  <th className="px-4 py-3">Printer</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Retries</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {jobs.map((job) => {
                  const st = renderJobStateLabel(job.status);
                  const canRetry =
                    job.status === 'FAILED' ||
                    job.status === 'UNKNOWN' ||
                    (job.status === 'PRINTED' && job.jobType === 'TEST');
                  const canCancel =
                    job.status === 'PENDING' || job.status === 'QUEUED' || job.status === 'SENT';

                  return (
                    <tr key={job.id} className="hover:bg-[#F5F5F7]/50">
                      <td className="px-4 py-3 font-mono-receipt text-[11px] text-[#6E6E73]">
                        {job.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3 font-mono-receipt font-semibold text-[#1D1D1F]">
                        {job.billNumber || (job.jobType === 'TEST' ? 'TEST PRINT' : '—')}
                      </td>
                      <td className="px-4 py-3 text-[#3A3A3C]">
                        <div className="font-medium">
                          {job.printerNameSnapshot || (job.printerRoute === 'BROWSER' ? 'Browser Dialog' : 'Bridge Printer')}
                        </div>
                        <div className="text-[10.5px] text-[#86868B]">
                          {job.protocol || 'BROWSER'} · {job.paperWidth}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#3A3A3C]">
                        {job.printPurpose || 'RECEIPT'} ({job.jobType})
                      </td>
                      <td className="px-4 py-3 text-[#6E6E73]">
                        {formatDateTimeInTz(job.createdAt, tz)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${st.cls}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono-receipt text-[#1D1D1F]">
                        {Math.max(0, job.attempts - 1)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openJobDrawer(job.id)}
                            className="inline-flex items-center gap-1 rounded border border-black/10 px-2 py-1 text-[11px] font-semibold hover:bg-black/[0.04]"
                          >
                            <Eye className="h-3 w-3" />
                            Details
                          </button>
                          {canRetry && (
                            <button
                              type="button"
                              onClick={() => handleSafeRetry(job)}
                              className="inline-flex items-center gap-1 rounded bg-[#0071E3] px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Retry
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => handleCancel(job)}
                              className="inline-flex items-center gap-1 rounded border border-black/10 px-2 py-1 text-[11px] font-semibold text-[#C41E15]"
                            >
                              <Ban className="h-3 w-3" />
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Job Detail Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[1px]">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-black/[0.08] px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1D1D1F]">Print Job Diagnostics</h2>
                <p className="font-mono-receipt text-[11px] text-[#6E6E73]">
                  {jobDetail?.printJob.id || 'Loading...'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.05]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {drawerLoading || !jobDetail ? (
                <p className="text-[#6E6E73]">Loading job telemetry...</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F5F5F7] p-4">
                    <div>
                      <div className="text-[#6E6E73]">Status</div>
                      <div className="mt-0.5 font-bold text-[#1D1D1F]">
                        {renderJobStateLabel(jobDetail.printJob.status).label}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E6E73]">Workflow / Type</div>
                      <div className="mt-0.5 font-semibold text-[#1D1D1F]">
                        {jobDetail.printJob.printPurpose} · {jobDetail.printJob.jobType}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E6E73]">Destination Printer</div>
                      <div className="mt-0.5 font-semibold text-[#1D1D1F]">
                        {jobDetail.printer?.name || jobDetail.printJob.printerNameSnapshot || 'Browser Dialog'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E6E73]">Route &amp; ESC/POS Generation</div>
                      <div className="mt-0.5 font-semibold text-[#1D1D1F]">
                        {jobDetail.printJob.printerRoute} ({jobDetail.printJob.protocol || 'BROWSER'})
                      </div>
                    </div>
                    {jobDetail.printJob.billNumber && (
                      <div>
                        <div className="text-[#6E6E73]">Linked Bill</div>
                        <div className="mt-0.5 font-mono-receipt font-semibold text-[#1D1D1F]">
                          {jobDetail.printJob.billNumber}{' '}
                          {typeof jobDetail.printJob.billTotalPaise === 'number'
                            ? `(${formatMoney(jobDetail.printJob.billTotalPaise, restaurant?.currency || 'INR')})`
                            : ''}
                        </div>
                      </div>
                    )}
                    <div>
                      <div className="text-[#6E6E73]">Acknowledged At</div>
                      <div className="mt-0.5 text-[#1D1D1F]">
                        {jobDetail.printJob.acknowledgedAt
                          ? formatDateTimeInTz(jobDetail.printJob.acknowledgedAt, tz)
                          : 'Awaiting hardware ACK'}
                      </div>
                    </div>
                  </div>

                  {jobDetail.printJob.errorDetails && (
                    <div className="rounded-xl border border-[#FF3B30]/25 bg-[#FF3B30]/10 p-3.5 text-[#C41E15]">
                      <div className="font-semibold">Error Information</div>
                      <div className="mt-0.5">{jobDetail.printJob.errorDetails}</div>
                    </div>
                  )}

                  {jobDetail.printJob.routingDecision && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#3A3A3C]">Routing Decision</div>
                      <pre className="overflow-auto rounded-lg bg-[#F5F5F7] p-3 font-mono-receipt text-[11px] text-[#1D1D1F]">
                        {JSON.stringify(jobDetail.printJob.routingDecision, null, 2)}
                      </pre>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="font-semibold text-[#3A3A3C]">
                      Retry &amp; Delivery Attempt History ({jobDetail.attempts.length})
                    </div>
                    {jobDetail.attempts.length === 0 ? (
                      <p className="text-[#6E6E73]">No individual attempt records logged.</p>
                    ) : (
                      <div className="space-y-2">
                        {jobDetail.attempts.map((a) => (
                          <div
                            key={a.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-black/[0.07] p-3"
                          >
                            <div>
                              <div className="flex items-center gap-1.5 font-semibold text-[#1D1D1F]">
                                {a.status === 'PRINTED' ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-[#17722F]" />
                                ) : a.status === 'FAILED' ? (
                                  <XCircle className="h-3.5 w-3.5 text-[#C41E15]" />
                                ) : (
                                  <Clock className="h-3.5 w-3.5 text-[#0071E3]" />
                                )}
                                Attempt #{a.attemptNumber} · {a.status} ({a.adapter})
                              </div>
                              {a.errorMessage && (
                                <div className="mt-1 text-[#C41E15]">{a.errorMessage}</div>
                              )}
                            </div>
                            <div className="text-[10.5px] text-[#86868B]">
                              {formatDateTimeInTz(a.createdAt, tz)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </PrinterCenterLayout>
  );
}
