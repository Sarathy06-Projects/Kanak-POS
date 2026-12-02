import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptWhatsappToken,
  encryptWhatsappToken,
  generateReceiptToken,
  hashReceiptToken,
  maskPhoneNumber,
  normalizePhoneToE164,
  signConnectState,
  verifyConnectState,
  verifyMetaWebhookSignature,
} from '../server/lib/whatsapp-crypto';

describe('WhatsApp Bill Delivery crypto, masking, and webhook verification', () => {
  it('encrypts and decrypts tokens with AES-256-GCM and rejects tampering', () => {
    const secret = 'EAAGm0PX4ZCpsBA_test_whatsapp_token_12345';
    const ciphertext = encryptWhatsappToken(secret);

    expect(ciphertext).not.toContain(secret);
    expect(ciphertext.startsWith('v1:')).toBe(true);
    expect(decryptWhatsappToken(ciphertext)).toBe(secret);

    const tampered = `${ciphertext.slice(0, -2)}xx`;
    expect(() => decryptWhatsappToken(tampered)).toThrow();
  });

  it('signs and verifies tenant-bound Embedded Signup states with expiry checks', () => {
    const state = signConnectState({
      restaurantId: 'rest-123',
      userId: 'user-456',
      nonce: 'abc123',
      exp: Date.now() + 60_000,
    });

    const verified = verifyConnectState(state);
    expect(verified?.restaurantId).toBe('rest-123');
    expect(verified?.userId).toBe('user-456');

    expect(verifyConnectState(`${state}tamper`)).toBeNull();

    const expiredState = signConnectState({
      restaurantId: 'rest-123',
      userId: 'user-456',
      nonce: 'abc123',
      exp: Date.now() - 1000,
    });
    expect(verifyConnectState(expiredState)).toBeNull();
  });

  it('normalizes phone numbers to E.164 and masks PII consistently', () => {
    expect(normalizePhoneToE164('9876543210')).toBe('+919876543210');
    expect(normalizePhoneToE164('09876543210')).toBe('+919876543210');
    expect(normalizePhoneToE164('+91 98765 43210')).toBe('+919876543210');
    expect(normalizePhoneToE164('+1 (415) 555-0199')).toBe('+14155550199');
    expect(normalizePhoneToE164('123')).toBeNull();

    expect(maskPhoneNumber('+919876543210')).toBe('+91 ******3210');
  });

  it('generates unguessable receipt tokens and deterministic SHA-256 hashes', () => {
    const t1 = generateReceiptToken();
    const t2 = generateReceiptToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(30);
    expect(hashReceiptToken(t1)).toHaveLength(64);
    expect(hashReceiptToken(t1)).toBe(hashReceiptToken(t1));
  });

  it('verifies Meta webhook X-Hub-Signature-256 strictly', () => {
    const secret = 'meta_app_secret_for_unit_test';
    const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
    const sig = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;

    expect(verifyMetaWebhookSignature(rawBody, sig, secret)).toBe(true);
    expect(verifyMetaWebhookSignature(rawBody, 'sha256=' + '0'.repeat(64), secret)).toBe(false);
    expect(verifyMetaWebhookSignature(rawBody, undefined, secret)).toBe(false);
    expect(verifyMetaWebhookSignature(rawBody, sig, '')).toBe(false);
  });
});
