import { Hono } from 'hono';
import { type AppEnv, requireOwner } from '../lib/auth.js';
import { computeSubscriptionQuote } from '../lib/pricing.js';
import {
  createRazorpayClient,
  getRazorpayCredentials,
  parseRazorpayApiError,
  verifyRazorpayPaymentSignature,
} from '../lib/razorpay.js';
import {
  type RazorpayOrderLike,
  type RazorpayPaymentLike,
  validateVerifiedRazorpayOrderAndPayment,
} from '../lib/security.js';
import {
  activateTenantSubscription,
  ensureSubscriptionChangeAllowed,
} from '../lib/subscription-service.js';
import { createRazorpayOrderSchema, verifyRazorpayPaymentSchema } from '../lib/validators.js';

export const paymentRoutes = new Hono<AppEnv>();

paymentRoutes.post('/create-order', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = createRazorpayOrderSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Invalid order request' },
      400
    );
  }

  const { amount, currency, receipt, planCode, billingPeriod, idempotencyKey } = parsed.data;
  const normalizedCurrency = currency.toUpperCase();

  if (normalizedCurrency !== 'INR') {
    return c.json({ error: 'Only INR currency is supported for Kanak POS subscriptions' }, 400);
  }

  const quote = computeSubscriptionQuote(planCode, billingPeriod);
  if (amount !== undefined && amount !== quote.totalPayablePaise) {
    return c.json(
      { error: 'Order amount does not match authoritative subscription total' },
      400
    );
  }

  const allowance = await ensureSubscriptionChangeAllowed(
    ctx,
    planCode,
    billingPeriod,
    idempotencyKey
  );
  if (!allowance.allowed) {
    return c.json({ error: allowance.error }, allowance.status);
  }

  const cleanReceipt = (
    receipt?.trim() || `knk_${ctx.tenantId.replace(/-/g, '').slice(0, 12)}_${Date.now()}`
  ).slice(0, 40);

  try {
    const { client } = createRazorpayClient();
    const order = await client.orders.create({
      amount: quote.totalPayablePaise,
      currency: 'INR',
      receipt: cleanReceipt,
      notes: {
        restaurantId: ctx.tenantId,
        userId: ctx.userId,
        planCode,
        billingPeriod,
        expectedAmountPaise: String(quote.totalPayablePaise),
      },
    });

    return c.json({
      order_id: order.id,
      amount: Number(order.amount),
      currency: order.currency,
      receipt: order.receipt,
    });
  } catch (err) {
    const mapped = parseRazorpayApiError(err);
    console.error('Razorpay create-order error:', mapped.message);
    return c.json({ error: mapped.message }, mapped.status);
  }
});

paymentRoutes.post('/verify-payment', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = verifyRazorpayPaymentSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        verified: false,
        error: parsed.error.issues[0]?.message || 'Missing payment verification fields',
      },
      400
    );
  }

  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    planCode,
    billingPeriod,
  } = parsed.data;

  let keySecret: string;
  try {
    keySecret = getRazorpayCredentials().keySecret;
  } catch (err) {
    const mapped = parseRazorpayApiError(err);
    return c.json({ verified: false, error: mapped.message }, mapped.status);
  }

  const signatureMatches = verifyRazorpayPaymentSignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
    keySecret,
  });

  if (!signatureMatches) {
    return c.json(
      {
        verified: false,
        error: 'Payment signature verification failed. Subscription was not activated.',
      },
      400
    );
  }

  const quote = computeSubscriptionQuote(planCode, billingPeriod);

  let fetchedOrder: RazorpayOrderLike;
  let fetchedPayment: RazorpayPaymentLike;
  try {
    const { client } = createRazorpayClient();
    fetchedOrder = (await client.orders.fetch(razorpay_order_id)) as RazorpayOrderLike;
    fetchedPayment = (await client.payments.fetch(razorpay_payment_id)) as RazorpayPaymentLike;

    if (
      fetchedPayment.status === 'authorized' &&
      fetchedPayment.order_id === razorpay_order_id &&
      Number(fetchedPayment.amount) === quote.totalPayablePaise &&
      String(fetchedPayment.currency || '').toUpperCase() === 'INR'
    ) {
      fetchedPayment = (await client.payments.capture(
        razorpay_payment_id,
        quote.totalPayablePaise,
        'INR'
      )) as RazorpayPaymentLike;
    }
  } catch (err) {
    const mapped = parseRazorpayApiError(err);
    console.error('Razorpay authoritative verification fetch failed:', mapped.message);
    return c.json({ verified: false, error: mapped.message }, mapped.status);
  }

  const bindingCheck = validateVerifiedRazorpayOrderAndPayment({
    order: fetchedOrder,
    payment: fetchedPayment,
    expectedOrderId: razorpay_order_id,
    expectedPaymentId: razorpay_payment_id,
    expectedTenantId: ctx.tenantId,
    expectedPlanCode: planCode,
    expectedBillingPeriod: billingPeriod,
    expectedAmountPaise: quote.totalPayablePaise,
  });

  if (!bindingCheck.ok) {
    return c.json({ verified: false, error: bindingCheck.error }, bindingCheck.status);
  }

  const outcome = await activateTenantSubscription(ctx, {
    planCode,
    billingPeriod,
    idempotencyKey: `rzp_${razorpay_payment_id}`,
    paymentMetadata: {
      gateway: 'RAZORPAY',
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
    },
  });

  if ('error' in outcome) {
    return c.json({ verified: true, error: outcome.error }, outcome.status);
  }

  return c.json(
    {
      verified: true,
      order_id: razorpay_order_id,
      payment_id: razorpay_payment_id,
      subscription: outcome.subscription,
      idempotentReplay: outcome.idempotentReplay,
    },
    200
  );
});
