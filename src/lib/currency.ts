import type { GstType, TaxMode } from './types';

const moneyFormatterCache = new Map<string, Intl.NumberFormat>();

function getMoneyFormatter(currency: string): Intl.NumberFormat {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const cacheKey = `${locale}:${currency}`;
  let formatter = moneyFormatterCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    moneyFormatterCache.set(cacheKey, formatter);
  }
  return formatter;
}

export function formatMoney(paise: number, currency = 'INR'): string {
  const value = paise / 100;
  try {
    return getMoneyFormatter(currency).format(value);
  } catch {
    return `${currency} ${(paise / 100).toFixed(2)}`;
  }
}

export function paiseToInputString(paise: number): string {
  const whole = Math.floor(paise / 100);
  const cents = String(Math.abs(paise % 100)).padStart(2, '0');
  return cents === '00' ? String(whole) : `${whole}.${cents}`;
}

export function bpsToPercentString(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  if (frac === 0) return String(whole);
  return (bps / 100).toFixed(2).replace(/0+$/, '');
}

export function parseDecimalToPaiseClient(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  const padded = (frac + '00').slice(0, 2);
  return Number(BigInt(whole) * 100n + BigInt(padded));
}

export function parsePercentToBpsClient(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  const padded = (frac + '00').slice(0, 2);
  const bps = Number(BigInt(whole) * 100n + BigInt(padded));
  return bps <= 10000 ? bps : null;
}

function divRoundHalfUp(numerator: bigint, denominator: bigint): number {
  const sign = numerator < 0n ? -1n : 1n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const q = absNum / denominator;
  const r = absNum % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return Number(sign * rounded);
}

export interface CartPreviewLine {
  menuItemId: string;
  name: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  discountMode?: 'NONE' | 'PERCENT' | 'FLAT';
  discountInput?: string;
  taxModeOverride?: TaxMode | null;
  taxRateBpsOverride?: number | null;
}

export interface CartPreviewTotals {
  subtotalPaise: number;
  itemDiscountPaise: number;
  discountPaise: number;
  serviceChargePaise: number;
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  discountError: string | null;
}

