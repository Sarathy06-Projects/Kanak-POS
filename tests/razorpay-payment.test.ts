import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { computeSubscriptionQuote, KANAK_PLANS } from '../server/lib/pricing';
import {
  computeRazorpayPaymentSignature,
  getRazorpayCredentials,
  parseRazorpayApiError,
  RazorpayAuthError,
  verifyRazorpayPaymentSignature,
} from '../server/lib/razorpay';
import { validateVerifiedRazorpayOrderAndPayment } from '../server/lib/security';
import { createRazorpayOrderSchema, verifyRazorpayPaymentSchema } from '../server/lib/validators';

describe('Razorpay payment helpers & validation', () => {
  const originalKeyId = process.env.RAZORPAY_KEY_ID;
  const originalKeySecret = process.env.RAZORPAY_KEY_SECRET;

  afterEach(() => {
    if (originalKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = originalKeyId;

    if (originalKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = originalKeySecret;
  });

  it('computes and verifies HMAC-SHA256(order_id|payment_id, secret)', () => {
    const orderId = 'order_Test12345678';
    const paymentId = 'pay_Test98765432';
    const secret = 'test_secret_abc123';

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(computeRazorpayPaymentSignature(orderId, paymentId, secret)).toBe(expected);
    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: expected,
        keySecret: secret,
      })
    ).toBe(true);
  });

  it('rejects mismatched or empty signatures', () => {
    const orderId = 'order_Test12345678';
    const paymentId = 'pay_Test98765432';
    const secret = 'test_secret_abc123';
    const valid = computeRazorpayPaymentSignature(orderId, paymentId, secret);

    const tampered = `${valid.slice(0, -1)}${valid.endsWith('0') ? '1' : '0'}`;

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: tampered,
        keySecret: secret,
      })
    ).toBe(false);

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: '',
        keySecret: secret,
      })
    ).toBe(false);
  });

  it('requires planCode, billingPeriod, and verify fields on payment schemas', () => {
    expect(
      createRazorpayOrderSchema.safeParse({
        amount: 99,
        currency: 'INR',
        planCode: 'BASIC',
        billingPeriod: 'MONTHLY',
      }).success
    ).toBe(false);
    // Rejects arbitrary Rs 1 order without plan binding
    expect(
      createRazorpayOrderSchema.safeParse({ amount: 100, currency: 'INR', receipt: 'rcpt_1' })
        .success
    ).toBe(false);
    expect(
      createRazorpayOrderSchema.safeParse({
        currency: 'INR',
        planCode: 'BASIC',
        billingPeriod: 'MONTHLY',
      }).success
    ).toBe(true);
    expect(
      verifyRazorpayPaymentSchema.safeParse({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'sig_1',
      }).success
    ).toBe(false);
    expect(
      verifyRazorpayPaymentSchema.safeParse({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'sig_1',
        planCode: 'GROWTH',
        billingPeriod: 'YEARLY',
      }).success
    ).toBe(true);
  });

  it('validates authoritative Razorpay order tenant, plan, amount, and capture status', () => {
    const validOrder = {
      id: 'order_ABC',
      amount: 599000,
      currency: 'INR',
      notes: {
        restaurantId: 'tenant-A',
        planCode: 'GROWTH',
        billingPeriod: 'YEARLY',
      },
    };
    const validPayment = {
      id: 'pay_XYZ',
      order_id: 'order_ABC',
      amount: 599000,
      currency: 'INR',
      status: 'captured',
      captured: true,
    };

    expect(
      validateVerifiedRazorpayOrderAndPayment({
        order: validOrder,
        payment: validPayment,
        expectedOrderId: 'order_ABC',
        expectedPaymentId: 'pay_XYZ',
        expectedTenantId: 'tenant-A',
        expectedPlanCode: 'GROWTH',
        expectedBillingPeriod: 'YEARLY',
        expectedAmountPaise: 599000,
      })
    ).toEqual({ ok: true });

    // Cross-tenant replay blocked (403)
    const crossTenant = validateVerifiedRazorpayOrderAndPayment({
      order: validOrder,
      payment: validPayment,
      expectedOrderId: 'order_ABC',
      expectedPaymentId: 'pay_XYZ',
      expectedTenantId: 'tenant-B',
      expectedPlanCode: 'GROWTH',
      expectedBillingPeriod: 'YEARLY',
      expectedAmountPaise: 599000,
    });
    expect(crossTenant).toMatchObject({ ok: false, status: 403 });

    // ₹1 order / underpayment substitution blocked (400)
    const underpaid = validateVerifiedRazorpayOrderAndPayment({
      order: { ...validOrder, amount: 100 },
      payment: { ...validPayment, amount: 100 },
      expectedOrderId: 'order_ABC',
      expectedPaymentId: 'pay_XYZ',
      expectedTenantId: 'tenant-A',
      expectedPlanCode: 'GROWTH',
      expectedBillingPeriod: 'YEARLY',
      expectedAmountPaise: 599000,
    });
    expect(underpaid).toMatchObject({ ok: false, status: 400 });

    // Uncaptured / failed payment blocked (402)
    const uncaptured = validateVerifiedRazorpayOrderAndPayment({
      order: validOrder,
      payment: { ...validPayment, status: 'failed', captured: false },
      expectedOrderId: 'order_ABC',
      expectedPaymentId: 'pay_XYZ',
      expectedTenantId: 'tenant-A',
      expectedPlanCode: 'GROWTH',
      expectedBillingPeriod: 'YEARLY',
      expectedAmountPaise: 599000,
    });
    expect(uncaptured).toMatchObject({ ok: false, status: 402 });
  });

  it('maps missing credentials and Razorpay 401/500 errors to appropriate status codes', () => {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    expect(() => getRazorpayCredentials()).toThrow(RazorpayAuthError);

    expect(parseRazorpayApiError(new RazorpayAuthError('Missing keys')).status).toBe(401);
    expect(
      parseRazorpayApiError({ statusCode: 401, error: { description: 'Authentication failed' } })
        .status
    ).toBe(401);
    expect(
      parseRazorpayApiError({ statusCode: 500, error: { description: 'Upstream error' } }).status
    ).toBe(500);
  });

  it('computes ₹499 Basic and ₹999 Growth monthly and yearly subscription quotes accurately', () => {
    expect(KANAK_PLANS.BASIC.monthlyPricePaise).toBe(49900);
    expect(KANAK_PLANS.BASIC.yearlyPricePaise).toBe(499000);
    expect(KANAK_PLANS.GROWTH.monthlyPricePaise).toBe(99900);
    expect(KANAK_PLANS.GROWTH.yearlyPricePaise).toBe(999000);

    const basicMonthly = computeSubscriptionQuote('BASIC', 'MONTHLY');
    expect(basicMonthly.totalPayablePaise).toBe(49900);

    const basicYearly = computeSubscriptionQuote('BASIC', 'YEARLY');
    expect(basicYearly.totalPayablePaise).toBe(499000);
    expect(basicYearly.yearlySavingsPaise).toBe(99800);

    const growthMonthly = computeSubscriptionQuote('GROWTH', 'MONTHLY');
    expect(growthMonthly.totalPayablePaise).toBe(99900);

    const growthYearly = computeSubscriptionQuote('GROWTH', 'YEARLY');
    expect(growthYearly.totalPayablePaise).toBe(999000);
    expect(growthYearly.yearlySavingsPaise).toBe(199800);
  });
});
