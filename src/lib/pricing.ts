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
    monthlyPriceInr: '₹499',
    yearlyPriceInr: '₹4,990',
    monthlyPricePaise: 49900,
    yearlyPricePaise: 499000,
    yearlySavingsLabel: 'Save ₹998/year.',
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
    monthlyPriceInr: '₹999',
    yearlyPriceInr: '₹9,990',
    monthlyPricePaise: 99900,
    yearlyPricePaise: 999000,
    yearlySavingsLabel: 'Save ₹1,998/year.',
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