export function computeCartPreview(
  lines: CartPreviewLine[],
  discountMode: 'NONE' | 'PERCENT' | 'FLAT',
  discountInput: string,
  config: {
    taxMode: TaxMode;
    taxRateBps: number;
    splitGst: boolean;
    gstType?: GstType;
    serviceChargeRateBps?: number;
    maxDiscountPercentBps: number;
    roundToNearestRupee: boolean;
  }
): CartPreviewTotals {
  const gstType: GstType = config.gstType === 'INTER' ? 'INTER' : 'INTRA';
  const serviceChargeRateBps = Math.max(0, Math.trunc(config.serviceChargeRateBps ?? 0));

  let subtotalBig = 0n;
  let itemDiscountPaise = 0;
  let discountError: string | null = null;

  const prepared = lines.map((item) => {
    const grossLine = Number(BigInt(item.unitPricePaise) * BigInt(item.quantity));
    subtotalBig += BigInt(grossLine);

    let itemDisc = 0;
    const itemMode = item.discountMode || 'NONE';
    const itemInput = item.discountInput || '';
    if (grossLine > 0 && itemMode === 'PERCENT') {
      const bps = parsePercentToBpsClient(itemInput);
      if (bps === null) {
        discountError = `Invalid item discount % for ${item.name}`;
      } else {
        itemDisc = divRoundHalfUp(BigInt(grossLine) * BigInt(bps), 10_000n);
      }
    } else if (grossLine > 0 && itemMode === 'FLAT') {
      const paise = parseDecimalToPaiseClient(itemInput);
      if (paise === null) {
        discountError = `Invalid item discount amount for ${item.name}`;
      } else {
        itemDisc = paise;
      }
    }
    if (itemDisc > grossLine) {
      discountError = `Item discount exceeds price for ${item.name}`;
      itemDisc = grossLine;
    }
    itemDiscountPaise += itemDisc;

    const effectiveTaxMode: TaxMode = item.taxModeOverride ?? config.taxMode;
    const effectiveTaxRateBps =
      effectiveTaxMode === 'NONE'
        ? 0
        : item.taxRateBpsOverride !== undefined && item.taxRateBpsOverride !== null
          ? item.taxRateBpsOverride
          : config.taxRateBps;

    return {
      grossLine,
      netAfterItemDisc: grossLine - itemDisc,
      effectiveTaxMode,
      effectiveTaxRateBps,
    };
  });

  const subtotalPaise = Number(subtotalBig);
  const netAfterItemDiscounts = Math.max(0, subtotalPaise - itemDiscountPaise);

  let discountPaise = 0;
  if (netAfterItemDiscounts > 0 && discountMode === 'PERCENT') {
    const bps = parsePercentToBpsClient(discountInput);
    if (bps === null) {
      discountError = 'Enter a valid percentage (0-100)';
    } else {
      discountPaise = divRoundHalfUp(BigInt(netAfterItemDiscounts) * BigInt(bps), 10_000n);
    }
  } else if (netAfterItemDiscounts > 0 && discountMode === 'FLAT') {
    const paise = parseDecimalToPaiseClient(discountInput);
    if (paise === null) {
      discountError = 'Enter a valid rupee amount';
    } else {
      discountPaise = paise;
    }
  }

  if (discountPaise > netAfterItemDiscounts) {
    discountError = 'Discount exceeds subtotal';
    discountPaise = netAfterItemDiscounts;
  }

  const maxAllowedBig = (subtotalBig * BigInt(config.maxDiscountPercentBps)) / 10_000n;
  if (!discountError && BigInt(itemDiscountPaise + discountPaise) > maxAllowedBig) {
    discountError = `Max allowed discount is ${bpsToPercentString(config.maxDiscountPercentBps)}%`;
  }

  const allocatedBillDiscounts = new Array<number>(prepared.length).fill(0);
  if (discountPaise > 0 && netAfterItemDiscounts > 0) {
    let allocatedSum = 0;
    for (let i = 0; i < prepared.length; i++) {
      if (i === prepared.length - 1) {
        allocatedBillDiscounts[i] = discountPaise - allocatedSum;
      } else {
        const share = divRoundHalfUp(
          BigInt(discountPaise) * BigInt(prepared[i].netAfterItemDisc),
          BigInt(netAfterItemDiscounts)
        );
        allocatedBillDiscounts[i] = share;
        allocatedSum += share;
      }
    }
  }

  let taxablePaise = 0;
  let taxPaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let totalLinePayable = 0;

  prepared.forEach((entry, idx) => {
    const itemNet = Math.max(0, entry.netAfterItemDisc - allocatedBillDiscounts[idx]);
    const mode = entry.effectiveTaxMode;
    const rateBps = entry.effectiveTaxRateBps;

    let itemTaxable = itemNet;
    let itemTax = 0;
    let itemGross = itemNet;

    if (mode === 'EXCLUSIVE' && rateBps > 0) {
      itemTaxable = itemNet;
      itemTax = divRoundHalfUp(BigInt(itemTaxable) * BigInt(rateBps), 10_000n);
      itemGross = itemTaxable + itemTax;
    } else if (mode === 'INCLUSIVE' && rateBps > 0) {
      itemGross = itemNet;
      itemTaxable = divRoundHalfUp(BigInt(itemGross) * 10_000n, 10_000n + BigInt(rateBps));
      itemTax = itemGross - itemTaxable;
    }

    if (itemTax > 0) {
      if (gstType === 'INTER') {
        igstPaise += itemTax;
      } else if (config.splitGst) {
        const cgst = Math.floor(itemTax / 2);
        cgstPaise += cgst;
        sgstPaise += itemTax - cgst;
      }
    }

    taxablePaise += itemTaxable;
    taxPaise += itemTax;
    totalLinePayable += itemGross;
  });

  const netAfterAllDiscounts = Math.max(0, netAfterItemDiscounts - discountPaise);
  const serviceChargePaise =
    serviceChargeRateBps > 0
      ? divRoundHalfUp(BigInt(netAfterAllDiscounts) * BigInt(serviceChargeRateBps), 10_000n)
      : 0;

  const preRoundTotal = totalLinePayable + serviceChargePaise;

  let roundOffPaise = 0;
  let totalPaise = preRoundTotal;
  if (config.roundToNearestRupee && preRoundTotal > 0) {
    const rem = preRoundTotal % 100;
    const rounded = rem >= 50 ? preRoundTotal + (100 - rem) : preRoundTotal - rem;
    roundOffPaise = rounded - preRoundTotal;
    totalPaise = rounded;
  }

  return {
    subtotalPaise,
    itemDiscountPaise,
    discountPaise,
    serviceChargePaise,
    taxablePaise,
    taxPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    roundOffPaise,
    totalPaise,
    discountError,
  };
}

const dateTimeFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getDateTimeFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = dateTimeFormatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-IN', {
      timeZone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    dateTimeFormatterCache.set(timeZone, formatter);
  }
  return formatter;
}

export function formatDateTimeInTz(iso: string | null | undefined, timeZone = 'Asia/Kolkata'): string {
  if (!iso) return '—';
  try {
    return getDateTimeFormatter(timeZone).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}
