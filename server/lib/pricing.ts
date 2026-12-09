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

export const KANAK_PLANS: Record<PlanCode, PlanDefinition> = {
  BASIC: {
    code: 'BASIC',
    name: 'Kanak Basic',
    badge: 'Recommended starting plan',
    monthlyPricePaise: 49900, // ₹499/month
    yearlyPricePaise: 499000, // ₹4,990/year (10 months, 2 months free)
    yearlySavingsPaise: 99800, // ₹998/year saved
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
    monthlyPricePaise: 99900, // ₹999/month
    yearlyPricePaise: 999000, // ₹9,990/year (10 months, 2 months free)
    yearlySavingsPaise: 199800, // ₹1,998/year saved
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

  return {
    planCode,
    planName: plan.name,
    billingPeriod,
    basePricePaise,
    gstRateBps: 0,
    gstPaise: 0,
    totalPayablePaise: basePricePaise,
    yearlySavingsPaise: billingPeriod === 'YEARLY' ? plan.yearlySavingsPaise : 0,
  };
}
