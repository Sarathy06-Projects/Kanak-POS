import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, Printer, Receipt, ShieldCheck } from 'lucide-react';
import { fetchPublicDigitalReceipt } from '../lib/api';
import { formatDateTimeInTz, formatMoney } from '../lib/currency';
import { downloadPublicReceiptPdf } from '../lib/pdf-invoice';
import { KanakLogo } from '../components/KanakLogo';
import type { PublicDigitalReceipt } from '../lib/types';

export function PublicReceiptPage() {
  const { token } = useParams<{ token: string }>();
  const [receipt, setReceipt] = useState<PublicDigitalReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setError('Invalid digital receipt link.');
      setLoading(false);
      return;
    }
    let active = true;
    fetchPublicDigitalReceipt(token)
      .then((data) => {
        if (active) setReceipt(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Receipt unavailable');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F5F7] px-4">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-black/15 border-t-[#0071E3]" />
        <p className="text-xs font-medium text-[#6E6E73]">Loading digital receipt...</p>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] px-4">
        <div className="apple-card w-full max-w-md p-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF3B30]/10 text-[#C41E15]">
            <Receipt className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-[#1D1D1F]">Receipt Link Unavailable</h1>
          <p className="mt-2 text-sm text-[#6E6E73]">
            {error || 'This digital receipt link may have expired or been revoked.'}
          </p>
        </div>
      </div>
    );
  }

  const tz = receipt.timezone || 'Asia/Kolkata';

  return (
    <div className="min-h-screen bg-[#F5F5F7] px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="flex items-center justify-between no-print">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.07] bg-white px-3 py-1 text-[11px] font-semibold text-[#17722F]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified Digital Receipt
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadPublicReceiptPdf(receipt)}
              className="apple-btn-primary min-h-9 rounded-full px-3.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="apple-btn-secondary min-h-9 rounded-full px-3.5 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>

        <article className="apple-card overflow-hidden p-6 font-mono-receipt text-xs text-[#1D1D1F]">
          <div className="border-b border-dashed border-black/15 pb-4 text-center">
            <h1 className="text-base font-bold tracking-tight">{receipt.restaurantName}</h1>
            {receipt.restaurantAddress && (
              <p className="mt-1 whitespace-pre-wrap text-[11px] text-[#6E6E73]">
                {receipt.restaurantAddress}
              </p>
            )}
            {receipt.restaurantPhone && (
              <p className="mt-0.5 text-[11px] text-[#6E6E73]">Tel: {receipt.restaurantPhone}</p>
            )}
            {receipt.restaurantGstin && (
              <p className="mt-0.5 text-[11px] font-medium text-[#3A3A3C]">
                GSTIN: {receipt.restaurantGstin}
              </p>
            )}
            {receipt.restaurantFssai && (
              <p className="mt-0.5 text-[11px] font-medium text-[#3A3A3C]">
                FSSAI: {receipt.restaurantFssai}
              </p>
            )}
          </div>

          <div className="space-y-1 border-b border-dashed border-black/15 py-3 text-[11.5px]">
            <div className="flex justify-between">
              <span className="text-[#6E6E73]">Bill No:</span>
              <span className="font-bold">{receipt.billNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6E6E73]">Date:</span>
              <span>{formatDateTimeInTz(receipt.finalizedAt || receipt.createdAt, tz)}</span>
            </div>
            {receipt.customerName && (
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Customer:</span>
                <span>{receipt.customerName}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#6E6E73]">Status:</span>
              <span
                className={
                  receipt.status === 'CANCELLED' ? 'font-bold text-[#C41E15]' : 'font-semibold text-[#17722F]'
                }
              >
                {receipt.status}
              </span>
            </div>
          </div>

          <div className="border-b border-dashed border-black/15 py-3">
            <div className="mb-2 flex justify-between text-[10.5px] font-bold uppercase text-[#86868B]">
              <span>Item</span>
              <span>Amt</span>
            </div>
            <div className="space-y-2">
              {receipt.items.map((item, idx) => (
                <div key={`${item.itemName}-${idx}`} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium break-words">{item.itemName}</div>
                    <div className="text-[11px] text-[#6E6E73]">
                      {item.quantity} × {formatMoney(item.unitPricePaise, receipt.currency)}
                    </div>
                  </div>
                  <span className="shrink-0 font-semibold">
                    {formatMoney(item.lineTotalPaise, receipt.currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-black/15 py-3 text-[11.5px]">
            <div className="flex justify-between">
              <span className="text-[#6E6E73]">Subtotal</span>
              <span>{formatMoney(receipt.subtotalPaise, receipt.currency)}</span>
            </div>
            {(receipt.itemDiscountPaise ?? 0) > 0 && (
              <div className="flex justify-between text-[#17722F]">
                <span>Item Discounts</span>
                <span>-{formatMoney(receipt.itemDiscountPaise ?? 0, receipt.currency)}</span>
              </div>
            )}
            {receipt.discountPaise > 0 && (
              <div className="flex justify-between text-[#17722F]">
                <span>Bill Discount</span>
                <span>-{formatMoney(receipt.discountPaise, receipt.currency)}</span>
              </div>
            )}
            {(receipt.serviceChargePaise ?? 0) > 0 && (
              <div className="flex justify-between text-[#6E6E73]">
                <span>Service Charge</span>
                <span>{formatMoney(receipt.serviceChargePaise ?? 0, receipt.currency)}</span>
              </div>
            )}
            {receipt.taxPaise > 0 && (
              <>
                <div className="flex justify-between text-[#6E6E73]">
                  <span>Taxable Value</span>
                  <span>{formatMoney(receipt.taxablePaise, receipt.currency)}</span>
                </div>
                {(receipt.igstPaise ?? 0) > 0 ? (
                  <div className="flex justify-between text-[#6E6E73]">
                    <span>IGST</span>
                    <span>{formatMoney(receipt.igstPaise ?? 0, receipt.currency)}</span>
                  </div>
                ) : receipt.splitGst ? (
                  <>
                    <div className="flex justify-between text-[#6E6E73]">
                      <span>CGST</span>
                      <span>{formatMoney(receipt.cgstPaise, receipt.currency)}</span>
                    </div>
                    <div className="flex justify-between text-[#6E6E73]">
                      <span>SGST</span>
                      <span>{formatMoney(receipt.sgstPaise, receipt.currency)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-[#6E6E73]">
                    <span>{receipt.taxLabel}</span>
                    <span>{formatMoney(receipt.taxPaise, receipt.currency)}</span>
                  </div>
                )}
              </>
            )}
            {receipt.roundOffPaise !== 0 && (
              <div className="flex justify-between text-[#6E6E73]">
                <span>Round Off</span>
                <span>{formatMoney(receipt.roundOffPaise, receipt.currency)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-black/15 pt-2 text-sm font-bold">
              <span>GRAND TOTAL</span>
              <span>{formatMoney(receipt.totalPaise, receipt.currency)}</span>
            </div>
            <div className="flex justify-between pt-1 text-[11px] text-[#6E6E73]">
              <span>Payment Mode</span>
              <span className="font-semibold text-[#1D1D1F]">{receipt.paymentMethod}</span>
            </div>
            {receipt.paymentMethod === 'SPLIT' &&
              receipt.paymentSplits &&
              receipt.paymentSplits.length > 0 && (
                <div className="space-y-0.5 text-[10.5px] text-[#6E6E73]">
                  {receipt.paymentSplits.map((s, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>• {s.method}</span>
                      <span>{formatMoney(s.amountPaise, receipt.currency)}</span>
                    </div>
                  ))}
                </div>
              )}
          </div>

          <p className="pt-4 text-center text-[11px] text-[#6E6E73]">
            {receipt.receiptFooter || 'Thank you for dining with us!'}
          </p>
        </article>

        <div className="flex items-center justify-center gap-2 pt-1 text-[11px] text-[#86868B] no-print">
          <span>Billed with</span>
          <KanakLogo className="h-3.5 w-auto" />
        </div>
      </div>
    </div>
  );
}
