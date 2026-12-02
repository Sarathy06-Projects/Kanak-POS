import 'dotenv/config';
import crypto from 'node:crypto';
import { Pool } from '@neondatabase/serverless';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../server/app';

interface TestUser {
  id: string;
  email: string;
  token: string;
}

const createdUserIds: string[] = [];
const createdUserEmails: string[] = [];
const createdRestaurantIds: string[] = [];

async function fetchWithRetry(url: string, init: RequestInit, retries = 3): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < retries; i++) {
    try {
      return await fetch(url, init);
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr;
}

async function signUpTestUser(name: string): Promise<TestUser> {
  const authBase = process.env.NEON_AUTH_BASE_URL!.replace(/\/+$/, '');
  const email = `test.${crypto.randomBytes(6).toString('hex')}@restaurantos.local`;
  const password = `TestPass!${crypto.randomBytes(6).toString('hex')}`;

  const res = await fetchWithRetry(`${authBase}/sign-up/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ name, email, password }),
  });

  if (!res.ok) {
    throw new Error(`Sign-up failed (${res.status}): ${await res.text()}`);
  }

  const signupData = (await res.json()) as { user?: { id: string; emailVerified?: boolean } };
  if (!signupData.user?.id) {
    throw new Error('Neon Auth sign-up response missing user id');
  }
  createdUserIds.push(signupData.user.id);
  createdUserEmails.push(email);

  let cookies = res.headers.getSetCookie
    ? res.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ')
    : '';

  // When email verification is required at sign-up on Neon Auth, confirm the
  // ephemeral @restaurantos.local test account and sign in to obtain a real JWT.
  if (!cookies) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL! });
    try {
      await pool.query(`UPDATE neon_auth.user SET "emailVerified" = true WHERE id = $1::uuid`, [
        signupData.user.id,
      ]);
    } finally {
      await pool.end();
    }

    const signInRes = await fetchWithRetry(`${authBase}/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email, password }),
    });
    if (!signInRes.ok) {
      throw new Error(`Sign-in after test verification failed (${signInRes.status}): ${await signInRes.text()}`);
    }
    cookies = signInRes.headers.getSetCookie
      ? signInRes.headers
          .getSetCookie()
          .map((c) => c.split(';')[0])
          .join('; ')
      : '';
  }

  const sessRes = await fetchWithRetry(`${authBase}/get-session`, {
    headers: { Origin: 'http://localhost:5173', Cookie: cookies },
  });
  const jwt = sessRes.headers.get('set-auth-jwt');
  if (!jwt) {
    throw new Error('Neon Auth did not return set-auth-jwt header on /get-session');
  }

  return { id: signupData.user.id, email, token: jwt };
}

