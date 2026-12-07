import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, TrendingUp, Wallet, Receipt, Percent } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { bpsToPercentString, formatMoney } from '../lib/currency';
import type { ReportsSummaryResponse } from '../lib/types';

function getTodayInTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function ReportsPage() {
  const { restaurant } = useAuth();
  const { showToast } = useToast();
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  const [fromDate, setFromDate] = useState(() => getTodayInTz(tz));
  const [toDate, setToDate] = useState(() => getTodayInTz(tz));
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<ReportsSummaryResponse | null>(null);

  const loadReport = useCallback(
    async (from = fromDate, to = toDate) => {
      setLoading(true);
      try {
        const res = await api.getReportsSummary({ from, to });
        setReport(res);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load reports', 'error');
      } finally {
        setLoading(false);
      }
    },
    [fromDate, toDate, showToast]
  );

  useEffect(() => {
    loadReport(fromDate, toDate);
  }, [fromDate, toDate]);

  const applyPreset = (preset: 'TODAY' | 'YESTERDAY' | 'LAST_7' | 'THIS_MONTH') => {
    const today = getTodayInTz(tz);
    if (preset === 'TODAY') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'YESTERDAY') {
      const y = shiftDate(today, -1);
      setFromDate(y);
      setToDate(y);
    } else if (preset === 'LAST_7') {
      setFromDate(shiftDate(today, -6));
      setToDate(today);
    } else {
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const rows: string[] = [
      `KANAK POS Business Report (${report.from} to ${report.to})`,
      '',
      'Summary,Amount (INR)',
      `Finalized Bills,${report.summary.finalizedCount}`,
      `Gross Sales,${(report.summary.grossSalesPaise / 100).toFixed(2)}`,
      `Item Discounts,${(report.summary.itemDiscountPaise / 100).toFixed(2)}`,
      `Bill Discounts,${(report.summary.billDiscountPaise / 100).toFixed(2)}`,
      `Service Charge,${(report.summary.serviceChargePaise / 100).toFixed(2)}`,
      `Taxable Value,${(report.summary.taxablePaise / 100).toFixed(2)}`,
      `CGST,${(report.summary.cgstPaise / 100).toFixed(2)}`,
      `SGST,${(report.summary.sgstPaise / 100).toFixed(2)}`,
      `IGST,${(report.summary.igstPaise / 100).toFixed(2)}`,
      `Total Tax,${(report.summary.totalTaxPaise / 100).toFixed(2)}`,
      `Net Sales,${(report.summary.netSalesPaise / 100).toFixed(2)}`,
      '',
      'Payment Method,Transactions,Amount (INR)',
      ...report.paymentBreakdown.map(
        (p) => `${p.method},${p.count},${(p.amountPaise / 100).toFixed(2)}`
      ),
      '',
      'Item Name,Qty Sold,Gross (INR),Discount (INR),Taxable (INR),Tax (INR)',
      ...report.itemSales.map(
        (it) =>
          `"${it.itemName.replace(/"/g, '""')}",${it.quantitySold},${(it.grossPaise / 100).toFixed(2)},${(it.discountPaise / 100).toFixed(2)},${(it.taxablePaise / 100).toFixed(2)},${(it.taxPaise / 100).toFixed(2)}`
      ),
    ];

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Kanak-Report-${report.from}-to-${report.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currency = report?.currency || restaurant?.currency || 'INR';
  const summary = report?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
            Actual Transaction Analytics
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
            Business Reports
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadReport(fromDate, toDate)}
            disabled={loading}
            className="apple-btn-secondary"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!report || loading}
            className="apple-btn-primary"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Date Range Filters */}
      <div className="apple-card flex flex-wrap items-end justify-between gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'TODAY', label: 'Today' },
            { id: 'YESTERDAY', label: 'Yesterday' },
            { id: 'LAST_7', label: 'Last 7 Days' },
            { id: 'THIS_MONTH', label: 'This Month' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id as 'TODAY' | 'YESTERDAY' | 'LAST_7' | 'THIS_MONTH')}
              className="rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3 py-1.5 text-xs font-semibold text-[#1D1D1F] hover:border-[#0071E3] hover:bg-[#0071E3]/[0.06]"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#6E6E73]">From</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="apple-input h-9 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#6E6E73]">To</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="apple-input h-9 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="apple-card p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#86868B]">
            <span>Net Sales</span>
            <TrendingUp className="h-4 w-4 text-[#0071E3]" />
          </div>
          <div className="mt-2 font-mono-receipt text-xl font-bold tabular-nums text-[#1D1D1F] sm:text-2xl">
            {loading || !summary ? '—' : formatMoney(summary.netSalesPaise, currency)}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73]">
            Avg bill:{' '}
            {loading || !summary ? '—' : formatMoney(summary.averageBillPaise, currency)}
          </div>
        </div>

        <div className="apple-card p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#86868B]">
            <span>Transactions</span>
            <Receipt className="h-4 w-4 text-[#17722F]" />
          </div>
          <div className="mt-2 text-xl font-bold tabular-nums text-[#1D1D1F] sm:text-2xl">
            {loading || !summary ? '—' : summary.finalizedCount}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73]">
            Cancelled: {loading || !summary ? '—' : summary.cancelledCount} (
            {loading || !summary ? '—' : formatMoney(summary.cancelledPaise, currency)})
          </div>
        </div>

        <div className="apple-card p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#86868B]">
            <span>Total GST Collected</span>
            <Wallet className="h-4 w-4 text-[#0071E3]" />
          </div>
          <div className="mt-2 font-mono-receipt text-xl font-bold tabular-nums text-[#1D1D1F] sm:text-2xl">
            {loading || !summary ? '—' : formatMoney(summary.totalTaxPaise, currency)}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73]">
            Taxable: {loading || !summary ? '—' : formatMoney(summary.taxablePaise, currency)}
          </div>
        </div>

        <div className="apple-card p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#86868B]">
            <span>Total Discounts</span>
            <Percent className="h-4 w-4 text-[#B25E00]" />
          </div>
          <div className="mt-2 font-mono-receipt text-xl font-bold tabular-nums text-[#1D1D1F] sm:text-2xl">
            {loading || !summary ? '—' : formatMoney(summary.totalDiscountPaise, currency)}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73]">
            Service Chg:{' '}
            {loading || !summary ? '—' : formatMoney(summary.serviceChargePaise, currency)}
          </div>
        </div>
      </div>

      {/* Payment Breakdown & Daily Cash Closing + GST Summary */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="apple-card overflow-hidden">
          <div className="border-b border-black/[0.06] px-5 py-4">
            <h2 className="text-[15px] font-semibold text-[#1D1D1F]">
              Daily Cash Closing & Payment Breakdown
            </h2>
            <p className="text-xs text-[#6E6E73]">
              Includes split-payment allocations across Cash, UPI, and Card
            </p>
          </div>
          <div className="divide-y divide-black/[0.06] px-5 py-2">
            {(report?.paymentBreakdown || []).map((p) => (
              <div key={p.method} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <span className="font-semibold text-[#1D1D1F]">{p.method}</span>
                  <span className="ml-2 text-xs text-[#6E6E73]">({p.count} entries)</span>
                </div>
                <span className="font-mono-receipt font-bold tabular-nums text-[#1D1D1F]">
                  {formatMoney(p.amountPaise, currency)}
                </span>
              </div>
            ))}
            {summary && (
              <div className="flex items-center justify-between py-3 text-sm font-bold text-[#0071E3]">
                <span>Total Net Collection</span>
                <span className="font-mono-receipt tabular-nums">
                  {formatMoney(summary.netSalesPaise, currency)}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="apple-card overflow-hidden">
          <div className="border-b border-black/[0.06] px-5 py-4">
            <h2 className="text-[15px] font-semibold text-[#1D1D1F]">GST Collection Summary</h2>
            <p className="text-xs text-[#6E6E73]">
              Slab-wise CGST, SGST, and IGST breakdown for filing
            </p>
          </div>
          {!report || report.gstSlabs.length === 0 ? (
            <div className="p-6 text-xs text-[#86868B]">
              No taxable transactions recorded in this date range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-black/[0.06] bg-[#F5F5F7]/70 text-[11px] font-semibold uppercase text-[#6E6E73]">
                  <tr>
                    <th className="px-4 py-2.5">Slab</th>
                    <th className="px-4 py-2.5 text-right">Taxable</th>
                    <th className="px-4 py-2.5 text-right">CGST</th>
                    <th className="px-4 py-2.5 text-right">SGST</th>
                    <th className="px-4 py-2.5 text-right">IGST</th>
                    <th className="px-4 py-2.5 text-right">Total Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] font-mono-receipt tabular-nums">
                  {report.gstSlabs.map((slab, i) => (
                    <tr key={`${slab.taxRateBps}-${slab.taxMode}-${i}`}>
                      <td className="px-4 py-2.5 font-sans font-semibold text-[#1D1D1F]">
                        {bpsToPercentString(slab.taxRateBps)}% ({slab.taxMode})
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {formatMoney(slab.taxablePaise, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {formatMoney(slab.cgstPaise, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {formatMoney(slab.sgstPaise, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {formatMoney(slab.igstPaise, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold">
                        {formatMoney(slab.taxPaise, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Item-wise Sales Report */}
      <div className="apple-card overflow-hidden">
        <div className="border-b border-black/[0.06] px-5 py-4">
          <h2 className="text-[15px] font-semibold text-[#1D1D1F]">Item-wise Sales Report</h2>
          <p className="text-xs text-[#6E6E73]">
            Top selling items ordered by quantity sold
          </p>
        </div>
        {!report || report.itemSales.length === 0 ? (
          <div className="p-6 text-xs text-[#86868B]">
            No finalized item sales in this date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-black/[0.06] bg-[#F5F5F7]/70 text-[11px] font-semibold uppercase text-[#6E6E73]">
                <tr>
                  <th className="px-5 py-3">Item</th>
                  <th className="px-4 py-3 text-right">Qty Sold</th>
                  <th className="px-4 py-3 text-right">Gross</th>
                  <th className="px-4 py-3 text-right">Discounts</th>
                  <th className="px-4 py-3 text-right">Taxable</th>
                  <th className="px-5 py-3 text-right">Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] tabular-nums">
                {report.itemSales.map((it) => (
                  <tr key={it.itemName} className="hover:bg-[#F5F5F7]/50">
                    <td className="px-5 py-3 font-medium text-[#1D1D1F]">{it.itemName}</td>
                    <td className="px-4 py-3 text-right font-semibold">{it.quantitySold}</td>
                    <td className="px-4 py-3 text-right font-mono-receipt">
                      {formatMoney(it.grossPaise, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-receipt text-[#17722F]">
                      {it.discountPaise > 0 ? `-${formatMoney(it.discountPaise, currency)}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-receipt">
                      {formatMoney(it.taxablePaise, currency)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-receipt">
                      {formatMoney(it.taxPaise, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
