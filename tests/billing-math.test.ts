import { describe, expect, it } from 'vitest';
import {
  computeBillTotals,
  parseDecimalToPaise,
  parsePercentToBps,
  type TaxConfig,
} from '../server/lib/billing-math';
import { computeSubscriptionQuote, KANAK_PLANS } from '../server/lib/pricing';

const exclusiveGst5: TaxConfig = {
  taxMode: 'EXCLUSIVE',
  taxLabel: 'GST',
  taxRateBps: 500,
  splitGst: true,
  maxDiscountPercentBps: 2500,
  roundToNearestRupee: false,
};

const inclusiveGst5: TaxConfig = {
  taxMode: 'INCLUSIVE',
  taxLabel: 'GST',
  taxRateBps: 500,
  splitGst: true,
  maxDiscountPercentBps: 5000,
  roundToNearestRupee: false,
};

describe('billing-math decimal-safe currency engine', () => {
  it('parses decimal rupees to exact integer paise without float error', () => {
    expect(parseDecimalToPaise('19.99')).toBe(1999);
    expect(parseDecimalToPaise('0.10') + parseDecimalToPaise('0.20')).toBe(30);
    expect(parseDecimalToPaise('250')).toBe(25000);
    expect(parsePercentToBps('2.5')).toBe(250);
    expect(parsePercentToBps('18')).toBe(1800);
  });

  it('computes exclusive GST split into CGST + SGST with exact odd-paisa conservation', () => {
    const res = computeBillTotals(
      [{ menuItemId: '1', name: 'Thali', unitPricePaise: 9900, quantity: 1 }],
      { type: 'NONE' },
      exclusiveGst5
    );
    expect(res.subtotalPaise).toBe(9900);
    expect(res.taxablePaise).toBe(9900);
    expect(res.taxPaise).toBe(495); // 5% of 99.00 = 4.95
    expect(res.cgstPaise + res.sgstPaise).toBe(495);
    expect(res.grandTotalPaise).toBe(10395);
  });

  it('back-calculates inclusive GST so taxable + tax equals payable total', () => {
    const res = computeBillTotals(
      [{ menuItemId: '1', name: 'Dosa', unitPricePaise: 10500, quantity: 1 }],
      { type: 'NONE' },
      inclusiveGst5
    );
    expect(res.grandTotalPaise).toBe(10500);
    expect(res.taxablePaise).toBe(10000);
    expect(res.taxPaise).toBe(500);
    expect(res.taxablePaise + res.taxPaise).toBe(res.grandTotalPaise);
  });

  it('applies percentage discount and rejects discounts over configured limit', () => {
    const ok = computeBillTotals(
      [{ menuItemId: '1', name: 'Biryani', unitPricePaise: 20000, quantity: 2 }],
      { type: 'PERCENT', valueBps: 1000 }, // 10%
      exclusiveGst5
    );
    expect(ok.subtotalPaise).toBe(40000);
    expect(ok.discountPaise).toBe(4000);
    expect(ok.taxablePaise).toBe(36000);
    expect(ok.taxPaise).toBe(1800);
    expect(ok.grandTotalPaise).toBe(37800);

    expect(() =>
      computeBillTotals(
        [{ menuItemId: '1', name: 'Biryani', unitPricePaise: 20000, quantity: 1 }],
        { type: 'PERCENT', valueBps: 3000 }, // exceeds 25% limit
        exclusiveGst5
      )
    ).toThrow(/exceeds configured limit/i);
  });

  it('supports optional nearest-rupee rounding with explicit roundOffPaise', () => {
    const res = computeBillTotals(
      [{ menuItemId: '1', name: 'Item', unitPricePaise: 9900, quantity: 1 }],
      { type: 'NONE' },
      { ...exclusiveGst5, roundToNearestRupee: true }
    );
    // 103.95 rounds up +0.05 to 104.00
    expect(res.roundOffPaise).toBe(5);
    expect(res.grandTotalPaise).toBe(10400);
  });

  it('uses listed Kanak POS subscription prices with no GST and 2-month yearly savings', () => {
    expect(KANAK_PLANS.BASIC.monthlyPricePaise * 12 - KANAK_PLANS.BASIC.yearlyPricePaise).toBe(79800);
    expect(KANAK_PLANS.GROWTH.monthlyPricePaise * 12 - KANAK_PLANS.GROWTH.yearlyPricePaise).toBe(119800);

    const basicMonthly = computeSubscriptionQuote('BASIC', 'MONTHLY');
    expect(basicMonthly.basePricePaise).toBe(39900);
    expect(basicMonthly.gstRateBps).toBe(0);
    expect(basicMonthly.gstPaise).toBe(0);
    expect(basicMonthly.totalPayablePaise).toBe(39900);

    const basicYearly = computeSubscriptionQuote('BASIC', 'YEARLY');
    expect(basicYearly.basePricePaise).toBe(399000);
    expect(basicYearly.gstRateBps).toBe(0);
    expect(basicYearly.gstPaise).toBe(0);
    expect(basicYearly.totalPayablePaise).toBe(399000);
    expect(basicYearly.yearlySavingsPaise).toBe(79800);

    const growthMonthly = computeSubscriptionQuote('GROWTH', 'MONTHLY');
    expect(growthMonthly.basePricePaise).toBe(59900);
    expect(growthMonthly.gstRateBps).toBe(0);
    expect(growthMonthly.gstPaise).toBe(0);
    expect(growthMonthly.totalPayablePaise).toBe(59900);

    const growthYearly = computeSubscriptionQuote('GROWTH', 'YEARLY');
    expect(growthYearly.basePricePaise).toBe(599000);
    expect(growthYearly.gstRateBps).toBe(0);
    expect(growthYearly.gstPaise).toBe(0);
    expect(growthYearly.totalPayablePaise).toBe(599000);
    expect(growthYearly.yearlySavingsPaise).toBe(119800);
  });

  it('computes IGST for inter-state supplies', () => {
    const res = computeBillTotals(
      [{ menuItemId: '1', name: 'Thali', unitPricePaise: 10000, quantity: 2 }],
      { type: 'NONE' },
      { ...exclusiveGst5, gstType: 'INTER' }
    );
    expect(res.gstType).toBe('INTER');
    expect(res.igstPaise).toBe(1000);
    expect(res.cgstPaise).toBe(0);
    expect(res.sgstPaise).toBe(0);
    expect(res.grandTotalPaise).toBe(21000);
  });

  it('computes item-level tax overrides, item discounts, bill discounts, and service charge without double-discounting', () => {
    const res = computeBillTotals(
      [
        {
          menuItemId: '1',
          name: 'Water Bottle',
          unitPricePaise: 2000,
          quantity: 1,
          taxModeOverride: 'NONE',
          taxRateBpsOverride: 0,
        },
        {
          menuItemId: '2',
          name: 'Paneer Tikka',
          unitPricePaise: 20000,
          quantity: 1,
          discount: { type: 'PERCENT', valueBps: 1000 }, // 10% = 2000 paise -> net 18000
          taxModeOverride: 'EXCLUSIVE',
          taxRateBpsOverride: 500, // 5% on 18000 = 900 paise
        },
      ],
      { type: 'NONE' },
      { ...exclusiveGst5, serviceChargeRateBps: 500 } // 5% on net (2000 + 18000 = 20000) = 1000
    );
    expect(res.subtotalPaise).toBe(22000);
    expect(res.itemDiscountPaise).toBe(2000);
    expect(res.taxablePaise).toBe(20000);
    expect(res.taxPaise).toBe(900);
    expect(res.serviceChargePaise).toBe(1000);
    expect(res.grandTotalPaise).toBe(21900);
  });
});
