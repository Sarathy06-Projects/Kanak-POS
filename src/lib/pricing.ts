import type { PlanCode } from './types';

export interface PlanCardConfig {
  code: PlanCode;
  name: string;
  recommendedLabel?: string;
  monthlyPriceInr: string;
  yearlyPriceInr: string;
  monthlyPricePaise: number;
  yearlyPricePaise: number;
  yearlySavingsLabel: string;
  features: readonly string[];
  ctaLabel: string;
}

export const KANAK_PLAN_CARDS: readonly PlanCardConfig[] = [
  {
    code: 'BASIC',
    name: 'Kanak Basic',
    recommendedLabel: 'Recommended starting plan',
    monthlyPriceInr: '₹399',
    yearlyPriceInr: '₹3,990',
    monthlyPricePaise: 39900,
    yearlyPricePaise: 399000,
    yearlySavingsLabel: 'Save ₹798/year.',
    features: [
      'Unlimited bill creation',
      'Menu management',
      'Thermal printer support',
      // '300 WhatsApp receipts',
      'Basic sales reports',
    ],
    ctaLabel: 'Get Basic',
  },
  {
    code: 'GROWTH',
    name: 'Kanak Growth',
    monthlyPriceInr: '₹599',
    yearlyPriceInr: '₹5,990',
    monthlyPricePaise: 59900,
    yearlyPricePaise: 599000,
    yearlySavingsLabel: 'Save ₹1,198/year.',
    features: [
      'Everything in Basic',
      // '1,000 WhatsApp receipts',
      'Customer history',
      'Advanced sales reports',
      'Priority support',
    ],
    ctaLabel: 'Get Growth',
  },
];

export function formatSubscriptionInrPaise(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export function computeSubscriptionGstQuote(basePricePaise: number) {
  const baseBig = BigInt(basePricePaise);
  const numerator = baseBig * 1800n;
  const quotient = numerator / 10_000n;
  const remainder = numerator % 10_000n;
  const gstPaise = Number(remainder * 2n >= 10_000n ? quotient + 1n : quotient);
  return {
    basePricePaise,
    gstPaise,
    finalPayablePaise: basePricePaise + gstPaise,
  };
}
