import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import {
  clearAllTenantCaches,
  fetchWithTenantCache,
  invalidateTenantCache,
  peekTenantCache,
} from '../src/lib/tenant-cache';
import { computeCartPreview, formatDateTimeInTz, formatMoney } from '../src/lib/currency';

describe('Performance & tenant-aware cache guarantees', () => {
  it('isolates cached tenant data strictly by tenantId and invalidates cleanly', async () => {
    clearAllTenantCaches();
    let callsA = 0;
    let callsB = 0;

    const dataA = await fetchWithTenantCache('tenant-A', 'menu', 60_000, async () => {
      callsA += 1;
      return { items: ['Masala Dosa'] };
    });
    expect(dataA.items).toEqual(['Masala Dosa']);
    expect(callsA).toBe(1);

    // Hit cache for Tenant A
    const cachedA = await fetchWithTenantCache('tenant-A', 'menu', 60_000, async () => {
      callsA += 1;
      return { items: ['Should Not Fetch'] };
    });
    expect(cachedA.items).toEqual(['Masala Dosa']);
    expect(callsA).toBe(1);

    // Tenant B must NEVER receive Tenant A's cached menu
    const dataB = await fetchWithTenantCache('tenant-B', 'menu', 60_000, async () => {
      callsB += 1;
      return { items: ['Pav Bhaji'] };
    });
    expect(dataB.items).toEqual(['Pav Bhaji']);
    expect(callsB).toBe(1);

    // Invalidation clears only targeted resource for Tenant A
    invalidateTenantCache('tenant-A', 'menu');
    expect(peekTenantCache('tenant-A', 'menu')).toBeNull();
    expect(peekTenantCache('tenant-B', 'menu')).not.toBeNull();

    clearAllTenantCaches();
    expect(peekTenantCache('tenant-B', 'menu')).toBeNull();
  });

  it('deduplicates concurrent in-flight reads per tenant', async () => {
    clearAllTenantCaches();
    let calls = 0;
    const [r1, r2] = await Promise.all([
      fetchWithTenantCache('tenant-A', 'dashboard', 30_000, async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return { todayBillCount: 12 };
      }),
      fetchWithTenantCache('tenant-A', 'dashboard', 30_000, async () => {
        calls += 1;
        return { todayBillCount: 99 };
      }),
    ]);

    expect(calls).toBe(1);
    expect(r1.todayBillCount).toBe(12);
    expect(r2.todayBillCount).toBe(12);
  });

  it('formats 2,000 currency/date values and computes 50-line cart preview rapidly', () => {
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) {
      expect(formatMoney(12500 + i, 'INR')).toContain('₹');
      expect(formatDateTimeInTz('2026-12-03T14:00:00.000Z', 'Asia/Kolkata')).toContain('2026');
    }
    const formatMs = performance.now() - t0;
    expect(formatMs).toBeLessThan(200);

    const lines = Array.from({ length: 50 }, (_, i) => ({
      menuItemId: `item-${i}`,
      name: `Dish ${i}`,
      unitPricePaise: 12000,
      quantity: 2,
      lineTotalPaise: 24000,
    }));
    const t1 = performance.now();
    const totals = computeCartPreview(lines, 'PERCENT', '10', {
      taxMode: 'EXCLUSIVE',
      taxRateBps: 500,
      splitGst: true,
      maxDiscountPercentBps: 2500,
      roundToNearestRupee: false,
    });
    expect(performance.now() - t1).toBeLessThan(20);
    expect(totals.subtotalPaise).toBe(1_200_000);
    expect(totals.discountPaise).toBe(120_000);
    expect(totals.taxablePaise).toBe(1_080_000);
    expect(totals.taxPaise).toBe(54_000);
    expect(totals.totalPaise).toBe(1_134_000);
  });
});
