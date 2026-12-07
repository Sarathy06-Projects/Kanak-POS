/**
 * Decimal-safe integer-paise billing math engine.
 * All currency amounts are strictly integer minor units (1 INR = 100 paise).
 * No floating-point arithmetic is used in currency calculations.
 */

export type TaxMode = 'NONE' | 'EXCLUSIVE' | 'INCLUSIVE';
export type GstType = 'INTRA' | 'INTER';

export type DiscountInput =
  | { type: 'NONE' }
  | { type: 'PERCENT'; valueBps: number } // 1000 bps = 10.00%
  | { type: 'FLAT'; amountPaise: number };

export interface TaxConfig {
  taxMode: TaxMode;
  taxLabel: string;
  taxRateBps: number; // e.g. 500 = 5.00%, 1800 = 18.00%
  splitGst: boolean; // Splits INTRA tax into CGST + SGST halves
  gstType?: GstType; // INTRA (CGST+SGST) | INTER (IGST)
  serviceChargeRateBps?: number; // e.g. 500 = 5.00%
  maxDiscountPercentBps: number; // e.g. 10000 = 100%, 2000 = 20%
  roundToNearestRupee: boolean;
}

export interface BillLineInput {
  menuItemId: string;
  name: string;
  unitPricePaise: number;
  quantity: number;
  discount?: DiscountInput;
  taxModeOverride?: TaxMode | null;
  taxRateBpsOverride?: number | null;
  taxModeSnapshot?: TaxMode;
}

export interface ComputedBillLine {
  menuItemId: string;
  itemNameSnapshot: string;
  unitPricePaise: number;
  quantity: number;
  discountType: 'NONE' | 'PERCENT' | 'FLAT';
  discountValueBps: number;
  discountPaise: number;
  taxablePaise: number;
  taxModeSnapshot: TaxMode;
  taxRateBpsSnapshot: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  taxTreatmentSnapshot: string;
}

export interface ComputedBillTotals {
  lines: ComputedBillLine[];
  subtotalPaise: number;
  itemDiscountPaise: number;
  discountType: 'NONE' | 'PERCENT' | 'FLAT';
  discountValueBps: number;
  discountPaise: number;
  serviceChargeRateBps: number;
  serviceChargePaise: number;
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  gstType: GstType;
  roundOffPaise: number;
  grandTotalPaise: number;
}

/**
 * Exact half-up integer division: round(numerator / denominator).
 */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) {
    throw new Error('Denominator must be positive');
  }
  const sign = numerator < 0n ? -1n : 1n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const quotient = absNum / denominator;
  const remainder = absNum % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return Number(sign * rounded);
}

/**
 * Parse a decimal rupee string (e.g., "149.50", "100", "99.5") into integer paise
 * without using floating-point multiplication.
 */
export function parseDecimalToPaise(raw: string | number): number {
  const str = typeof raw === 'number' ? raw.toFixed(2) : String(raw).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new Error(`Invalid currency amount: "${raw}"`);
  }
  const [whole, frac = ''] = str.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  return Number(BigInt(whole) * 100n + BigInt(paddedFrac));
}

/**
 * Parse a percentage string (e.g., "5", "2.5", "12.25") into integer basis points (1% = 100 bps).
 */
export function parsePercentToBps(raw: string | number): number {
  const str = typeof raw === 'number' ? raw.toFixed(2) : String(raw).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new Error(`Invalid percentage: "${raw}"`);
  }
  const [whole, frac = ''] = str.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  return Number(BigInt(whole) * 100n + BigInt(paddedFrac));
}

export function formatPaiseToDecimal(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  return `${sign}${rupees}.${cents}`;
}

function computeDiscountPaise(basePaise: number, discount?: DiscountInput): {
  type: 'NONE' | 'PERCENT' | 'FLAT';
  valueBps: number;
  amountPaise: number;
} {
  if (!discount || discount.type === 'NONE') {
    return { type: 'NONE', valueBps: 0, amountPaise: 0 };
  }
  if (discount.type === 'PERCENT') {
    if (!Number.isInteger(discount.valueBps) || discount.valueBps < 0 || discount.valueBps > 10000) {
      throw new Error('Discount percentage must be between 0% and 100%');
    }
    if (discount.valueBps === 0) {
      return { type: 'NONE', valueBps: 0, amountPaise: 0 };
    }
    return {
      type: 'PERCENT',
      valueBps: discount.valueBps,
      amountPaise: divRoundHalfUp(BigInt(basePaise) * BigInt(discount.valueBps), 10_000n),
    };
  }
  if (!Number.isInteger(discount.amountPaise) || discount.amountPaise < 0) {
    throw new Error('Flat discount cannot be negative');
  }
  if (discount.amountPaise === 0) {
    return { type: 'NONE', valueBps: 0, amountPaise: 0 };
  }
  return {
    type: 'FLAT',
    valueBps: 0,
    amountPaise: discount.amountPaise,
  };
}

