import crypto from 'node:crypto';
import Razorpay from 'razorpay';

export interface RazorpayCredentials {
  keyId: string;
  keySecret: string;
}

export class RazorpayAuthError extends Error {
  status = 401 as const;
  constructor(message: string) {
    super(message);
    this.name = 'RazorpayAuthError';
  }
}

export function getRazorpayCredentials(): RazorpayCredentials {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    throw new RazorpayAuthError(
      'Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured.'
    );
  }

  return { keyId, keySecret };
}

export function createRazorpayClient(): { client: Razorpay; creds: RazorpayCredentials } {
  const creds = getRazorpayCredentials();
  const client = new Razorpay({
    key_id: creds.keyId,
    key_secret: creds.keySecret,
  });
  return { client, creds };
}

export function computeRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  keySecret: string
): string {
  return crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  const orderId = params.orderId.trim();
  const paymentId = params.paymentId.trim();
  const signature = params.signature.trim();

  if (!orderId || !paymentId || !signature || !params.keySecret) {
    return false;
  }

  const expected = computeRazorpayPaymentSignature(orderId, paymentId, params.keySecret);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature, 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

interface RazorpaySdkErrorShape {
  statusCode?: number;
  error?: {
    code?: string;
    description?: string;
  };
  message?: string;
}

export function parseRazorpayApiError(err: unknown): {
  status: 400 | 401 | 500;
  message: string;
} {
  if (err instanceof RazorpayAuthError) {
    return { status: 401, message: err.message };
  }

  const sdkErr = err as RazorpaySdkErrorShape | null;
  const description = sdkErr?.error?.description || sdkErr?.message || 'Razorpay API request failed';

  if (sdkErr?.statusCode === 401) {
    return { status: 401, message: `Razorpay authentication failed: ${description}` };
  }

  if (sdkErr?.statusCode === 400) {
    return { status: 400, message: description };
  }

  return { status: 500, message: description };
}
