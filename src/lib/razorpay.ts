export interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailurePayload {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description?: string;
  image?: string;
  order_id: string;
  handler: (response: RazorpaySuccessPayload) => void | Promise<void>;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    backdropclose?: boolean;
  };
}

export interface RazorpayInstance {
  open: () => void;
  close?: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailurePayload) => void) => void;
}

export interface RazorpayConstructor {
  new (options: RazorpayCheckoutOptions): RazorpayInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

export function getRazorpayPublicKey(): string {
  const key = import.meta.env.VITE_RAZORPAY_KEY_ID?.trim();
  if (!key) {
    throw new Error('VITE_RAZORPAY_KEY_ID is not configured in environment variables.');
  }
  return key;
}

export async function ensureRazorpayCheckoutLoaded(): Promise<RazorpayConstructor> {
  if (window.Razorpay) {
    return window.Razorpay;
  }

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_SRC}"]`
    );
    if (existing) {
      const check = () => {
        if (window.Razorpay) resolve();
        else reject(new Error('Failed to initialize Razorpay checkout script.'));
      };
      existing.addEventListener('load', check, { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Could not load Razorpay Checkout. Check network connection.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) resolve();
      else reject(new Error('Razorpay checkout script loaded without Razorpay constructor.'));
    };
    script.onerror = () =>
      reject(new Error('Could not load Razorpay Checkout. Check network connection.'));
    document.head.appendChild(script);
  });

  if (!window.Razorpay) {
    throw new Error('Razorpay checkout could not be initialized.');
  }
  return window.Razorpay;
}