async function apiReq(
  path: string,
  token: string,
  options: { method?: string; tenantId?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (options.tenantId) headers['X-Tenant-Id'] = options.tenantId;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await app.request(`/api${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, data: json as any };
}

describe('RestaurantOS Multi-Tenant API + Neon RLS + Billing Integration', () => {
  let ownerA: TestUser;
  let ownerB: TestUser;
  let cashierA: TestUser;
  let tenantAId: string;
  let tenantBId: string;
  let catAId: string;
  let itemA1Id: string;
  let itemA2UnavailableId: string;
  let catBId: string;
  let itemB1Id: string;
  let finalizedBillAId: string;

  beforeAll(async () => {
    ownerA = await signUpTestUser('Owner A');
    ownerB = await signUpTestUser('Owner B');
    cashierA = await signUpTestUser('Cashier A');
  }, 30_000);

  afterAll(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL! });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `ALTER TABLE public.bill_items DISABLE TRIGGER trg_bill_items_immutability;
         ALTER TABLE public.bills DISABLE TRIGGER trg_bills_immutability;`
      );
      if (createdUserIds.length > 0) {
        await client.query(
          `DELETE FROM public.whatsapp_webhook_events WHERE restaurant_id IN (
            SELECT restaurant_id FROM public.tenant_memberships WHERE user_id = ANY($1::uuid[])
          )`,
          [createdUserIds]
        );
        await client.query(
          `DELETE FROM public.restaurants WHERE id IN (
            SELECT restaurant_id FROM public.tenant_memberships WHERE user_id = ANY($1::uuid[])
          )`,
          [createdUserIds]
        );
      }
      if (createdRestaurantIds.length > 0) {
        await client.query(`DELETE FROM public.restaurants WHERE id = ANY($1::uuid[])`, [
          createdRestaurantIds,
        ]);
      }
      if (createdUserIds.length > 0) {
        await client.query(`DELETE FROM neon_auth.user WHERE id = ANY($1::uuid[])`, [
          createdUserIds,
        ]);
      }
      if (createdUserEmails.length > 0) {
        const otpIdentifiers = createdUserEmails.map((em) => `email-verification-otp-${em}`);
        await client.query(`DELETE FROM neon_auth.verification WHERE identifier = ANY($1::text[])`, [
          otpIdentifiers,
        ]);
      }
      await client.query(
        `ALTER TABLE public.bills ENABLE TRIGGER trg_bills_immutability;
         ALTER TABLE public.bill_items ENABLE TRIGGER trg_bill_items_immutability;`
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
      await pool.end();
    }
  }, 30_000);

  it('rejects unauthenticated and forged JWT requests', async () => {
    const noAuth = await app.request('/api/me');
    expect(noAuth.status).toBe(401);

    const forged = await apiReq('/me', 'eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiIxMjMifQ.fake');
    expect(forged.status).toBe(401);
  });

  it('onboards two isolated restaurant tenants with menus', async () => {
    const resA = await apiReq('/restaurants', ownerA.token, {
      method: 'POST',
      body: {
        name: 'Aroma South Indian',
        gstin: '29ABCDE1234F1Z5',
        taxMode: 'EXCLUSIVE',
        taxRatePercent: '5',
        splitGst: true,
        maxDiscountPercent: '20',
      },
    });
    expect(resA.status).toBe(201);
    tenantAId = resA.data.restaurant.id;
    createdRestaurantIds.push(tenantAId);

    const resB = await apiReq('/restaurants', ownerB.token, {
      method: 'POST',
      body: {
        name: 'Bombay Grill',
        taxMode: 'INCLUSIVE',
        taxRatePercent: '5',
        splitGst: true,
      },
    });
    expect(resB.status).toBe(201);
    tenantBId = resB.data.restaurant.id;
    createdRestaurantIds.push(tenantBId);

    // Add category & items to Tenant A
    const cA = await apiReq('/categories', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { name: 'Tiffins' },
    });
    expect(cA.status).toBe(201);
    catAId = cA.data.category.id;

    const iA1 = await apiReq('/menu-items', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { categoryId: catAId, name: 'Ghee Roast Dosa', price: '120.00', isAvailable: true },
    });
    expect(iA1.status).toBe(201);
    itemA1Id = iA1.data.item.id;

    const iA2 = await apiReq('/menu-items', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { categoryId: catAId, name: 'Sold Out Halwa', price: '80.00', isAvailable: false },
    });
    expect(iA2.status).toBe(201);
    itemA2UnavailableId = iA2.data.item.id;

    // Add category & item to Tenant B
    const cB = await apiReq('/categories', ownerB.token, {
      method: 'POST',
      tenantId: tenantBId,
      body: { name: 'Mains' },
    });
    expect(cB.status).toBe(201);
    catBId = cB.data.category.id;

    const iB1 = await apiReq('/menu-items', ownerB.token, {
      method: 'POST',
      tenantId: tenantBId,
      body: { categoryId: catBId, name: 'Pav Bhaji', price: '150.00', isAvailable: true },
    });
    expect(iB1.status).toBe(201);
    itemB1Id = iB1.data.item.id;
  });

  it('enforces multi-tenant isolation at both API and Postgres RLS levels', async () => {
    // Owner A attempting to access Tenant B via X-Tenant-Id must be rejected 403
    const crossHeader = await apiReq('/menu', ownerA.token, { tenantId: tenantBId });
    expect(crossHeader.status).toBe(403);

    // Owner A querying menu only sees Tenant A items
    const menuA = await apiReq('/menu', ownerA.token, { tenantId: tenantAId });
    expect(menuA.status).toBe(200);
    expect(menuA.data.items.some((i: any) => i.id === itemB1Id)).toBe(false);

    // Direct PostgreSQL RLS test via restricted restaurantos_app role
    const appPool = new Pool({ connectionString: process.env.DATABASE_AUTHENTICATED_URL! });
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.current_role', 'OWNER', true)`,
        [tenantAId]
      );
      const visibleRestaurants = await client.query(`SELECT id FROM public.restaurants`);
      expect(visibleRestaurants.rows.map((r) => r.id)).toEqual([tenantAId]);

      const visibleItems = await client.query(`SELECT id FROM public.menu_items`);
      expect(visibleItems.rows.some((r) => r.id === itemB1Id)).toBe(false);

      // Attempting to insert a category for Tenant B while scoped to Tenant A must fail RLS check
      await expect(
        client.query(
          `INSERT INTO public.categories (restaurant_id, name) VALUES ($1, 'Hack Category')`,
          [tenantBId]
        )
      ).rejects.toThrow();

      await client.query('ROLLBACK');
    } finally {
      client.release();
      await appPool.end();
    }
  });

  it('rejects unavailable items, computes totals on server, and preserves idempotency', async () => {
    // Unavailable item must be rejected
    const unavail = await apiReq('/bills', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        action: 'FINALIZE',
        idempotencyKey: crypto.randomUUID(),
        items: [{ menuItemId: itemA2UnavailableId, quantity: 1 }],
        discount: { type: 'NONE' },
        paymentMethod: 'CASH',
      },
    });
    expect(unavail.status).toBe(409);

    // Discount above 20% limit must be rejected
    const badDisc = await apiReq('/bills', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        action: 'FINALIZE',
        idempotencyKey: crypto.randomUUID(),
        items: [{ menuItemId: itemA1Id, quantity: 1 }],
        discount: { type: 'PERCENT', percent: '30' },
        paymentMethod: 'CASH',
      },
    });
    expect(badDisc.status).toBe(400);

    // Valid bill finalization with idempotency key
    const idemKey = crypto.randomUUID();
    const first = await apiReq('/bills', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        action: 'FINALIZE',
        idempotencyKey: idemKey,
        items: [{ menuItemId: itemA1Id, quantity: 2 }], // 2 * 120.00 = 240.00
        discount: { type: 'PERCENT', percent: '10' }, // -24.00 => 216.00 taxable + 5% (10.80) = 226.80
        paymentMethod: 'UPI',
        customerName: 'Ananya',
      },
    });
    expect(first.status).toBe(201);
    expect(first.data.bill.billNumber).toBe('INV-0001');
    expect(first.data.bill.subtotalPaise).toBe(24000);
    expect(first.data.bill.discountPaise).toBe(2400);
    expect(first.data.bill.taxablePaise).toBe(21600);
    expect(first.data.bill.taxPaise).toBe(1080);
    expect(first.data.bill.cgstPaise).toBe(540);
    expect(first.data.bill.sgstPaise).toBe(540);
    expect(first.data.bill.totalPaise).toBe(22680);
    finalizedBillAId = first.data.bill.id;

    // Retry with same idempotencyKey must replay without allocating INV-0002
    const replay = await apiReq('/bills', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        action: 'FINALIZE',
        idempotencyKey: idemKey,
        items: [{ menuItemId: itemA1Id, quantity: 2 }],
        discount: { type: 'PERCENT', percent: '10' },
        paymentMethod: 'UPI',
      },
    });
    expect(replay.status).toBe(200);
    expect(replay.data.idempotentReplay).toBe(true);
    expect(replay.data.bill.id).toBe(finalizedBillAId);
    expect(replay.data.bill.billNumber).toBe('INV-0001');
  });

  it('allocates concurrency-safe unique bill numbers across parallel checkouts', async () => {
    const parallel = await Promise.all(
      Array.from({ length: 5 }, () =>
        apiReq('/bills', ownerA.token, {
          method: 'POST',
          tenantId: tenantAId,
          body: {
            action: 'FINALIZE',
            idempotencyKey: crypto.randomUUID(),
            items: [{ menuItemId: itemA1Id, quantity: 1 }],
            discount: { type: 'NONE' },
            paymentMethod: 'CASH',
          },
        })
      )
    );

    for (const res of parallel) {
      expect(res.status).toBe(201);
    }
    const numbers = parallel.map((r) => r.data.bill.billNumber).sort();
    expect(numbers).toEqual(['INV-0002', 'INV-0003', 'INV-0004', 'INV-0005', 'INV-0006']);
  });

  it('preserves historical snapshots when menu items are edited or deleted, and enforces immutability', async () => {
    // Update menu item price & name
    const editRes = await apiReq(`/menu-items/${itemA1Id}`, ownerA.token, {
      method: 'PUT',
      tenantId: tenantAId,
      body: {
        categoryId: catAId,
        name: 'Special Ghee Roast',
        price: '180.00',
        isAvailable: true,
      },
    });
    expect(editRes.status).toBe(200);

    // Historical bill INV-0001 must keep original snapshot name & price (120.00)
    const billDetail = await apiReq(`/bills/${finalizedBillAId}`, ownerA.token, {
      tenantId: tenantAId,
    });
    expect(billDetail.status).toBe(200);
    expect(billDetail.data.items[0].itemNameSnapshot).toBe('Ghee Roast Dosa');
    expect(billDetail.data.items[0].unitPricePaiseSnapshot).toBe(12000);
    // While header shows restaurant info
    expect(billDetail.data.restaurant.name).toBe('Aroma South Indian');

    // Reprint records PrintJob without creating a second bill
    const reprint = await apiReq('/prints', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        billId: finalizedBillAId,
        jobType: 'REPRINT',
        printerRoute: 'BROWSER',
        paperWidth: '80mm',
        status: 'PRINTED',
      },
    });
    expect(reprint.status).toBe(201);

    // Direct SQL attempt to silently edit a finalized bill must be blocked by Postgres trigger
    const appPool = new Pool({ connectionString: process.env.DATABASE_AUTHENTICATED_URL! });
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.current_role', 'OWNER', true)`,
        [tenantAId]
      );
      await expect(
        client.query(`UPDATE public.bills SET total_paise = 100 WHERE id = $1`, [finalizedBillAId])
      ).rejects.toThrow(/immutable/i);
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await appPool.end();
    }
  });

  it('enforces Owner vs Cashier permissions and traceable bill cancellation', async () => {
    // Enable join code on Tenant A
    const codeRes = await apiReq('/restaurant/cashier-code', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { enabled: true },
    });
    expect(codeRes.status).toBe(200);
    const joinCode = codeRes.data.restaurant.cashierJoinCode;

    // Cashier joins Tenant A
    const joinRes = await apiReq('/restaurants/join', cashierA.token, {
      method: 'POST',
      body: { joinCode, displayName: 'Counter Cashier 1' },
    });
    expect(joinRes.status).toBe(201);

    // Cashier CAN create/finalize a bill
    const cashierBill = await apiReq('/bills', cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        action: 'FINALIZE',
        idempotencyKey: crypto.randomUUID(),
        items: [{ menuItemId: itemA1Id, quantity: 1 }],
        discount: { type: 'NONE' },
        paymentMethod: 'CASH',
      },
    });
    expect(cashierBill.status).toBe(201);
    expect(cashierBill.data.bill.billNumber).toBe('INV-0007');

    // Cashier CANNOT edit menu or cancel bills
    const cashierEditMenu = await apiReq('/categories', cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { name: 'Unauthorized Cat' },
    });
    expect(cashierEditMenu.status).toBe(403);

    const cashierCancel = await apiReq(`/bills/${finalizedBillAId}/cancel`, cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { reason: 'Trying as cashier' },
    });
    expect(cashierCancel.status).toBe(403);

    // Owner CAN cancel finalized bill with reason
    const ownerCancel = await apiReq(`/bills/${finalizedBillAId}/cancel`, ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { reason: 'Customer cancelled order' },
    });
    expect(ownerCancel.status).toBe(200);
    expect(ownerCancel.data.bill.status).toBe('CANCELLED');
    expect(ownerCancel.data.bill.cancellationReason).toBe('Customer cancelled order');
  });

  it('prevents duplicate subscriptions, computes 18% GST on server, and enforces Owner-only plan changes', async () => {
    const subKey = crypto.randomUUID();

    // Cashier cannot subscribe
    const cashierSub = await apiReq('/subscriptions', cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { planCode: 'BASIC', billingPeriod: 'MONTHLY', idempotencyKey: subKey },
    });
    expect(cashierSub.status).toBe(403);

    // Owner subscribes to Kanak Basic (Monthly): ₹399 + 18% GST = ₹470.82
    const sub1 = await apiReq('/subscriptions', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { planCode: 'BASIC', billingPeriod: 'MONTHLY', idempotencyKey: subKey },
    });
    expect(sub1.status).toBe(201);
    expect(sub1.data.subscription.basePricePaise).toBe(39900);
    expect(sub1.data.subscription.gstPaise).toBe(7182);
    expect(sub1.data.subscription.totalPayablePaise).toBe(47082);

    // Same idempotencyKey replays without creating duplicate
    const replay = await apiReq('/subscriptions', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { planCode: 'BASIC', billingPeriod: 'MONTHLY', idempotencyKey: subKey },
    });
    expect(replay.status).toBe(200);
    expect(replay.data.idempotentReplay).toBe(true);

    // Distinct idempotencyKey for exact same active plan+period must be blocked (409)
    const dupSamePlan = await apiReq('/subscriptions', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        planCode: 'BASIC',
        billingPeriod: 'MONTHLY',
        idempotencyKey: crypto.randomUUID(),
      },
    });
    expect(dupSamePlan.status).toBe(409);

    // Upgrading to Kanak Growth (Yearly): ₹5,990 + 18% GST = ₹7,068.20
    const upgrade = await apiReq('/subscriptions', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        planCode: 'GROWTH',
        billingPeriod: 'YEARLY',
        idempotencyKey: crypto.randomUUID(),
      },
    });
    expect(upgrade.status).toBe(201);
    expect(upgrade.data.subscription.basePricePaise).toBe(599000);
    expect(upgrade.data.subscription.gstPaise).toBe(107820);
    expect(upgrade.data.subscription.totalPayablePaise).toBe(706820);

    // Tenant B still has zero subscriptions (RLS isolation)
    const tenantBSub = await apiReq('/subscriptions/current', ownerB.token, {
      tenantId: tenantBId,
    });
    expect(tenantBSub.status).toBe(200);
    expect(tenantBSub.data.activeSubscription).toBeNull();
  });

  it('enforces multi-tenant WhatsApp connection, idempotent receipt send, webhook status, and disconnect resilience', async () => {
    // 1. Cashier cannot initiate Embedded Signup connect or disconnect
    const cashierSession = await apiReq('/whatsapp/connect/session', cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {},
    });
    expect(cashierSession.status).toBe(403);

    // 2. Owner initiates Embedded Signup state & connects sandbox account cleanly (no raw token input)
    const ownerSession = await apiReq('/whatsapp/connect/session', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {},
    });
    expect(ownerSession.status).toBe(200);
    expect(typeof ownerSession.data.state).toBe('string');

    // Cross-tenant state replay must fail
    const crossTenantBind = await apiReq('/whatsapp/callback', ownerB.token, {
      method: 'POST',
      tenantId: tenantBId,
      body: {
        state: ownerSession.data.state,
        mode: 'SANDBOX',
        displayNumber: '9876500000',
      },
    });
    expect(crossTenantBind.status).toBe(403);

    const ownerBind = await apiReq('/whatsapp/callback', ownerA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        state: ownerSession.data.state,
        mode: 'SANDBOX',
        businessDisplayName: 'Aroma Official WA',
        displayNumber: '9876543210',
      },
    });
    expect(ownerBind.status).toBe(200);
    expect(ownerBind.data.connected).toBe(true);
    expect(ownerBind.data.activeNumber.maskedNumber).toBe('+91 ******3210');
    expect(JSON.stringify(ownerBind.data)).not.toContain('sandbox_token_');
    expect(JSON.stringify(ownerBind.data)).not.toContain('encryptedAccessToken');

    // 3. Tenant B remains completely isolated
    const tenantBStatus = await apiReq('/whatsapp/status', ownerB.token, {
      tenantId: tenantBId,
    });
    expect(tenantBStatus.status).toBe(200);
    expect(tenantBStatus.data.connected).toBe(false);
    expect(tenantBStatus.data.recentMessages).toHaveLength(0);

    // 4. Create finalized bill under Tenant A & send WhatsApp digital receipt as Cashier
    const freshBill = await apiReq('/bills', cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: {
        action: 'FINALIZE',
        idempotencyKey: `bill-wa-${crypto.randomUUID()}`,
        items: [{ menuItemId: itemA1Id, quantity: 2 }],
        discount: { type: 'NONE' },
        paymentMethod: 'UPI',
      },
    });
    expect(freshBill.status).toBe(201);
    const waBillId = freshBill.data.bill.id as string;

    // Without customer consent, reject cleanly
    const noConsent = await apiReq(`/bills/${waBillId}/whatsapp-receipt`, cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { phone: '9876511111', consent: false },
    });
    expect(noConsent.status).toBe(400);

    const msgIdemKey = crypto.randomUUID();
    const sentRes = await apiReq(`/bills/${waBillId}/whatsapp-receipt`, cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { phone: '9876511111', consent: true, idempotencyKey: msgIdemKey },
    });
    expect(sentRes.status).toBe(201);
    expect(sentRes.data.message.status).toBe('SENT');
    expect(sentRes.data.message.recipientPhoneMasked).toBe('+91 ******1111');
    const metaMessageId = sentRes.data.message.metaMessageId as string;
    const receiptUrl = sentRes.data.message.receiptUrl as string;
    const receiptToken = receiptUrl.split('/r/')[1];
    expect(receiptToken).toBeTruthy();

    // Idempotent retry returns same record without double counting usage
    const sentReplay = await apiReq(`/bills/${waBillId}/whatsapp-receipt`, cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { phone: '9876511111', consent: true, idempotencyKey: msgIdemKey },
    });
    expect(sentReplay.status).toBe(200);
    expect(sentReplay.data.idempotentReplay).toBe(true);

    // Cross-tenant attempt against Tenant A's bill fails
    const crossBillSend = await apiReq(`/bills/${waBillId}/whatsapp-receipt`, ownerB.token, {
      method: 'POST',
      tenantId: tenantBId,
      body: { phone: '9876511111', consent: true },
    });
    expect(crossBillSend.status).toBe(404);

    // 5. Public digital receipt lookup returns customer-safe snapshot (no tenant/bill IDs) & rejects forged token
    const pubValid = await app.request(`/api/public/receipts/${receiptToken}`);
    expect(pubValid.status).toBe(200);
    const pubJson = (await pubValid.json()) as { receipt: Record<string, unknown> };
    expect(pubJson.receipt.billNumber).toBe(freshBill.data.bill.billNumber);
    expect(pubJson.receipt.restaurantId).toBeUndefined();
    expect(pubJson.receipt.id).toBeUndefined();

    const pubInvalid = await app.request('/api/public/receipts/forged_invalid_token_1234567890');
    expect(pubInvalid.status).toBe(404);

    // 6. Meta webhook signature verification & deduplicated delivery status transition
    process.env.META_APP_SECRET = 'vitest_meta_webhook_secret';
    const webhookBody = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_test',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: ownerBind.data.activeNumber.phoneNumberId },
                statuses: [
                  {
                    id: metaMessageId,
                    status: 'delivered',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    recipient_id: '919876511111',
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    const badWebhook = await app.request('/api/integrations/whatsapp/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) },
      body: webhookBody,
    });
    expect(badWebhook.status).toBe(401);

    const sig = `sha256=${crypto
      .createHmac('sha256', process.env.META_APP_SECRET)
      .update(webhookBody)
      .digest('hex')}`;

    const goodWebhook = await app.request('/api/integrations/whatsapp/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body: webhookBody,
    });
    expect(goodWebhook.status).toBe(200);

    // Repeat duplicate webhook is safely deduplicated
    const dupWebhook = await app.request('/api/integrations/whatsapp/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body: webhookBody,
    });
    expect(dupWebhook.status).toBe(200);

    const statusAfterWebhook = await apiReq(`/bills/${waBillId}/message-status`, cashierA.token, {
      tenantId: tenantAId,
    });
    expect(statusAfterWebhook.status).toBe(200);
    expect(statusAfterWebhook.data.latestStatus).toBe('DELIVERED');

    // Usage count remained 1 despite idempotent send replay & duplicate webhooks
    const ownerWaAfter = await apiReq('/whatsapp/status', ownerA.token, { tenantId: tenantAId });
    expect(ownerWaAfter.status).toBe(200);
    expect(ownerWaAfter.data.usage.sentCount).toBe(1);

    // 7. Disconnecting stops new sends while keeping finalized bills and audit history intact (WA-09)
    const disconnRes = await apiReq('/whatsapp/connection', ownerA.token, {
      method: 'DELETE',
      tenantId: tenantAId,
    });
    expect(disconnRes.status).toBe(200);

    const sendAfterDisconnect = await apiReq(`/bills/${waBillId}/whatsapp-receipt`, cashierA.token, {
      method: 'POST',
      tenantId: tenantAId,
      body: { phone: '9876511111', consent: true },
    });
    expect(sendAfterDisconnect.status).toBe(409);

    const billStillIntact = await apiReq(`/bills/${waBillId}`, cashierA.token, {
      tenantId: tenantAId,
    });
    expect(billStillIntact.status).toBe(200);
    expect(billStillIntact.data.bill.status).toBe('FINALIZED');
  }, 60_000);
});
