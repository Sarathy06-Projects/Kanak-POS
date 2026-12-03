import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeRazorpayPaymentSignature,
  getRazorpayCredentials,
  parseRazorpayApiError,
  RazorpayAuthError,
  verifyRazorpayPaymentSignature,
} from '../server/lib/razorpay';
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

  it('enforces minimum order amount of 100 paise and required verify fields', () => {
    expect(
      createRazorpayOrderSchema.safeParse({ amount: 99, currency: 'INR', receipt: 'rcpt_1' }).success
    ).toBe(false);
    expect(
      createRazorpayOrderSchema.safeParse({ amount: 100, currency: 'INR', receipt: 'rcpt_1' })
        .success
    ).toBe(true);
    expect(
      verifyRazorpayPaymentSchema.safeParse({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
      }).success
    ).toBe(false);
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
});
