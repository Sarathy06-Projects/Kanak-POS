import type { BillingPeriod, PlanCode } from './pricing.js';

const BASE_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:4010',
  'http://127.0.0.1:4010',
  'https://kanak-eta.vercel.app',
  'https://kanakpos.resonance.org.in',
];

function normalizeOrigin(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(candidate).origin;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(requestUrl?: string): Set<string> {
  const allowed = new Set<string>(BASE_ALLOWED_ORIGINS);

  const envCandidates = [
    process.env.SITE_URL,
    process.env.VITE_SITE_URL,
    process.env.WHATSAPP_PUBLIC_APP_URL,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ];

  for (const candidate of envCandidates) {
    const origin = normalizeOrigin(candidate);
    if (origin) {
      allowed.add(origin);
    }
  }

  if (requestUrl) {
    const reqOrigin = normalizeOrigin(requestUrl);
    if (reqOrigin) {
      allowed.add(reqOrigin);
    }
  }

  return allowed;
}

export function isTrustedOrigin(origin: string | undefined | null, requestUrl?: string): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  return getAllowedOrigins(requestUrl).has(normalized);
}

export function isSafeAssetOrHttpsUrl(raw: string | null | undefined): boolean {
  if (raw === undefined || raw === null) return true;
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  if (/^\/api\/assets\/logo\/[0-9a-f-]+\/[0-9a-f-]+\.(png|jpg|webp)$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeRestaurantForRole<
  T extends { cashierJoinCode: string | null; cashierJoinEnabled: boolean } | null | undefined,
>(restaurant: T, role: string | null | undefined): T {
  if (!restaurant || role === 'OWNER') {
    return restaurant;
  }
  return {
    ...restaurant,
    cashierJoinCode: null,
    cashierJoinEnabled: false,
  };
}

export type RazorpayOrderLike = {
  id?: string;
  amount?: number | string;
  currency?: string;
  notes?: Record<string, string | number | undefined | null> | null;
};

export type RazorpayPaymentLike = {
  id?: string;
  order_id?: string | null;
  amount?: number | string;
  currency?: string;
  status?: string;
  captured?: boolean;
};

export function validateVerifiedRazorpayOrderAndPayment(params: {
  order: RazorpayOrderLike;
  payment: RazorpayPaymentLike;
  expectedOrderId: string;
  expectedPaymentId: string;
  expectedTenantId: string;
  expectedPlanCode: PlanCode;
  expectedBillingPeriod: BillingPeriod;
  expectedAmountPaise: number;
}): { ok: true } | { ok: false; status: 400 | 402 | 403; error: string } {
  const { order, payment } = params;

  if (!order?.id || order.id !== params.expectedOrderId) {
    return { ok: false, status: 400, error: 'Razorpay order ID mismatch' };
  }

  const orderTenantId = String(order.notes?.restaurantId || '');
  if (!orderTenantId || orderTenantId !== params.expectedTenantId) {
    return {
      ok: false,
      status: 403,
      error: 'Razorpay order does not belong to this restaurant tenant',
    };
  }

  const orderPlanCode = String(order.notes?.planCode || '');
  const orderBillingPeriod = String(order.notes?.billingPeriod || '');
  if (
    orderPlanCode !== params.expectedPlanCode ||
    orderBillingPeriod !== params.expectedBillingPeriod
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Razorpay order plan or billing period does not match checkout request',
    };
  }

  if (String(order.currency || '').toUpperCase() !== 'INR') {
    return { ok: false, status: 400, error: 'Unsupported Razorpay order currency' };
  }

  if (Number(order.amount) !== params.expectedAmountPaise) {
    return {
      ok: false,
      status: 400,
      error: 'Razorpay order amount does not match authoritative plan total',
    };
  }

  if (!payment?.id || payment.id !== params.expectedPaymentId) {
    return { ok: false, status: 400, error: 'Razorpay payment ID mismatch' };
  }

  if (payment.order_id !== params.expectedOrderId) {
    return {
      ok: false,
      status: 400,
      error: 'Razorpay payment does not belong to the specified order',
    };
  }

  if (String(payment.currency || '').toUpperCase() !== 'INR') {
    return { ok: false, status: 400, error: 'Unsupported Razorpay payment currency' };
  }

  if (Number(payment.amount) !== params.expectedAmountPaise) {
    return {
      ok: false,
      status: 400,
      error: 'Captured payment amount does not match authoritative plan total',
    };
  }

  if (payment.status !== 'captured' && payment.captured !== true) {
    return {
      ok: false,
      status: 402,
      error: `Payment is not captured (status: ${payment.status || 'unknown'}). Subscription was not activated.`,
    };
  }

  return { ok: true };
}
