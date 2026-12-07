import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Receipt,
  UtensilsCrossed,
  Printer,
  ArrowRight,
  Clock,
  CheckCircle2,
  XCircle,
  FileEdit,
  ChevronRight,
  Download,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { formatDateTimeInTz, formatMoney } from '../lib/currency';
import { downloadReceiptPdf } from '../lib/pdf-invoice';
import type { Bill, DashboardData, ReceiptDocument } from '../lib/types';
import { Modal } from '../components/Modal';
import { ReceiptTemplate } from '../components/ReceiptTemplate';

export function DashboardPage() {
  const { restaurant, effectiveRole, printReceipt } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const initialCached = api.peekDashboard();
  const [data, setData] = useState<DashboardData | null>(initialCached?.value ?? null);
  const [loading, setLoading] = useState(!initialCached);
  const [previewDoc, setPreviewDoc] = useState<ReceiptDocument | null>(null);

  const load = async (force = false) => {
    try {
      const res = await api.getDashboard(force);
      setData(res);
    } catch (err) {
      if (!data) {
        showToast(err instanceof Error ? err.message : 'Failed to load dashboard', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(Boolean(initialCached?.isStale));
  }, []);

  const openReceiptPreview = async (bill: Bill) => {
    if (bill.status === 'DRAFT') {
      navigate(`/billing?draft=${bill.id}`);
      return;
    }
    try {
      const res = await api.getBill(bill.id);
      setPreviewDoc({ restaurant: res.restaurant, bill: res.bill, items: res.items });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load receipt', 'error');
    }
  };

  const currency = data?.restaurant?.currency || restaurant?.currency || 'INR';
  const tz = data?.restaurant?.timezone || restaurant?.timezone || 'Asia/Kolkata';

  return (
    <div className="space-y-7">
      {/* Apple HIG Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
            Today&apos;s Counter Overview
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
            {data?.restaurant?.name || restaurant?.name || 'Dashboard'}
          </h1>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {effectiveRole === 'OWNER' && (
            <Link to="/menu" className="apple-btn-secondary">
              <UtensilsCrossed className="h-4 w-4 text-[#6E6E73]" />
              Manage Menu
            </Link>
          )}
          <Link to="/billing" className="apple-btn-primary">
            <Receipt className="h-4 w-4" />
            New Bill
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* 4 Balanced Metric Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="apple-card min-w-0 p-4 sm:p-5">
          <div className="text-xs font-semibold text-[#86868B]">Today&apos;s Bills</div>
          <div className="mt-2 text-2xl font-bold tracking-[-0.03em] tabular-nums text-[#1D1D1F] sm:mt-2.5 sm:text-[32px]">
            {loading ? '—' : data?.todayBillCount ?? 0}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73] sm:text-xs">Finalized bills today</div>
        </div>

        <div className="apple-card min-w-0 p-4 sm:p-5">
          <div className="text-xs font-semibold text-[#86868B]">Today&apos;s Sales</div>
          <div className="mt-2 truncate text-2xl font-bold tracking-[-0.03em] tabular-nums text-[#0071E3] sm:mt-2.5 sm:text-[32px]">
            {loading ? '—' : formatMoney(data?.todaySalesPaise ?? 0, currency)}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73] sm:text-xs">Excludes drafts &amp; void</div>
        </div>

        <div className="apple-card min-w-0 p-4 sm:p-5">
          <div className="text-xs font-semibold text-[#86868B]">Open Drafts</div>
          <div className="mt-2 text-2xl font-bold tracking-[-0.03em] tabular-nums text-[#B25E00] sm:mt-2.5 sm:text-[32px]">
            {loading ? '—' : data?.draftCount ?? 0}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73] sm:text-xs">
            <Link
              to="/history?status=DRAFT"
              className="inline-flex items-center gap-0.5 font-semibold text-[#0071E3] hover:underline"
            >
              Resume drafts
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="apple-card min-w-0 p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#86868B]">Printer</span>
            <Printer className="h-4 w-4 text-[#0071E3]" />
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 sm:mt-3 sm:gap-2">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[#34C759]" />
            <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#1D1D1F] sm:text-[15px]">
              {restaurant?.printerRoute === 'EDGE_HUB' ? 'Edge Hub' : 'Browser Ready'}
            </span>
          </div>
          <div className="mt-1.5 text-[11.5px] text-[#6E6E73] sm:text-xs">
            {restaurant?.receiptPaperWidth || '80mm'} ·{' '}
            {effectiveRole === 'OWNER' ? (
              <Link to="/printer" className="font-semibold text-[#0071E3] hover:underline">
                Configure
              </Link>
            ) : (
              <span>{restaurant?.printerName || 'Default'}</span>
            )}
          </div>
        </div>
      </div>

      {/* Recent Bills Inset Table */}
      <div className="apple-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4">
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
              Recent Bills
            </h2>
            <p className="text-xs text-[#6E6E73]">
              Select any finalized bill to preview its receipt or reprint.
            </p>
          </div>
          <Link
            to="/history"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071E3] hover:underline"
          >
            All History
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[#86868B]">Loading recent bills...</div>
        ) : !data?.recentBills.length ? (
          <div className="p-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5F5F7] text-[#86868B]">
              <Receipt className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-[#1D1D1F]">No bills created yet</p>
            <p className="mt-1 text-xs text-[#6E6E73]">
              Open the billing counter to select items and print your first receipt.
            </p>
            <Link to="/billing" className="apple-btn-primary mt-4">
              Start Billing
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-black/[0.05]">
            {data.recentBills.map((bill) => (
              <div
                key={bill.id}
                className="flex flex-col justify-between gap-3 px-6 py-3.5 transition-colors hover:bg-[#F5F5F7]/70 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      bill.status === 'FINALIZED'
                        ? 'bg-[#34C759]/12 text-[#1E8E3E]'
                        : bill.status === 'CANCELLED'
                          ? 'bg-[#FF3B30]/12 text-[#D70015]'
                          : 'bg-[#FF9500]/14 text-[#B25E00]'
                    }`}
                  >
                    {bill.status === 'FINALIZED' ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : bill.status === 'CANCELLED' ? (
                      <XCircle className="h-4 w-4" />
                    ) : (
                      <FileEdit className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-receipt text-[13.5px] font-semibold text-[#1D1D1F]">
                        {bill.billNumber || 'DRAFT BILL'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${
                          bill.status === 'FINALIZED'
                            ? 'bg-[#34C759]/15 text-[#17722F]'
                            : bill.status === 'CANCELLED'
                              ? 'bg-[#FF3B30]/12 text-[#C41E15]'
                              : 'bg-[#FF9500]/15 text-[#9A5300]'
                        }`}
                      >
                        {bill.status}
                      </span>
                      <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-semibold text-[#6E6E73]">
                        {bill.paymentMethod}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#6E6E73]">
                      <Clock className="h-3 w-3 text-[#86868B]" />
                      <span>{formatDateTimeInTz(bill.finalizedAt || bill.createdAt, tz)}</span>
                      {bill.customerName && <span>· {bill.customerName}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="font-mono-receipt text-[14.5px] font-semibold tabular-nums text-[#1D1D1F]">
                    {formatMoney(bill.totalPaise, bill.currency)}
                  </div>
                  <button
                    type="button"
                    onClick={() => openReceiptPreview(bill)}
                    className="apple-btn-secondary min-h-[34px] rounded-full px-3.5 text-xs"
                  >
                    {bill.status === 'DRAFT' ? 'Resume Draft' : 'View / Reprint'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Receipt Preview & Reprint Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={`Receipt · ${previewDoc?.bill.billNumber || 'Preview'}`}
      >
        {previewDoc && (
          <div className="space-y-5">
            <div className="overflow-x-auto rounded-2xl bg-[#E8E8ED] p-3.5 sm:p-5">
              <ReceiptTemplate
                restaurant={previewDoc.restaurant}
                bill={previewDoc.bill}
                items={previewDoc.items}
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="apple-btn-secondary"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => downloadReceiptPdf(previewDoc)}
                className="apple-btn-secondary"
              >
                <Download className="h-4 w-4" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => printReceipt(previewDoc, 'REPRINT')}
                className="apple-btn-primary"
              >
                <Printer className="h-4 w-4" />
                Reprint Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