export function computeBillTotals(
  items: BillLineInput[],
  discount: DiscountInput,
  config: TaxConfig
): ComputedBillTotals {
  if (!items.length) {
    throw new Error('Bill must contain at least one item');
  }

  const gstType: GstType = config.gstType === 'INTER' ? 'INTER' : 'INTRA';
  const serviceChargeRateBps = Math.max(0, Math.trunc(config.serviceChargeRateBps ?? 0));

  let subtotalBig = 0n;
  let itemDiscountTotal = 0;

  const prepared = items.map((item) => {
    if (!Number.isInteger(item.unitPricePaise) || item.unitPricePaise <= 0) {
      throw new Error(`Invalid unit price for ${item.name}`);
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 9999) {
      throw new Error(`Invalid quantity for ${item.name}`);
    }
    const grossLine = Number(BigInt(item.unitPricePaise) * BigInt(item.quantity));
    subtotalBig += BigInt(grossLine);

    const itemDisc = computeDiscountPaise(grossLine, item.discount);
    if (itemDisc.amountPaise > grossLine) {
      throw new Error(`Item discount cannot exceed line total for ${item.name}`);
    }
    itemDiscountTotal += itemDisc.amountPaise;

    const effectiveTaxMode: TaxMode = item.taxModeOverride ?? item.taxModeSnapshot ?? config.taxMode;
    const effectiveTaxRateBps: number =
      effectiveTaxMode === 'NONE'
        ? 0
        : item.taxRateBpsOverride !== undefined && item.taxRateBpsOverride !== null
          ? item.taxRateBpsOverride
          : config.taxRateBps;

    return {
      item,
      grossLine,
      itemDisc,
      netAfterItemDisc: grossLine - itemDisc.amountPaise,
      effectiveTaxMode,
      effectiveTaxRateBps,
    };
  });

  const subtotalPaise = Number(subtotalBig);
  const netAfterItemDiscounts = subtotalPaise - itemDiscountTotal;

  // Compute bill-level discount on the remaining net amount (never double-discounting)
  const billDisc = computeDiscountPaise(netAfterItemDiscounts, discount);
  if (billDisc.amountPaise > netAfterItemDiscounts) {
    throw new Error('Discount cannot exceed subtotal');
  }

  const totalDiscountPaise = itemDiscountTotal + billDisc.amountPaise;

  // Enforce configured discount limit strictly in integer space across item + bill discounts
  const maxAllowedDiscountBig = (subtotalBig * BigInt(config.maxDiscountPercentBps)) / 10_000n;
  if (BigInt(totalDiscountPaise) > maxAllowedDiscountBig) {
    const maxPct = (config.maxDiscountPercentBps / 100).toFixed(
      config.maxDiscountPercentBps % 100 === 0 ? 0 : 2
    );
    throw new Error(`Discount exceeds configured limit of ${maxPct}%`);
  }

  // Proportionally allocate bill-level discount across lines so item-wise GST sums exactly
  const allocatedBillDiscounts = new Array<number>(prepared.length).fill(0);
  if (billDisc.amountPaise > 0 && netAfterItemDiscounts > 0) {
    let allocatedSum = 0;
    for (let i = 0; i < prepared.length; i++) {
      if (i === prepared.length - 1) {
        allocatedBillDiscounts[i] = billDisc.amountPaise - allocatedSum;
      } else {
        const share = divRoundHalfUp(
          BigInt(billDisc.amountPaise) * BigInt(prepared[i].netAfterItemDisc),
          BigInt(netAfterItemDiscounts)
        );
        allocatedBillDiscounts[i] = share;
        allocatedSum += share;
      }
    }
  }

  let totalTaxablePaise = 0;
  let totalTaxPaise = 0;
  let totalCgstPaise = 0;
  let totalSgstPaise = 0;
  let totalIgstPaise = 0;
  let totalLinePayableBeforeService = 0;

  const lines: ComputedBillLine[] = prepared.map((entry, idx) => {
    const itemNetAfterAllDiscounts = Math.max(
      0,
      entry.netAfterItemDisc - allocatedBillDiscounts[idx]
    );
    const mode = entry.effectiveTaxMode;
    const rateBps = entry.effectiveTaxRateBps;

    let itemTaxable = itemNetAfterAllDiscounts;
    let itemTax = 0;
    let itemGrossWithTax = itemNetAfterAllDiscounts;

    if (mode === 'EXCLUSIVE' && rateBps > 0) {
      itemTaxable = itemNetAfterAllDiscounts;
      itemTax = divRoundHalfUp(BigInt(itemTaxable) * BigInt(rateBps), 10_000n);
      itemGrossWithTax = itemTaxable + itemTax;
    } else if (mode === 'INCLUSIVE' && rateBps > 0) {
      itemGrossWithTax = itemNetAfterAllDiscounts;
      itemTaxable = divRoundHalfUp(
        BigInt(itemGrossWithTax) * 10_000n,
        10_000n + BigInt(rateBps)
      );
      itemTax = itemGrossWithTax - itemTaxable;
    }

    let itemCgst = 0;
    let itemSgst = 0;
    let itemIgst = 0;
    if (itemTax > 0) {
      if (gstType === 'INTER') {
        itemIgst = itemTax;
      } else if (config.splitGst) {
        itemCgst = Math.floor(itemTax / 2);
        itemSgst = itemTax - itemCgst;
      }
    }

    totalTaxablePaise += itemTaxable;
    totalTaxPaise += itemTax;
    totalCgstPaise += itemCgst;
    totalSgstPaise += itemSgst;
    totalIgstPaise += itemIgst;
    totalLinePayableBeforeService += itemGrossWithTax;

    const taxLabel =
      mode === 'NONE' || rateBps === 0
        ? 'NO_TAX'
        : `${gstType === 'INTER' ? 'IGST' : config.taxLabel} ${(rateBps / 100).toFixed(2)}% (${mode})`;

    return {
      menuItemId: entry.item.menuItemId,
      itemNameSnapshot: entry.item.name,
      unitPricePaise: entry.item.unitPricePaise,
      quantity: entry.item.quantity,
      discountType: entry.itemDisc.type,
      discountValueBps: entry.itemDisc.valueBps,
      discountPaise: entry.itemDisc.amountPaise,
      taxablePaise: itemTaxable,
      taxModeSnapshot: mode,
      taxRateBpsSnapshot: rateBps,
      taxPaise: itemTax,
      cgstPaise: itemCgst,
      sgstPaise: itemSgst,
      igstPaise: itemIgst,
      lineTotalPaise: entry.grossLine,
      taxTreatmentSnapshot: taxLabel,
    };
  });

  const netAfterAllDiscounts = netAfterItemDiscounts - billDisc.amountPaise;
  const serviceChargePaise =
    serviceChargeRateBps > 0
      ? divRoundHalfUp(BigInt(netAfterAllDiscounts) * BigInt(serviceChargeRateBps), 10_000n)
      : 0;

  const preRoundTotalPaise = totalLinePayableBeforeService + serviceChargePaise;

  let roundOffPaise = 0;
  let grandTotalPaise = preRoundTotalPaise;
  if (config.roundToNearestRupee) {
    const remainder = preRoundTotalPaise % 100;
    const roundedRupees =
      remainder >= 50 ? preRoundTotalPaise + (100 - remainder) : preRoundTotalPaise - remainder;
    roundOffPaise = roundedRupees - preRoundTotalPaise;
    grandTotalPaise = roundedRupees;
  }

  return {
    lines,
    subtotalPaise,
    itemDiscountPaise: itemDiscountTotal,
    discountType: billDisc.type,
    discountValueBps: billDisc.valueBps,
    discountPaise: billDisc.amountPaise,
    serviceChargeRateBps,
    serviceChargePaise,
    taxablePaise: totalTaxablePaise,
    taxPaise: totalTaxPaise,
    cgstPaise: totalCgstPaise,
    sgstPaise: totalSgstPaise,
    igstPaise: totalIgstPaise,
    gstType,
    roundOffPaise,
    grandTotalPaise,
  };
}
