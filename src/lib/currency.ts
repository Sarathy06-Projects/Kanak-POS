import type { TaxMode } from './types';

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
}

export interface CartPreviewTotals {
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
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
    maxDiscountPercentBps: number;
    roundToNearestRupee: boolean;
  }
): CartPreviewTotals {
  const subtotalBig = lines.reduce(
    (sum, item) => sum + BigInt(item.unitPricePaise) * BigInt(item.quantity),
    0n
  );
  const subtotalPaise = Number(subtotalBig);

  let discountPaise = 0;
  let discountError: string | null = null;

  if (subtotalPaise > 0 && discountMode === 'PERCENT') {
    const bps = parsePercentToBpsClient(discountInput);
    if (bps === null) {
      discountError = 'Enter a valid percentage (0-100)';
    } else {
      discountPaise = divRoundHalfUp(subtotalBig * BigInt(bps), 10_000n);
    }
  } else if (subtotalPaise > 0 && discountMode === 'FLAT') {
    const paise = parseDecimalToPaiseClient(discountInput);
    if (paise === null) {
      discountError = 'Enter a valid rupee amount';
    } else {
      discountPaise = paise;
    }
  }

  if (discountPaise > subtotalPaise) {
    discountError = 'Discount exceeds subtotal';
    discountPaise = subtotalPaise;
  }

  const maxAllowedBig = (subtotalBig * BigInt(config.maxDiscountPercentBps)) / 10_000n;
  if (!discountError && BigInt(discountPaise) > maxAllowedBig) {
    discountError = `Max allowed discount is ${bpsToPercentString(config.maxDiscountPercentBps)}%`;
  }

  const netPaise = Math.max(0, subtotalPaise - discountPaise);
  let taxablePaise = netPaise;
  let taxPaise = 0;
  let preRoundTotal = netPaise;

  if (config.taxMode === 'EXCLUSIVE' && config.taxRateBps > 0) {
    taxablePaise = netPaise;
    taxPaise = divRoundHalfUp(BigInt(taxablePaise) * BigInt(config.taxRateBps), 10_000n);
    preRoundTotal = taxablePaise + taxPaise;
  } else if (config.taxMode === 'INCLUSIVE' && config.taxRateBps > 0) {
    preRoundTotal = netPaise;
    taxablePaise = divRoundHalfUp(
      BigInt(preRoundTotal) * 10_000n,
      10_000n + BigInt(config.taxRateBps)
    );
    taxPaise = preRoundTotal - taxablePaise;
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  if (taxPaise > 0 && config.splitGst) {
    cgstPaise = Math.floor(taxPaise / 2);
    sgstPaise = taxPaise - cgstPaise;
  }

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
    discountPaise,
    taxablePaise,
    taxPaise,
    cgstPaise,
    sgstPaise,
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
