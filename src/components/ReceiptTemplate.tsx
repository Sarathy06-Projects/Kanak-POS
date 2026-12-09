import type { CSSProperties } from 'react';
import { bpsToPercentString, formatDateTimeInTz, formatMoney } from '../lib/currency';
import type { Bill, BillItem, ReceiptAlignment, ReceiptPaperWidth, Restaurant } from '../lib/types';

interface ReceiptTemplateProps {
  restaurant: Restaurant;
  bill: Bill;
  items: BillItem[];
  paperWidthOverride?: ReceiptPaperWidth;
  customWidthMmOverride?: number;
  alignmentOverride?: ReceiptAlignment;
  marginMmOverride?: number;
  headerTextOverride?: string;
  footerOverride?: string;
  isTestPrint?: boolean;
}

export function ReceiptTemplate({
  restaurant,
  bill,
  items,
  paperWidthOverride,
  customWidthMmOverride,
  alignmentOverride,
  marginMmOverride,
  headerTextOverride,
  footerOverride,
  isTestPrint = false,
}: ReceiptTemplateProps) {
  const width = paperWidthOverride || restaurant.receiptPaperWidth || '80mm';
  const customWidthMm = Math.max(
    40,
    Math.min(120, Math.round(customWidthMmOverride ?? restaurant.receiptCustomWidthMm ?? 80))
  );
  const alignment = alignmentOverride || restaurant.receiptAlignment || 'CENTER';
  const marginMm = marginMmOverride ?? restaurant.receiptMarginMm ?? 2;
  const headerText = headerTextOverride ?? restaurant.receiptHeaderText ?? '';
  const footerText = footerOverride ?? restaurant.receiptFooter;

  const showGstDetails = restaurant.showReceiptGstDetails !== false;
  const showCustomerInfo = restaurant.showReceiptCustomerInfo !== false;
  const showCashierInfo = restaurant.showReceiptCashierInfo !== false;

  const is58 = width === '58mm';
  const isCustom = width === 'CUSTOM';
  const widthClass = is58 ? 'receipt-paper-58' : isCustom ? 'receipt-paper-custom' : 'receipt-paper-80';
  const currency = bill.currency || restaurant.currency || 'INR';
  const timestamp = bill.finalizedAt || bill.createdAt;
  const formattedTime = formatDateTimeInTz(timestamp, restaurant.timezone || 'Asia/Kolkata');

  const containerStyle = {
    padding: `${marginMm + 6}px`,
    ...(isCustom ? { '--receipt-custom-width-mm': String(customWidthMm) } : {}),
  } as CSSProperties;

  return (
    <div
      className={`font-mono-receipt mx-auto box-border max-w-full overflow-hidden border border-black/[0.08] bg-white text-black shadow-sm [overflow-wrap:anywhere] break-words ${widthClass}`}
      style={containerStyle}
    >
      {/* Header uses latest restaurant profile details (PRD 5.1) */}
      <div className={`receipt-header-block ${alignment === 'CENTER' ? 'text-center' : 'text-left'}`}>
        {restaurant.logoUrl && restaurant.showReceiptLogo !== false && (
          <img
            src={restaurant.logoUrl}
            alt={restaurant.name}
            className={`mb-1.5 max-h-12 max-w-full object-contain ${
              alignment === 'CENTER' ? 'mx-auto' : ''
            }`}
          />
        )}
        <div
          className={`font-bold uppercase tracking-wide whitespace-pre-wrap [overflow-wrap:anywhere] ${
            is58 ? 'text-sm' : 'text-base'
          }`}
        >
          {restaurant.name}
        </div>
        {headerText && (
          <div className="mt-0.5 whitespace-pre-wrap text-[11px] font-medium text-neutral-800 [overflow-wrap:anywhere]">
            {headerText}
          </div>
        )}
        {restaurant.address && restaurant.showReceiptAddress !== false && (
          <div className="mt-0.5 whitespace-pre-wrap text-[11px] leading-tight text-neutral-800 [overflow-wrap:anywhere]">
            {restaurant.address}
          </div>
        )}
        {restaurant.phone && restaurant.showPhoneOnReceipt !== false && restaurant.showReceiptAddress !== false && (
          <div className="mt-0.5 text-[11px] [overflow-wrap:anywhere]">Tel: {restaurant.phone}</div>
        )}
        {restaurant.gstin && restaurant.showGstinOnReceipt !== false && showGstDetails && (
          <div className="mt-0.5 text-[11px] font-semibold [overflow-wrap:anywhere]">
            GSTIN: {restaurant.gstin}
          </div>
        )}
        {restaurant.fssaiNumber && restaurant.showFssaiOnReceipt !== false && (
          <div className="mt-0.5 text-[11px] font-medium [overflow-wrap:anywhere]">
            FSSAI: {restaurant.fssaiNumber}
          </div>
        )}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      {isTestPrint && (
        <div className="mb-2 border border-black px-1 py-0.5 text-center text-[11px] font-bold uppercase">
          *** TEST PRINT ({isCustom ? `${customWidthMm}mm Custom` : width}) ***
        </div>
      )}

      {bill.status === 'DRAFT' && (
        <div className="mb-2 border border-dashed border-black px-1 py-0.5 text-center text-[11px] font-bold uppercase">
          DRAFT / UNPAID PREVIEW
        </div>
      )}

      {bill.status === 'CANCELLED' && (
        <div className="mb-2 border border-black px-1 py-0.5 text-center text-[11px] font-bold uppercase">
          CANCELLED BILL
        </div>
      )}

      {/* Bill Identity */}
      <div className="space-y-0.5 text-[11px]">
        {restaurant.showReceiptInvoiceNumber !== false && (
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Bill No:</span>
            <span className="min-w-0 text-right font-bold [overflow-wrap:anywhere]">
              {bill.billNumber || 'DRAFT'}
            </span>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <span className="shrink-0">Date:</span>
          <span className="min-w-0 text-right [overflow-wrap:anywhere]">{formattedTime}</span>
        </div>
        {bill.orderType && (
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Order:</span>
            <span className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
              {bill.orderType === 'DINE_IN'
                ? `Dine-In${bill.tableNameSnapshot ? ` (${bill.tableNameSnapshot})` : ''}`
                : bill.orderType === 'DELIVERY'
                  ? 'Delivery'
                  : 'Takeaway'}
            </span>
          </div>
        )}
        {showCustomerInfo && bill.customerName && (
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Customer:</span>
            <span className="min-w-0 text-right [overflow-wrap:anywhere]">
              {bill.customerName}
            </span>
          </div>
        )}
        {showCashierInfo && bill.createdByName && (
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Cashier:</span>
            <span className="min-w-0 text-right [overflow-wrap:anywhere]">{bill.createdByName}</span>
          </div>
        )}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      {/* Line items table */}
      <div className="flex justify-between gap-1 text-[10px] font-bold uppercase">
        <span className="min-w-0 flex-1">Item</span>
        <span className="w-7 shrink-0 text-right">Qty</span>
        <span className="w-12 shrink-0 text-right sm:w-14">Rate</span>
        <span className="w-13 shrink-0 text-right sm:w-15">Amt</span>
      </div>
      <div className="my-1 border-t border-black" />

      <div className="space-y-1.5">
        {items.map((item) => {
          const itemRateBps = item.taxRateBpsSnapshot ?? bill.taxRateBpsSnapshot;
          const itemTaxMode = item.taxModeSnapshot ?? bill.taxModeSnapshot;
          const itemDisc = item.discountPaise ?? 0;
          return (
            <div key={item.id} className="receipt-item-row text-[11px]">
              <div className="font-medium leading-tight [overflow-wrap:anywhere]">
                {item.itemNameSnapshot}
              </div>
              <div className="flex justify-between gap-1 tabular-nums text-neutral-800">
                <span className="min-w-0 flex-1 text-[10px] text-neutral-600">
                  {showGstDetails
                    ? itemTaxMode !== 'NONE' && itemRateBps > 0
                      ? `GST ${bpsToPercentString(itemRateBps)}%`
                      : '0% GST'
                    : ''}
                </span>
                <span className="w-7 shrink-0 text-right">{item.quantity}</span>
                <span className="w-12 shrink-0 text-right sm:w-14">
                  {(item.unitPricePaiseSnapshot / 100).toFixed(2)}
                </span>
                <span className="w-13 shrink-0 text-right font-semibold text-black sm:w-15">
                  {(item.lineTotalPaise / 100).toFixed(2)}
                </span>
              </div>
              {itemDisc > 0 && (
                <div className="flex justify-between text-[10px] text-neutral-600">
                  <span>Item Discount</span>
                  <span>-{formatMoney(itemDisc, currency)}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      {/* Totals */}
      <div className="receipt-totals-block space-y-0.5 text-[11px] tabular-nums">
        <div className="flex justify-between gap-2">
          <span className="min-w-0">Subtotal</span>
          <span className="shrink-0">{formatMoney(bill.subtotalPaise, currency)}</span>
        </div>

        {(bill.itemDiscountPaise ?? 0) > 0 && (
          <div className="flex justify-between gap-2">
            <span className="min-w-0">Item Discounts</span>
            <span className="shrink-0">-{formatMoney(bill.itemDiscountPaise ?? 0, currency)}</span>
          </div>
        )}

        {bill.discountPaise > 0 && (
          <div className="flex justify-between gap-2">
            <span className="min-w-0">
              Bill Discount
              {bill.discountType === 'PERCENT'
                ? ` (${bpsToPercentString(bill.discountValueBps)}%)`
                : ''}
            </span>
            <span className="shrink-0">-{formatMoney(bill.discountPaise, currency)}</span>
          </div>
        )}

        {(bill.serviceChargePaise ?? 0) > 0 && (
          <div className="flex justify-between gap-2">
            <span className="min-w-0">
              Service Charge
              {(bill.serviceChargeRateBpsSnapshot ?? 0) > 0
                ? ` (${bpsToPercentString(bill.serviceChargeRateBpsSnapshot ?? 0)}%)`
                : ''}
            </span>
            <span className="shrink-0">{formatMoney(bill.serviceChargePaise ?? 0, currency)}</span>
          </div>
        )}

        {showGstDetails && bill.taxPaise > 0 && (
          <>
            <div className="flex justify-between gap-2 text-[10px] text-neutral-700">
              <span className="min-w-0">
                Taxable Value ({bill.taxModeSnapshot === 'INCLUSIVE' ? 'Incl.' : 'Excl.'})
              </span>
              <span className="shrink-0">{formatMoney(bill.taxablePaise, currency)}</span>
            </div>

            {(bill.igstPaise ?? 0) > 0 ? (
              <div className="flex justify-between gap-2">
                <span className="min-w-0">IGST</span>
                <span className="shrink-0">{formatMoney(bill.igstPaise ?? 0, currency)}</span>
              </div>
            ) : bill.splitGstSnapshot ? (
              <>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">CGST</span>
                  <span className="shrink-0">{formatMoney(bill.cgstPaise, currency)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">SGST</span>
                  <span className="shrink-0">{formatMoney(bill.sgstPaise, currency)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between gap-2">
                <span className="min-w-0">{bill.taxLabelSnapshot}</span>
                <span className="shrink-0">{formatMoney(bill.taxPaise, currency)}</span>
              </div>
            )}
          </>
        )}

        {bill.roundOffPaise !== 0 && (
          <div className="flex justify-between gap-2 text-[10px]">
            <span className="min-w-0">Round Off</span>
            <span className="shrink-0">
              {bill.roundOffPaise > 0 ? '+' : ''}
              {formatMoney(bill.roundOffPaise, currency)}
            </span>
          </div>
        )}
      </div>

      <div className="my-1.5 border-t border-black" />

      <div className="flex justify-between gap-2 text-sm font-bold tabular-nums">
        <span className="min-w-0">GRAND TOTAL</span>
        <span className="shrink-0">{formatMoney(bill.totalPaise, currency)}</span>
      </div>

      {restaurant.showReceiptPaymentDetails !== false && (
        <div className="mt-1 space-y-0.5 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Payment Mode:</span>
            <span className="min-w-0 text-right font-semibold">{bill.paymentMethod}</span>
          </div>
          {bill.paymentMethod === 'SPLIT' && bill.paymentSplits && bill.paymentSplits.length > 0 && (
            <div className="text-[10px] text-neutral-700">
              {bill.paymentSplits.map((s, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>• {s.method}</span>
                  <span>{formatMoney(s.amountPaise, currency)}</span>
                </div>
              ))}
            </div>
          )}
          {bill.cashTenderedPaise !== null && bill.cashTenderedPaise !== undefined && bill.cashTenderedPaise > 0 && (
            <div className="flex justify-between text-[10px] text-neutral-700">
              <span>Cash Tendered: {formatMoney(bill.cashTenderedPaise, currency)}</span>
              <span>Change: {formatMoney(bill.changeDuePaise ?? 0, currency)}</span>
            </div>
          )}
        </div>
      )}

      {showGstDetails && bill.taxPaise > 0 && items.some((it) => (it.taxPaise ?? 0) > 0) && (
        <div className="receipt-totals-block mt-2 border-t border-dashed border-black pt-1.5 text-[9.5px] tabular-nums">
          <div className="mb-0.5 font-bold uppercase">GST Summary</div>
          <div className="flex justify-between font-semibold text-neutral-700">
            <span className="w-10">Slab</span>
            <span className="flex-1 text-right">Taxable</span>
            <span className="flex-1 text-right">
              {(bill.igstPaise ?? 0) > 0 ? 'IGST' : 'C+S GST'}
            </span>
          </div>
          {Array.from(
            items
              .reduce((map, it) => {
                const rate = it.taxRateBpsSnapshot ?? bill.taxRateBpsSnapshot;
                const tax = it.taxPaise ?? 0;
                if (tax <= 0 && rate <= 0) return map;
                const cur = map.get(rate) || { taxable: 0, tax: 0 };
                cur.taxable += it.taxablePaise ?? it.lineTotalPaise;
                cur.tax += tax;
                map.set(rate, cur);
                return map;
              }, new Map<number, { taxable: number; tax: number }>())
              .entries()
          ).map(([rate, vals]) => (
            <div key={rate} className="flex justify-between text-neutral-800">
              <span className="w-10">{bpsToPercentString(rate)}%</span>
              <span className="flex-1 text-right">{(vals.taxable / 100).toFixed(2)}</span>
              <span className="flex-1 text-right">{(vals.tax / 100).toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}

      {bill.billNote && (
        <div className="mt-1 whitespace-pre-wrap text-[10px] text-neutral-800 [overflow-wrap:anywhere]">
          Note: {bill.billNote}
        </div>
      )}

      {bill.status === 'CANCELLED' && bill.cancellationReason && (
        <div className="mt-2 whitespace-pre-wrap border border-dashed border-black p-1 text-[10px] [overflow-wrap:anywhere]">
          Cancelled: {bill.cancellationReason}
        </div>
      )}

      <div className="receipt-footer-block">
        <div className="my-2 border-t border-dashed border-black" />

        <div
          className={`whitespace-pre-wrap text-[11px] leading-snug [overflow-wrap:anywhere] ${
            alignment === 'CENTER' ? 'text-center' : 'text-left'
          }`}
        >
          {footerText || 'Thank you for visiting!'}
        </div>
      </div>
    </div>
  );
}
