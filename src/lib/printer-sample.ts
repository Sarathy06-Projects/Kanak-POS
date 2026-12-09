import type { Bill, BillItem, Restaurant } from './types';

export function buildSampleReceipt(restaurant: Restaurant): { bill: Bill; items: BillItem[] } {
  const nowIso = new Date().toISOString();
  const bill: Bill = {
    id: 'test-bill',
    restaurantId: restaurant.id,
    billNumber: `${restaurant.billPrefix || 'BILL'}-TEST`,
    status: 'FINALIZED',
    idempotencyKey: null,
    subtotalPaise: 33000,
    discountType: 'NONE',
    discountValueBps: 0,
    discountPaise: 0,
    taxablePaise: 33000,
    taxPaise: 1650,
    cgstPaise: 825,
    sgstPaise: 825,
    roundOffPaise: 0,
    totalPaise: 34650,
    taxModeSnapshot: restaurant.taxMode,
    taxLabelSnapshot: restaurant.taxLabel,
    taxRateBpsSnapshot: restaurant.taxRateBps,
    splitGstSnapshot: restaurant.splitGst,
    currency: restaurant.currency,
    paymentMethod: 'UPI',
    customerName: 'Sample Guest',
    billNote: null,
    createdByUserId: 'test',
    createdByName: 'Counter Staff',
    finalizedAt: nowIso,
    cancelledAt: null,
    cancelledByUserId: null,
    cancelledByName: null,
    cancellationReason: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const items: BillItem[] = [
    {
      id: 't1',
      restaurantId: restaurant.id,
      billId: 'test-bill',
      menuItemId: null,
      itemNameSnapshot: 'Masala Dosa',
      unitPricePaiseSnapshot: 18000,
      quantity: 1,
      taxTreatmentSnapshot: 'GST 5%',
      lineTotalPaise: 18000,
      createdAt: nowIso,
    },
    {
      id: 't2',
      restaurantId: restaurant.id,
      billId: 'test-bill',
      menuItemId: null,
      itemNameSnapshot: 'Filter Coffee',
      unitPricePaiseSnapshot: 7500,
      quantity: 2,
      taxTreatmentSnapshot: 'GST 5%',
      lineTotalPaise: 15000,
      createdAt: nowIso,
    },
  ];

  return { bill, items };
}
