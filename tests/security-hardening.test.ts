import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { checkRateLimit, clearRateLimitBuckets } from '../server/lib/rate-limit';
import {
  isSafeAssetOrHttpsUrl,
  isTrustedOrigin,
  sanitizeRestaurantForRole,
} from '../server/lib/security';
import { detectImageMimeTypeFromBytes } from '../server/lib/storage';
import {
  cashierCodeActionSchema,
  menuItemAvailabilitySchema,
  updatePrintJobStatusSchema,
} from '../server/lib/validators';
import { getSafeNextPath } from '../src/lib/safe-redirect';

describe('Security hardening controls (SEC-001 through SEC-012)', () => {
  it('SEC-004: restricts CORS origins to allowlisted app origins and rejects arbitrary third parties', async () => {
    expect(isTrustedOrigin('https://kanakpos.resonance.org.in')).toBe(true);
    expect(isTrustedOrigin('https://kanak-eta.vercel.app')).toBe(true);
    expect(isTrustedOrigin('http://localhost:5173')).toBe(true);
    expect(isTrustedOrigin('https://evil-attacker.example')).toBe(false);

    const app = createApp();
    const blockedRes = await app.request('/api/health', {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    expect(blockedRes.headers.get('access-control-allow-origin')).toBeNull();

    const allowedRes = await app.request('/api/health', {
      headers: { Origin: 'https://kanakpos.resonance.org.in' },
    });
    expect(allowedRes.headers.get('access-control-allow-origin')).toBe('https://kanakpos.resonance.org.in');

    const publicRes = await app.request('/api/public/receipts/invalidtoken123456789012', {
      headers: { Origin: 'https://third-party-qr.example' },
    });
    expect(publicRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(publicRes.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('SEC-005: redacts cashierJoinCode for CASHIER role while preserving it for OWNER', () => {
    const sampleRestaurant = {
      id: 'rest-1',
      name: 'Spice Villa',
      cashierJoinCode: 'KNK-AB12CD',
      cashierJoinEnabled: true,
    };

    expect(sanitizeRestaurantForRole(sampleRestaurant, 'OWNER')).toEqual(sampleRestaurant);
    expect(sanitizeRestaurantForRole(sampleRestaurant, 'CASHIER')).toEqual({
      id: 'rest-1',
      name: 'Spice Villa',
      cashierJoinCode: null,
      cashierJoinEnabled: false,
    });
  });

  it('SEC-006: verifies magic bytes for PNG/JPEG/WebP uploads and enforces safe logo/item URLs', () => {
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const validWebp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const spoofedHtml = new TextEncoder().encode('<script>alert(1)</script>');

    expect(detectImageMimeTypeFromBytes(validPng)).toBe('image/png');
    expect(detectImageMimeTypeFromBytes(validJpeg)).toBe('image/jpeg');
    expect(detectImageMimeTypeFromBytes(validWebp)).toBe('image/webp');
    expect(detectImageMimeTypeFromBytes(spoofedHtml)).toBeNull();

    expect(isSafeAssetOrHttpsUrl('/api/assets/logo/123e4567-e89b-12d3-a456-426614174000/123e4567-e89b-12d3-a456-426614174001.png')).toBe(true);
    expect(isSafeAssetOrHttpsUrl('https://cdn.example.com/menu/dosa.webp')).toBe(true);
    expect(isSafeAssetOrHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeAssetOrHttpsUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeAssetOrHttpsUrl('http://insecure.example/img.png')).toBe(false);
  });

  it('SEC-007: enforces sliding window rate limit thresholds', () => {
    clearRateLimitBuckets();
    const key = 'test:ip-1';
    expect(checkRateLimit({ key, maxRequests: 2, windowMs: 10_000, now: 1000 }).allowed).toBe(true);
    expect(checkRateLimit({ key, maxRequests: 2, windowMs: 10_000, now: 1500 }).allowed).toBe(true);
    const blocked = checkRateLimit({ key, maxRequests: 2, windowMs: 10_000, now: 2000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    // Resets after window expiry
    expect(checkRateLimit({ key, maxRequests: 2, windowMs: 10_000, now: 12_000 }).allowed).toBe(true);
  });

  it('SEC-010: validates print status errorDetails length, cashier-code toggles, and menu availability', () => {
    expect(
      updatePrintJobStatusSchema.safeParse({ status: 'FAILED', errorDetails: 'x'.repeat(401) }).success
    ).toBe(false);
    expect(
      updatePrintJobStatusSchema.safeParse({ status: 'PRINTED', errorDetails: null }).success
    ).toBe(true);
    expect(cashierCodeActionSchema.safeParse({ enabled: 'yes' }).success).toBe(false);
    expect(cashierCodeActionSchema.safeParse({ enabled: true, regenerate: false }).success).toBe(true);
    expect(menuItemAvailabilitySchema.safeParse({ isAvailable: false }).success).toBe(true);
    expect(menuItemAvailabilitySchema.safeParse({}).success).toBe(false);
  });

  it('SEC-012: rejects protocol-relative and backslash open redirects', () => {
    expect(getSafeNextPath('/pricing')).toBe('/pricing');
    expect(getSafeNextPath('/dashboard?tab=1')).toBe('/dashboard?tab=1');
    expect(getSafeNextPath('//evil.example')).toBeNull();
    expect(getSafeNextPath('/\\evil.example')).toBeNull();
    expect(getSafeNextPath('https://evil.example')).toBeNull();
  });
});
