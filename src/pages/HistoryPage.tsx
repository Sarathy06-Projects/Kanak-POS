import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Printer, XCircle, Eye, Trash2, FileEdit, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { formatDateTimeInTz, formatMoney } from '../lib/currency';
import { downloadReceiptPdf } from '../lib/pdf-invoice';
import type {
  Bill,
  BillItem,
  PrintJob,
  Restaurant,
  WhatsappMessageRecord,
} from '../lib/types';
import { Modal } from '../components/Modal';
import { ReceiptTemplate } from '../components/ReceiptTemplate';
import { AppleSegmented } from '../components/AppleControls';
import { WhatsappReceiptSender } from '../components/WhatsappReceiptSender';

const PAGE_SIZE = 30;

export function HistoryPage() {
  const { restaurant, effectiveRole, printReceipt } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [bills, setBills] = useState<Bill[]>([]);
  const [page, setPage] = useState(1);
  const [totalBills, setTotalBills] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'FINALIZED' | 'DRAFT' | 'CANCELLED'>(
    (['ALL', 'FINALIZED', 'DRAFT', 'CANCELLED'].includes(searchParams.get('status') || '')
      ? searchParams.get('status')
      : 'ALL') as 'ALL' | 'FINALIZED' | 'DRAFT' | 'CANCELLED'
  );
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(min-width: 768px)').matches
      : true
  );
  const requestSeqRef = useRef(0);

  const [selectedDetail, setSelectedDetail] = useState<{
    bill: Bill;
    items: BillItem[];
    printJobs: PrintJob[];
    whatsappMessages?: WhatsappMessageRecord[];
    restaurant: Restaurant;
  } | null>(null);
  const initialWaCache = api.peekWhatsappStatus();
  const [waConnected, setWaConnected] = useState(Boolean(initialWaCache?.value.connected));
  const [waMaskedNumber, setWaMaskedNumber] = useState<string | null>(
    initialWaCache?.value.activeNumber?.maskedNumber || null
  );
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const tz = restaurant?.timezone || 'Asia/Kolkata';

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setDebouncedSearch(search.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadBills = useCallback(
    async (targetPage = page, searchTerm = debouncedSearch) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      try {
        const res = await api.listBills({
          search: searchTerm || undefined,
          status: statusFilter,
          from: fromDate || undefined,
          to: toDate || undefined,
          page: targetPage,
          limit: PAGE_SIZE,
        });
        if (seq !== requestSeqRef.current) return;
        setBills(res.bills);
        setTotalBills(res.total);
        setHasMore(res.hasMore);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        showToast(err instanceof Error ? err.message : 'Failed to load bill history', 'error');
      } finally {
        if (seq === requestSeqRef.current) setLoading(false);
      }
    },
    [page, debouncedSearch, statusFilter, fromDate, toDate, showToast]
  );

  useEffect(() => {
    loadBills(page, debouncedSearch);
  }, [page, debouncedSearch, statusFilter, fromDate, toDate, loadBills]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = search.trim();
    setPage(1);
    setDebouncedSearch(trimmed);
    loadBills(1, trimmed);
  };

  const openDetail = async (billId: string) => {
    try {
      const [res, waRes] = await Promise.all([
        api.getBill(billId),
        api.getWhatsappStatus().catch(() => null),
      ]);
      setSelectedDetail(res);
      if (waRes) {
        setWaConnected(waRes.connected);
        setWaMaskedNumber(waRes.activeNumber?.maskedNumber || null);
      }
      setShowCancelForm(false);
      setCancelReason('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load bill details', 'error');
    }
  };

  const handleCancelBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setCancelling(true);
    try {
      await api.cancelBill(selectedDetail.bill.id, cancelReason);
      showToast(`Bill ${selectedDetail.bill.billNumber} cancelled`, 'success');
      const refreshed = await api.getBill(selectedDetail.bill.id);
      setSelectedDetail(refreshed);
      setShowCancelForm(false);
      await loadBills();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cancellation failed', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const handleDeleteDraft = async (billId: string) => {
    if (!window.confirm('Delete this draft bill?')) return;
    try {
      await api.deleteDraftBill(billId);
      showToast('Draft deleted', 'success');
      setSelectedDetail(null);
      await loadBills();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete draft', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
          Audit &amp; Reprints
        </p>
        <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
          Bill History
        </h1>
        <p className="mt-1 text-[13.5px] text-[#6E6E73]">
          Search bills, preview 58mm/80mm thermal receipts, reprint without creating duplicates, or
          cancel finalized bills.
        </p>
      </div>

      {/* Filters Toolbar */}
      <form
        onSubmit={handleSearchSubmit}
        className="apple-card flex flex-col gap-3 p-4 lg:flex-row lg:items-center"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#86868B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bill number (e.g. INV-0001) or customer..."
            className="h-10 w-full rounded-full border border-black/[0.08] bg-[#F5F5F7] pr-4 pl-10 text-[13.5px] text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:ring-4 focus:ring-[#0071E3]/15 focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <AppleSegmented
            size="sm"
            value={statusFilter}
            onChange={(val) => {
              setPage(1);
              setStatusFilter(val);
            }}
            fullWidth
            options={[
              { value: 'ALL', label: 'All' },
              { value: 'FINALIZED', label: 'Finalized' },
              { value: 'DRAFT', label: 'Draft' },
              { value: 'CANCELLED', label: 'Cancelled' },
            ]}
          />

          <div className="grid grid-cols-2 items-center gap-2 sm:flex">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setPage(1);
                setFromDate(e.target.value);
              }}
              aria-label="From date"
              className="h-9 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-2.5 text-xs font-medium text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none sm:w-auto"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setPage(1);
                setToDate(e.target.value);
              }}
              aria-label="To date"
              className="h-9 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-2.5 text-xs font-medium text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none sm:w-auto"
            />
          </div>
          <button type="submit" className="apple-btn-primary min-h-9 rounded-full px-4 text-xs">
            Search
          </button>
        </div>
      </form>

      {/* Bills List (Mobile Cards) + Table (Tablet/Desktop) */}
      <div className="apple-card overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-[#86868B]">Loading bills...</div>
        ) : !bills.length ? (
          <div className="p-12 text-center text-sm text-[#6E6E73]">
            No bills match the current filters.
          </div>
        ) : (
          <>
            {!isDesktop ? (
            <div className="divide-y divide-black/[0.05]">
              {bills.map((bill) => (
                <div key={bill.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-receipt text-[14px] font-semibold text-[#1D1D1F]">
                          {bill.billNumber || 'DRAFT'}
                        </span>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${
                            bill.status === 'FINALIZED'
                              ? 'bg-[#34C759]/15 text-[#17722F]'
                              : bill.status === 'CANCELLED'
                                ? 'bg-[#FF3B30]/12 text-[#C41E15]'
                                : 'bg-[#FF9500]/15 text-[#9A5300]'
                          }`}
                        >
                          {bill.status}
                        </span>
                        {bill.latestWhatsappStatus && (
                          <span className="inline-flex rounded-full bg-[#0071E3]/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#0071E3] uppercase">
                            WA: {bill.latestWhatsappStatus}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-[#6E6E73]">
                        {formatDateTimeInTz(bill.finalizedAt || bill.createdAt, tz)}
                        {bill.customerName ? ` · ${bill.customerName}` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono-receipt text-[15px] font-bold tabular-nums text-[#1D1D1F]">
                      {formatMoney(bill.totalPaise, bill.currency)}
                    </div>
                  </div>

                  {bill.status === 'CANCELLED' && bill.cancellationReason && (
                    <div className="text-[11px] text-[#C41E15]">
                      Reason: {bill.cancellationReason}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-0.5">
                    <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[11px] font-semibold text-[#6E6E73]">
                      {bill.paymentMethod}
                    </span>
                    <div className="flex items-center gap-2">
                      {bill.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => navigate(`/billing?draft=${bill.id}`)}
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-[#FF9500]/15 px-3 text-xs font-semibold text-[#9A5300]"
                        >
                          <FileEdit className="h-3.5 w-3.5" />
                          Resume
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDetail(bill.id)}
                        className="apple-btn-secondary min-h-8 rounded-full px-3.5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-black/[0.06] bg-[#F5F5F7]/70 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                  <tr>
                    <th className="px-5 py-3">Bill No.</th>
                    <th className="px-5 py-3">Date / Time</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Payment</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {bills.map((bill) => (
                    <tr key={bill.id} className="transition-colors hover:bg-[#F5F5F7]/70">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <div className="font-mono-receipt text-[13.5px] font-semibold text-[#1D1D1F]">
                          {bill.billNumber || 'DRAFT'}
                        </div>
                        {bill.customerName && (
                          <div className="text-xs text-[#6E6E73]">{bill.customerName}</div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs whitespace-nowrap text-[#6E6E73]">
                        {formatDateTimeInTz(bill.finalizedAt || bill.createdAt, tz)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase ${
                            bill.status === 'FINALIZED'
                              ? 'bg-[#34C759]/15 text-[#17722F]'
                              : bill.status === 'CANCELLED'
                                ? 'bg-[#FF3B30]/12 text-[#C41E15]'
                                : 'bg-[#FF9500]/15 text-[#9A5300]'
                          }`}
                        >
                          {bill.status}
                        </span>
                        {bill.latestWhatsappStatus && (
                          <span className="ml-1.5 inline-flex rounded-full bg-[#0071E3]/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#0071E3] uppercase">
                            WA: {bill.latestWhatsappStatus}
                          </span>
                        )}
                        {bill.status === 'CANCELLED' && bill.cancellationReason && (
                          <div className="mt-1 max-w-xs truncate text-[11px] text-[#C41E15]">
                            Reason: {bill.cancellationReason}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-semibold text-[#3A3A3C]">
                        {bill.paymentMethod}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono-receipt text-[14px] font-semibold tabular-nums text-[#1D1D1F]">
                        {formatMoney(bill.totalPaise, bill.currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {bill.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => navigate(`/billing?draft=${bill.id}`)}
                              className="inline-flex h-8 items-center gap-1 rounded-full bg-[#FF9500]/15 px-3 text-xs font-semibold text-[#9A5300] hover:bg-[#FF9500]/25"
                            >
                              <FileEdit className="h-3.5 w-3.5" />
                              Resume
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDetail(bill.id)}
                            className="apple-btn-secondary min-h-8 rounded-full px-3 text-xs"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}

            {totalBills > 0 && (
              <div className="flex flex-col items-center justify-between gap-2 border-t border-black/[0.06] px-5 py-3 text-xs text-[#6E6E73] sm:flex-row">
                <div>
                  Showing{' '}
                  <span className="font-semibold text-[#1D1D1F]">
                    {(page - 1) * PAGE_SIZE + 1}–{(page - 1) * PAGE_SIZE + bills.length}
                  </span>{' '}
                  of <span className="font-semibold text-[#1D1D1F]">{totalBills}</span> bills
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="apple-btn-secondary min-h-8 rounded-full px-3 text-xs disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </button>
                  <span className="px-1 font-medium text-[#1D1D1F]">Page {page}</span>
                  <button
                    type="button"
                    disabled={!hasMore || loading}
                    onClick={() => setPage((p) => p + 1)}
                    className="apple-btn-secondary min-h-8 rounded-full px-3 text-xs disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bill Detail & Receipt Modal */}
      <Modal
        open={Boolean(selectedDetail)}
        onClose={() => setSelectedDetail(null)}
        title={`Bill Details · ${selectedDetail?.bill.billNumber || 'Draft'}`}
        maxWidthClass="max-w-3xl"
      >
        {selectedDetail && (
          <div className="grid gap-6 md:grid-cols-2">
            {/* Metadata & Actions */}
            <div className="space-y-4">
              <div className="apple-inset-group divide-y divide-black/[0.05] text-xs">
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#6E6E73]">Status</span>
                  <span className="font-semibold text-[#1D1D1F]">{selectedDetail.bill.status}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#6E6E73]">Created By</span>
                  <span className="font-medium text-[#1D1D1F]">
                    {selectedDetail.bill.createdByName}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#6E6E73]">Timestamp</span>
                  <span className="font-medium text-[#1D1D1F]">
                    {formatDateTimeInTz(
                      selectedDetail.bill.finalizedAt || selectedDetail.bill.createdAt,
                      tz
                    )}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#6E6E73]">Payment Method</span>
                  <span className="font-semibold text-[#1D1D1F]">
                    {selectedDetail.bill.paymentMethod}
                  </span>
                </div>
              </div>

              {selectedDetail.bill.status === 'CANCELLED' && (
                <div className="rounded-2xl border border-[#FF3B30]/20 bg-[#FF3B30]/[0.07] p-4 text-xs text-[#9E1711]">
                  <div className="font-bold">Cancelled Bill Record</div>
                  <div className="mt-1">Reason: {selectedDetail.bill.cancellationReason}</div>
                  <div className="mt-0.5 text-[11px] opacity-85">
                    By {selectedDetail.bill.cancelledByName} at{' '}
                    {formatDateTimeInTz(selectedDetail.bill.cancelledAt, tz)}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2.5">
                {selectedDetail.bill.status !== 'DRAFT' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        printReceipt(
                          {
                            restaurant: restaurant
                              ? { ...selectedDetail.restaurant, ...restaurant }
                              : selectedDetail.restaurant,
                            bill: selectedDetail.bill,
                            items: selectedDetail.items,
                          },
                          'REPRINT'
                        )
                      }
                      className="apple-btn-primary text-xs"
                    >
                      <Printer className="h-4 w-4" />
                      Reprint Receipt
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadReceiptPdf({
                          restaurant: selectedDetail.restaurant,
                          bill: selectedDetail.bill,
                          items: selectedDetail.items,
                        })
                      }
                      className="apple-btn-secondary text-xs"
                    >
                      <Download className="h-4 w-4" />
                      Download PDF
                    </button>
                  </>
                )}

                {selectedDetail.bill.status === 'DRAFT' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedDetail.bill.id;
                        setSelectedDetail(null);
                        navigate(`/billing?draft=${id}`);
                      }}
                      className="apple-btn-primary text-xs"
                    >
                      <FileEdit className="h-4 w-4" />
                      Resume Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDraft(selectedDetail.bill.id)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[11px] bg-[#FF3B30]/10 px-3.5 text-xs font-semibold text-[#C41E15] hover:bg-[#FF3B30]/18"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete Draft
                    </button>
                  </>
                )}

                {selectedDetail.bill.status === 'FINALIZED' &&
                  effectiveRole === 'OWNER' &&
                  !showCancelForm && (
                    <button
                      type="button"
                      onClick={() => setShowCancelForm(true)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[11px] bg-[#FF3B30]/10 px-4 text-xs font-semibold text-[#C41E15] hover:bg-[#FF3B30]/18"
                    >
                      <XCircle className="h-4 w-4" />
                      Cancel Bill
                    </button>
                  )}
              </div>

              {showCancelForm && (
                <form
                  onSubmit={handleCancelBill}
                  className="space-y-3 rounded-2xl border border-[#FF3B30]/20 bg-[#FF3B30]/[0.05] p-4"
                >
                  <label className="block text-xs font-semibold text-[#9E1711]">
                    Cancellation Reason (Retained in audit history)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="e.g. Customer changed order / duplicate entry"
                    className="apple-input min-h-9 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCancelForm(false)}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#6E6E73]"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={cancelling}
                      className="rounded-lg bg-[#FF3B30] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E0352B] disabled:opacity-50"
                    >
                      {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
                    </button>
                  </div>
                </form>
              )}

              {selectedDetail.bill.status === 'FINALIZED' && (
                <WhatsappReceiptSender
                  billId={selectedDetail.bill.id}
                  receiptDoc={{
                    restaurant: selectedDetail.restaurant,
                    bill: selectedDetail.bill,
                    items: selectedDetail.items,
                  }}
                  connected={waConnected}
                  senderMaskedNumber={waMaskedNumber}
                  initialMessages={selectedDetail.whatsappMessages || []}
                  onSent={() => loadBills()}
                />
              )}

              {selectedDetail.printJobs.length > 0 && (
                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                    Print History ({selectedDetail.printJobs.length})
                  </div>
                  <div className="apple-inset-group divide-y divide-black/[0.05]">
                    {selectedDetail.printJobs.map((job) => (
                      <div
                        key={job.id}
                        className="flex items-center justify-between px-3.5 py-2 text-[11.5px]"
                      >
                        <span className="text-[#3A3A3C]">
                          <strong>{job.jobType}</strong> · {job.paperWidth} ({job.printerRoute})
                        </span>
                        <span className="font-semibold text-[#1D1D1F]">{job.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Thermal Receipt Preview */}
            <div className="overflow-x-auto rounded-2xl bg-[#E8E8ED] p-3.5 sm:p-5">
              <ReceiptTemplate
                restaurant={selectedDetail.restaurant}
                bill={selectedDetail.bill}
                items={selectedDetail.items}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
