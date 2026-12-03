import { divRoundHalfUp } from './billing-math.js';

export type PlanCode = 'BASIC' | 'GROWTH';
export type BillingPeriod = 'MONTHLY' | 'YEARLY';

export const FREE_PLAN_LIMITS = {
  monthlyBillsMax: 20,
  menuItemsMax: 20,
} as const;

export interface PlanUsageSummary {
  isPaid: boolean;
  planCode: PlanCode | null;
  planName: string;
  monthlyBillsUsed: number;
  monthlyBillsLimit: number | null;
  menuItemsUsed: number;
  menuItemsLimit: number | null;
}

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  badge?: string;
  monthlyPricePaise: number;
  yearlyPricePaise: number;
  yearlySavingsPaise: number;
  whatsappReceiptsMonthlyLimit: number;
  features: readonly string[];
  ctaLabel: string;
}

export const SUBSCRIPTION_GST_RATE_BPS = 1800; // 18%

export const KANAK_PLANS: Record<PlanCode, PlanDefinition> = {
  BASIC: {
    code: 'BASIC',
    name: 'Kanak Basic',
    badge: 'Recommended starting plan',
    monthlyPricePaise: 39900, // ₹399/month
    yearlyPricePaise: 399000, // ₹3,990/year (10 months, 2 months free)
    yearlySavingsPaise: 79800, // ₹798/year saved
    whatsappReceiptsMonthlyLimit: 300,
    features: [
      'Unlimited bill creation',
      'Menu management',
      'Thermal printer support',
      '300 WhatsApp receipts',
      'Basic sales reports',
    ],
    ctaLabel: 'Get Basic',
  },
  GROWTH: {
    code: 'GROWTH',
    name: 'Kanak Growth',
    monthlyPricePaise: 59900, // ₹599/month
    yearlyPricePaise: 599000, // ₹5,990/year (10 months, 2 months free)
    yearlySavingsPaise: 119800, // ₹1,198/year saved
    whatsappReceiptsMonthlyLimit: 1000,
    features: [
      'Everything in Basic',
      '1,000 WhatsApp receipts',
      'Customer history',
      'Advanced sales reports',
      'Priority support',
    ],
    ctaLabel: 'Get Growth',
  },
};

export interface SubscriptionQuote {
  planCode: PlanCode;
  planName: string;
  billingPeriod: BillingPeriod;
  basePricePaise: number;
  gstRateBps: number;
  gstPaise: number;
  totalPayablePaise: number;
  yearlySavingsPaise: number;
}

export function computeSubscriptionQuote(
  planCode: PlanCode,
  billingPeriod: BillingPeriod
): SubscriptionQuote {
  const plan = KANAK_PLANS[planCode];
  const basePricePaise =
    billingPeriod === 'MONTHLY' ? plan.monthlyPricePaise : plan.yearlyPricePaise;
  const gstPaise = divRoundHalfUp(
    BigInt(basePricePaise) * BigInt(SUBSCRIPTION_GST_RATE_BPS),
    10_000n
  );

  return {
    planCode,
    planName: plan.name,
    billingPeriod,
    basePricePaise,
    gstRateBps: SUBSCRIPTION_GST_RATE_BPS,
    gstPaise,
    totalPayablePaise: basePricePaise + gstPaise,
    yearlySavingsPaise: billingPeriod === 'YEARLY' ? plan.yearlySavingsPaise : 0,
  };
}
