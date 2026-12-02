/**
 * Decimal-safe integer-paise billing math engine.
 * All currency amounts are strictly integer minor units (1 INR = 100 paise).
 * No floating-point arithmetic is used in currency calculations.
 */

export type TaxMode = 'NONE' | 'EXCLUSIVE' | 'INCLUSIVE';

export type DiscountInput =
  | { type: 'NONE' }
  | { type: 'PERCENT'; valueBps: number } // 1000 bps = 10.00%
  | { type: 'FLAT'; amountPaise: number };

export interface TaxConfig {
  taxMode: TaxMode;
  taxLabel: string;
  taxRateBps: number; // e.g. 500 = 5.00%, 1800 = 18.00%
  splitGst: boolean; // Splits tax into CGST + SGST halves
  maxDiscountPercentBps: number; // e.g. 10000 = 100%, 2000 = 20%
  roundToNearestRupee: boolean;
}

export interface BillLineInput {
  menuItemId: string;
  name: string;
  unitPricePaise: number;
  quantity: number;
  taxModeSnapshot?: TaxMode;
}

export interface ComputedBillLine {
  menuItemId: string;
  itemNameSnapshot: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  taxTreatmentSnapshot: string;
}

export interface ComputedBillTotals {
  lines: ComputedBillLine[];
  subtotalPaise: number;
  discountType: 'NONE' | 'PERCENT' | 'FLAT';
  discountValueBps: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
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

export function computeBillTotals(
  items: BillLineInput[],
  discount: DiscountInput,
  config: TaxConfig
): ComputedBillTotals {
  if (!items.length) {
    throw new Error('Bill must contain at least one item');
  }

  let subtotalBig = 0n;
  const lines: ComputedBillLine[] = items.map((item) => {
    if (!Number.isInteger(item.unitPricePaise) || item.unitPricePaise <= 0) {
      throw new Error(`Invalid unit price for ${item.name}`);
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 9999) {
      throw new Error(`Invalid quantity for ${item.name}`);
    }
    const lineTotal = BigInt(item.unitPricePaise) * BigInt(item.quantity);
    subtotalBig += lineTotal;
    const taxLabel =
      config.taxMode === 'NONE' || config.taxRateBps === 0
        ? 'NO_TAX'
        : `${config.taxLabel} ${(config.taxRateBps / 100).toFixed(2)}% (${config.taxMode})`;
    return {
      menuItemId: item.menuItemId,
      itemNameSnapshot: item.name,
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
      lineTotalPaise: Number(lineTotal),
      taxTreatmentSnapshot: taxLabel,
    };
  });

  const subtotalPaise = Number(subtotalBig);

  // Compute discount
  let discountPaise = 0;
  let discountType: 'NONE' | 'PERCENT' | 'FLAT' = 'NONE';
  let discountValueBps = 0;

  if (discount.type === 'PERCENT') {
    if (!Number.isInteger(discount.valueBps) || discount.valueBps < 0 || discount.valueBps > 10000) {
      throw new Error('Discount percentage must be between 0% and 100%');
    }
    discountType = discount.valueBps === 0 ? 'NONE' : 'PERCENT';
    discountValueBps = discount.valueBps;
    discountPaise = divRoundHalfUp(subtotalBig * BigInt(discount.valueBps), 10_000n);
  } else if (discount.type === 'FLAT') {
    if (!Number.isInteger(discount.amountPaise) || discount.amountPaise < 0) {
      throw new Error('Flat discount cannot be negative');
    }
    discountType = discount.amountPaise === 0 ? 'NONE' : 'FLAT';
    discountPaise = discount.amountPaise;
  }

  if (discountPaise > subtotalPaise) {
    throw new Error('Discount cannot exceed subtotal');
  }

  // Enforce configured discount limit strictly in integer space
  const maxAllowedDiscountBig = (subtotalBig * BigInt(config.maxDiscountPercentBps)) / 10_000n;
  if (BigInt(discountPaise) > maxAllowedDiscountBig) {
    const maxPct = (config.maxDiscountPercentBps / 100).toFixed(
      config.maxDiscountPercentBps % 100 === 0 ? 0 : 2
    );
    throw new Error(`Discount exceeds configured limit of ${maxPct}%`);
  }

  const netAfterDiscountPaise = subtotalPaise - discountPaise;
  let taxablePaise = netAfterDiscountPaise;
  let taxPaise = 0;
  let preRoundTotalPaise = netAfterDiscountPaise;

  if (config.taxMode === 'EXCLUSIVE' && config.taxRateBps > 0) {
    taxablePaise = netAfterDiscountPaise;
    taxPaise = divRoundHalfUp(BigInt(taxablePaise) * BigInt(config.taxRateBps), 10_000n);
    preRoundTotalPaise = taxablePaise + taxPaise;
  } else if (config.taxMode === 'INCLUSIVE' && config.taxRateBps > 0) {
    // Prices already include tax: back-calculate taxable value so taxable + tax === netAfterDiscount
    preRoundTotalPaise = netAfterDiscountPaise;
    taxablePaise = divRoundHalfUp(
      BigInt(preRoundTotalPaise) * 10_000n,
      10_000n + BigInt(config.taxRateBps)
    );
    taxPaise = preRoundTotalPaise - taxablePaise;
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  if (taxPaise > 0 && config.splitGst) {
    cgstPaise = Math.floor(taxPaise / 2);
    sgstPaise = taxPaise - cgstPaise;
  }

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
    discountType,
    discountValueBps,
    discountPaise,
    taxablePaise,
    taxPaise,
    cgstPaise,
    sgstPaise,
    roundOffPaise,
    grandTotalPaise,
  };
}
