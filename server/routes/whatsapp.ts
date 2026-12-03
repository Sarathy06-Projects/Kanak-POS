import crypto from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { getAdminDb, getAdminHttpDb } from '../db/client.js';
import { withTenantReadBatch, withTenantTx, type TenantContext } from '../db/rls.js';
import {
  auditLogs,
  bills,
  messageUsage,
  receiptLinks,
  restaurants,
  tenantSubscriptions,
  whatsappAccounts,
  whatsappCredentials,
  whatsappMessages,
  whatsappNumbers,
  whatsappTemplates,
  whatsappWebhookEvents,
} from '../db/schema.js';
import { type AppEnv, requireOwner, requireTenant } from '../lib/auth.js';
import { KANAK_PLANS, type PlanCode } from '../lib/pricing.js';
import { isTrustedOrigin } from '../lib/security.js';
import {
  parseUuidParam,
  sendWhatsappReceiptSchema,
  whatsappCallbackSchema,
  whatsappPreferencesSchema,
} from '../lib/validators.js';
import {
  decryptWhatsappToken,
  encryptWhatsappToken,
  generateReceiptToken,
  getEncryptionKeyVersion,
  hashReceiptToken,
  maskPhoneNumber,
  normalizePhoneToE164,
  signConnectState,
  verifyConnectState,
  verifyMetaWebhookSignature,
} from '../lib/whatsapp-crypto.js';

const DEFAULT_TEMPLATE_NAME = 'bill_receipt_utility';
const DEFAULT_TEMPLATE_BODY =
  'Your bill from {{1}}\nBill number: {{2}}\nTotal: {{3}}\nThank you for visiting. View your receipt: {{4}}';

const META_GRAPH_VERSION = process.env.META_GRAPH_API_VERSION?.trim() || 'v21.0';
const PUBLIC_RECEIPT_TTL_DAYS = 30;

function formatCurrencyForMessage(totalPaise: number, currency: string): string {
  const symbol = currency === 'INR' ? '₹' : `${currency} `;
  return `${symbol}${(totalPaise / 100).toFixed(2)}`;
}

function getBillingPeriodKey(timezone = 'Asia/Kolkata'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(new Date());
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    // fallback to UTC YYYY-MM
  }
  return new Date().toISOString().slice(0, 7);
}

function resolvePublicBaseUrl(requestUrl: string, originHeader?: string): string {
  const envUrl =
    process.env.WHATSAPP_PUBLIC_APP_URL?.trim() ||
    process.env.SITE_URL?.trim() ||
    process.env.VITE_SITE_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  if (originHeader && isTrustedOrigin(originHeader, requestUrl)) {
    return originHeader.replace(/\/+$/, '');
  }
  const u = new URL(requestUrl);
  return `${u.protocol}//${u.host}`;
}

function sanitizeMessageRecord(msg: typeof whatsappMessages.$inferSelect) {
  return {
    id: msg.id,
    billId: msg.billId,
    phoneNumberId: msg.phoneNumberId,
    recipientPhoneMasked: msg.recipientPhoneMasked,
    customerConsent: msg.customerConsent,
    consentCapturedAt: msg.consentCapturedAt,
    templateName: msg.templateName,
    metaMessageId: msg.metaMessageId,
    receiptUrl: msg.receiptUrl,
    status: msg.status,
    attempts: msg.attempts,
    maxAttempts: msg.maxAttempts,
    errorCode: msg.errorCode,
    errorMessage: msg.errorMessage,
    sentAt: msg.sentAt,
    deliveredAt: msg.deliveredAt,
    readAt: msg.readAt,
    createdAt: msg.createdAt,
    updatedAt: msg.updatedAt,
  };
}

function redactWebhookPayload(payload: Record<string, unknown>): Record<string, unknown> {
  try {
    const raw = JSON.stringify(payload, (key, value) => {
      if (
        (key === 'recipient_id' || key === 'wa_id' || key === 'display_phone_number' || key === 'from') &&
        typeof value === 'string'
      ) {
        return maskPhoneNumber(value);
      }
      if (key === 'access_token' || key === 'token') {
        return '[REDACTED]';
      }
      return value;
    });
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { redacted: true };
  }
}

async function dispatchTemplateViaMetaOrSandbox(params: {
  connectionMode: string;
  phoneNumberId: string;
  encryptedAccessToken: string;
  recipientE164: string;
  templateName: string;
  templateLanguage: string;
  restaurantName: string;
  billNumber: string;
  formattedTotal: string;
  receiptUrl: string;
}): Promise<
  | { ok: true; metaMessageId: string; providerMeta: Record<string, unknown> }
  | { ok: false; errorCode: string; errorMessage: string; retryable: boolean }
> {
  if (params.connectionMode === 'SANDBOX') {
    return {
      ok: true,
      metaMessageId: `wamid.sandbox.${crypto.randomUUID().replace(/-/g, '')}`,
      providerMeta: { mode: 'SANDBOX', simulated: true },
    };
  }

  let accessToken: string;
  try {
    accessToken = decryptWhatsappToken(params.encryptedAccessToken);
  } catch {
    return {
      ok: false,
      errorCode: 'CREDENTIAL_DECRYPT_FAILED',
      errorMessage: 'Unable to read WhatsApp credential. Reconnect WhatsApp Business in Settings.',
      retryable: false,
    };
  }

  const endpoint = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
    params.phoneNumberId
  )}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: params.recipientE164.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: params.templateName,
      language: { code: params.templateLanguage || 'en' },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: params.restaurantName },
            { type: 'text', text: params.billNumber },
            { type: 'text', text: params.formattedTotal },
            { type: 'text', text: params.receiptUrl },
          ],
        },
      ],
    },
  };

  const backoffMs = [0, 250, 750];
  let lastError: { ok: false; errorCode: string; errorMessage: string; retryable: boolean } = {
    ok: false,
    errorCode: 'META_NETWORK_ERROR',
    errorMessage: 'Temporary communication failure with Meta Cloud API',
    retryable: true,
  };

  for (let attempt = 0; attempt < backoffMs.length; attempt++) {
    if (backoffMs[attempt] > 0) {
      await new Promise((r) => setTimeout(r, backoffMs[attempt]));
    }
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const json = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string; message_status?: string }>;
        error?: { code?: number; message?: string; error_subcode?: number };
      };

      if (res.ok && json.messages?.[0]?.id) {
        return {
          ok: true,
          metaMessageId: json.messages[0].id,
          providerMeta: {
            mode: 'META_CLOUD',
            initialStatus: json.messages[0].message_status || 'accepted',
          },
        };
      }

      const codeNum = json.error?.code;
      const errCode = codeNum ? `META_${codeNum}` : `HTTP_${res.status}`;
      const errMessage = json.error?.message || `Meta Cloud API rejected request (${res.status})`;
      const retryable = res.status === 429 || res.status >= 500;
      lastError = { ok: false, errorCode: errCode, errorMessage: errMessage, retryable };

      if (!retryable) {
        return lastError;
      }
    } catch {
      lastError = {
        ok: false,
        errorCode: 'META_NETWORK_ERROR',
        errorMessage: 'Network error while reaching Meta WhatsApp Cloud API',
        retryable: true,
      };
    }
  }

  return lastError;
}

const STATUS_RANK: Record<string, number> = {
  QUEUED: 1,
  SENT: 2,
  DELIVERED: 3,
  READ: 4,
  FAILED: 2,
};

async function deliverAndRecordMessage(params: {
  ctx: TenantContext;
  messageId: string;
  connectionMode: string;
  phoneNumberId: string;
  encryptedAccessToken: string;
  recipientE164: string;
  templateName: string;
  templateLanguage: string;
  restaurantName: string;
  billNumber: string;
  formattedTotal: string;
  receiptUrl: string;
  billingPeriod: string;
}) {
  const dispatchResult = await dispatchTemplateViaMetaOrSandbox(params);

  const updated = await withTenantTx(params.ctx, async (tx) => {
    if (dispatchResult.ok) {
      const [row] = await tx
        .update(whatsappMessages)
        .set({
          status: 'SENT',
          metaMessageId: dispatchResult.metaMessageId,
          sentAt: new Date(),
          errorCode: null,
          errorMessage: null,
          nextRetryAt: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(whatsappMessages.id, params.messageId),
            eq(whatsappMessages.restaurantId, params.ctx.tenantId)
          )
        )
        .returning();

      await tx
        .update(whatsappAccounts)
        .set({
          lastSuccessfulSendAt: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(whatsappAccounts.restaurantId, params.ctx.tenantId));

      await tx
        .insert(messageUsage)
        .values({
          restaurantId: params.ctx.tenantId,
          messageId: params.messageId,
          billingPeriod: params.billingPeriod,
          messageCategory: 'UTILITY',
          billable: true,
          providerUsageMeta: dispatchResult.providerMeta,
        })
        .onConflictDoNothing({ target: messageUsage.messageId });

      return row;
    }

    const nextRetry = dispatchResult.retryable ? new Date(Date.now() + 60_000) : null;
    const [row] = await tx
      .update(whatsappMessages)
      .set({
        status: 'FAILED',
        errorCode: dispatchResult.errorCode,
        errorMessage: dispatchResult.errorMessage,
        nextRetryAt: nextRetry,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(whatsappMessages.id, params.messageId),
          eq(whatsappMessages.restaurantId, params.ctx.tenantId)
        )
      )
      .returning();

    await tx
      .update(whatsappAccounts)
      .set({
        lastError: dispatchResult.errorMessage,
        updatedAt: new Date(),
      })
      .where(eq(whatsappAccounts.restaurantId, params.ctx.tenantId));

    return row;
  });

  return sanitizeMessageRecord(updated);
}

export const whatsappPublicRoutes = new Hono();

// Customer-safe public digital receipt endpoint (WA-05 / Section I)
whatsappPublicRoutes.get('/public/receipts/:token', async (c) => {
  const token = c.req.param('token')?.trim() || '';
  if (!/^[A-Za-z0-9_-]{20,120}$/.test(token)) {
    return c.json({ error: 'Receipt link not found or expired' }, 404);
  }

  const tokenHash = hashReceiptToken(token);
  const adminDb = getAdminHttpDb();
  const result = await adminDb.execute(
    sql`SELECT public.get_public_receipt_by_hash(${tokenHash}) AS receipt`
  );
  const receipt = (result.rows?.[0] as { receipt?: unknown } | undefined)?.receipt;

  if (!receipt) {
    return c.json({ error: 'Receipt link is invalid, revoked, or expired' }, 404);
  }

  c.header('Cache-Control', 'private, no-store');
  return c.json({ receipt });
});

// Meta Webhook Verification Challenge (WA-07)
whatsappPublicRoutes.get('/integrations/whatsapp/webhook', (c) => {
  const mode = c.req.query('hub.mode');
  const verifyToken = c.req.query('hub.verify_token');
  const challenge = c.req.query('hub.challenge');
  const configuredToken = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim();

  if (!configuredToken || mode !== 'subscribe' || !verifyToken || !challenge) {
    return c.text('Forbidden', 403);
  }

  const a = Buffer.from(verifyToken, 'utf8');
  const b = Buffer.from(configuredToken, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return c.text('Forbidden', 403);
  }

  return c.text(challenge, 200);
});

// Meta Webhook Delivery & Status Callback (WA-06 / WA-07)
whatsappPublicRoutes.post('/integrations/whatsapp/webhook', async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header('X-Hub-Signature-256');
  const appSecret = process.env.META_APP_SECRET?.trim();

  if (!verifyMetaWebhookSignature(rawBody, signature, appSecret)) {
    return c.json({ error: 'Invalid webhook signature' }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Invalid JSON payload' }, 400);
  }

  const adminDb = getAdminDb();
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  let processedCount = 0;

  for (const entry of entries) {
    const changes = Array.isArray((entry as Record<string, unknown>)?.changes)
      ? ((entry as Record<string, unknown>).changes as Array<Record<string, unknown>>)
      : [];

    for (const change of changes) {
      const value = (change?.value || {}) as Record<string, unknown>;
      const metadata = (value.metadata || {}) as Record<string, unknown>;
      const phoneNumberId =
        typeof metadata.phone_number_id === 'string' ? metadata.phone_number_id : null;
      const statuses = Array.isArray(value.statuses)
        ? (value.statuses as Array<Record<string, unknown>>)
        : [];

      for (const st of statuses) {
        const metaMessageId = typeof st.id === 'string' ? st.id : '';
        const rawStatus = typeof st.status === 'string' ? st.status.toUpperCase() : '';
        const timestampStr = typeof st.timestamp === 'string' ? st.timestamp : String(Date.now());
        if (!metaMessageId || !rawStatus) continue;

        const metaEventId = `${metaMessageId}:${rawStatus}:${timestampStr}`;
        const redactedEvent = redactWebhookPayload({
          phoneNumberId,
          status: st,
        });

        await adminDb.transaction(async (tx) => {
          const [matchedMsg] = await tx
            .select()
            .from(whatsappMessages)
            .where(eq(whatsappMessages.metaMessageId, metaMessageId))
            .limit(1);

          let resolvedRestaurantId: string | null = matchedMsg?.restaurantId || null;
          if (!resolvedRestaurantId && phoneNumberId) {
            const [numRow] = await tx
              .select({ restaurantId: whatsappNumbers.restaurantId })
              .from(whatsappNumbers)
              .where(eq(whatsappNumbers.phoneNumberId, phoneNumberId))
              .limit(1);
            resolvedRestaurantId = numRow?.restaurantId || null;
          }

          const insertedEvents = await tx
            .insert(whatsappWebhookEvents)
            .values({
              restaurantId: resolvedRestaurantId,
              metaEventId,
              eventType: rawStatus,
              payloadJson: redactedEvent,
              processingStatus: 'RECEIVED',
            })
            .onConflictDoNothing({ target: whatsappWebhookEvents.metaEventId })
            .returning();

          if (!insertedEvents.length) {
            return; // Deduplicated repeat webhook
          }
          const webhookEvent = insertedEvents[0];

          if (!matchedMsg) {
            await tx
              .update(whatsappWebhookEvents)
              .set({ processingStatus: 'IGNORED', processedAt: new Date() })
              .where(eq(whatsappWebhookEvents.id, webhookEvent.id));
            return;
          }

          const mappedStatus =
            rawStatus === 'SENT' ||
            rawStatus === 'DELIVERED' ||
            rawStatus === 'READ' ||
            rawStatus === 'FAILED'
              ? rawStatus
              : null;

          if (mappedStatus) {
            const currentRank = STATUS_RANK[matchedMsg.status] || 0;
            const nextRank = STATUS_RANK[mappedStatus] || 0;
            const eventDate = /^\d+$/.test(timestampStr)
              ? new Date(Number(timestampStr) * 1000)
              : new Date();
            const errorsArr = Array.isArray(st.errors)
              ? (st.errors as Array<Record<string, unknown>>)
              : [];
            const firstErr = errorsArr[0];

            const patch: Partial<typeof whatsappMessages.$inferInsert> = {
              updatedAt: new Date(),
            };

            if (mappedStatus === 'FAILED') {
              patch.status = 'FAILED';
              patch.errorCode =
                typeof firstErr?.code === 'number' || typeof firstErr?.code === 'string'
                  ? `META_${firstErr.code}`
                  : 'META_DELIVERY_FAILED';
              patch.errorMessage =
                typeof firstErr?.title === 'string'
                  ? firstErr.title
                  : typeof firstErr?.message === 'string'
                    ? firstErr.message
                    : 'Delivery failed on Meta WhatsApp network';
            } else if (nextRank >= currentRank) {
              patch.status = mappedStatus;
              if (mappedStatus === 'SENT' && !matchedMsg.sentAt) patch.sentAt = eventDate;
              if (mappedStatus === 'DELIVERED' && !matchedMsg.deliveredAt) {
                patch.deliveredAt = eventDate;
              }
              if (mappedStatus === 'READ' && !matchedMsg.readAt) patch.readAt = eventDate;
            }

            await tx
              .update(whatsappMessages)
              .set(patch)
              .where(eq(whatsappMessages.id, matchedMsg.id));

            if (st.conversation || st.pricing) {
              await tx
                .update(messageUsage)
                .set({
                  providerUsageMeta: {
                    conversation: st.conversation ?? null,
                    pricing: st.pricing ?? null,
                  },
                })
                .where(eq(messageUsage.messageId, matchedMsg.id));
            }

            if (mappedStatus === 'DELIVERED' || mappedStatus === 'READ' || mappedStatus === 'SENT') {
              await tx
                .update(whatsappAccounts)
                .set({ lastSuccessfulSendAt: eventDate, updatedAt: new Date() })
                .where(eq(whatsappAccounts.restaurantId, matchedMsg.restaurantId));
            }
          }

          await tx
            .update(whatsappWebhookEvents)
            .set({ processingStatus: 'PROCESSED', processedAt: new Date() })
            .where(eq(whatsappWebhookEvents.id, webhookEvent.id));

          processedCount += 1;
        });
      }
    }
  }

  return c.json({ ok: true, processed: processedCount });
});

export const whatsappProtectedRoutes = new Hono<AppEnv>();

// 1. Initiate Meta Embedded Signup session (Owner only)
whatsappProtectedRoutes.post('/whatsapp/connect/session', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const state = signConnectState({
    restaurantId: ctx.tenantId,
    userId: ctx.userId,
    nonce: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 15 * 60 * 1000,
  });

  const appId = process.env.META_APP_ID?.trim() || process.env.VITE_META_APP_ID?.trim() || null;
  const appSecret = process.env.META_APP_SECRET?.trim() || null;
  const configId = process.env.VITE_META_EMBEDDED_CONFIG_ID?.trim() || null;

  return c.json({
    state,
    metaAppConfigured: Boolean(appId && appSecret),
    appId,
    configId,
    graphApiVersion: META_GRAPH_VERSION,
  });
});

// 2. Embedded Signup callback handler (Owner only, never accepts raw pasted tokens)
whatsappProtectedRoutes.post('/whatsapp/callback', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = whatsappCallbackSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid callback payload' }, 400);
  }

  const input = parsed.data;
  const statePayload = verifyConnectState(input.state);
  if (
    !statePayload ||
    statePayload.restaurantId !== ctx.tenantId ||
    statePayload.userId !== ctx.userId
  ) {
    return c.json({ error: 'Invalid or expired WhatsApp connection session state' }, 403);
  }

  const metaAppId = process.env.META_APP_ID?.trim();
  const metaAppSecret = process.env.META_APP_SECRET?.trim();

  let connectionMode: 'META_CLOUD' | 'SANDBOX' = 'SANDBOX';
  let wabaId = input.wabaId || `waba_sandbox_${ctx.tenantId.slice(0, 8)}`;
  let phoneNumberId = input.phoneNumberId || `pn_sandbox_${ctx.tenantId.slice(0, 8)}`;
  let displayE164 = '+919900000001';
  let businessDisplayName = input.businessDisplayName || 'Kanak Partner Outlet';
  let accessTokenToStore = `sandbox_token_${crypto.randomBytes(16).toString('hex')}`;
  let tokenType = 'SANDBOX_TEST';

  if (input.mode === 'META_EMBEDDED') {
    if (!metaAppId || !metaAppSecret) {
      return c.json(
        {
          error:
            'Meta App credentials (META_APP_ID / META_APP_SECRET) are not configured on the server yet.',
        },
        503
      );
    }
    if (!input.code) {
      return c.json({ error: 'Authorization code from Meta Embedded Signup is required' }, 400);
    }

    const tokenUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id', metaAppId);
    tokenUrl.searchParams.set('client_secret', metaAppSecret);
    tokenUrl.searchParams.set('code', input.code);

    const tokenRes = await fetch(tokenUrl.toString());
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      return c.json(
        { error: tokenJson.error?.message || 'Failed to exchange Meta authorization code' },
        502
      );
    }

    accessTokenToStore = tokenJson.access_token;
    connectionMode = 'META_CLOUD';
    tokenType = 'META_OAUTH';

    if (input.phoneNumberId) {
      const pnRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
          input.phoneNumberId
        )}?fields=display_phone_number,verified_name,quality_rating`,
        { headers: { Authorization: `Bearer ${accessTokenToStore}` } }
      );
      if (pnRes.ok) {
        const pnJson = (await pnRes.json().catch(() => ({}))) as {
          display_phone_number?: string;
          verified_name?: string;
        };
        const normalized = pnJson.display_phone_number
          ? normalizePhoneToE164(pnJson.display_phone_number)
          : null;
        if (normalized) displayE164 = normalized;
        if (pnJson.verified_name) businessDisplayName = pnJson.verified_name;
      }
    }
  } else {
    // Controlled local/dev sandbox verification path when Meta Tech Provider app keys aren't active
    if (
      process.env.VERCEL_ENV === 'production' ||
      process.env.NODE_ENV === 'production'
    ) {
      return c.json(
        { error: 'WhatsApp sandbox connection mode is disabled in production' },
        403
      );
    }
    if (input.displayNumber) {
      const normalized = normalizePhoneToE164(input.displayNumber);
      if (!normalized) {
        return c.json({ error: 'Enter a valid business phone number in E.164 or 10-digit format' }, 400);
      }
      displayE164 = normalized;
    }
  }

  const maskedNumber = maskPhoneNumber(displayE164);
  const encryptedCredential = encryptWhatsappToken(accessTokenToStore);

  const saved = await withTenantTx(ctx, async (tx) => {
    const [rest] = await tx
      .select({ name: restaurants.name })
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));

    if (!input.businessDisplayName && rest?.name && businessDisplayName === 'Kanak Partner Outlet') {
      businessDisplayName = rest.name;
    }

    const [account] = await tx
      .insert(whatsappAccounts)
      .values({
        restaurantId: ctx.tenantId,
        wabaId,
        businessDisplayName,
        connectionStatus: 'CONNECTED',
        connectionMode,
        connectedAt: new Date(),
        disconnectedAt: null,
        lastError: null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: whatsappAccounts.restaurantId,
        set: {
          wabaId,
          businessDisplayName,
          connectionStatus: 'CONNECTED',
          connectionMode,
          connectedAt: new Date(),
          disconnectedAt: null,
          lastError: null,
          updatedAt: new Date(),
        },
      })
      .returning();

    await tx
      .update(whatsappNumbers)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(whatsappNumbers.restaurantId, ctx.tenantId));

    const [numberRow] = await tx
      .insert(whatsappNumbers)
      .values({
        restaurantId: ctx.tenantId,
        whatsappAccountId: account.id,
        phoneNumberId,
        maskedNumber,
        displayNumber: displayE164,
        verificationStatus: 'VERIFIED',
        qualityRating: 'GREEN',
        isActive: true,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [whatsappNumbers.restaurantId, whatsappNumbers.phoneNumberId],
        set: {
          whatsappAccountId: account.id,
          maskedNumber,
          displayNumber: displayE164,
          verificationStatus: 'VERIFIED',
          qualityRating: 'GREEN',
          isActive: true,
          updatedAt: new Date(),
        },
      })
      .returning();

    await tx
      .insert(whatsappCredentials)
      .values({
        restaurantId: ctx.tenantId,
        whatsappAccountId: account.id,
        accountRef: `${wabaId}:${phoneNumberId}`,
        encryptedAccessToken: encryptedCredential,
        keyVersion: getEncryptionKeyVersion(),
        tokenType,
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: whatsappCredentials.restaurantId,
        set: {
          whatsappAccountId: account.id,
          accountRef: `${wabaId}:${phoneNumberId}`,
          encryptedAccessToken: encryptedCredential,
          keyVersion: getEncryptionKeyVersion(),
          tokenType,
          rotatedAt: new Date(),
          revokedAt: null,
        },
      });

    await tx
      .insert(whatsappTemplates)
      .values({
        restaurantId: ctx.tenantId,
        metaTemplateName: DEFAULT_TEMPLATE_NAME,
        language: 'en',
        category: 'UTILITY',
        approvalStatus: 'APPROVED',
        version: '1',
        bodyText: DEFAULT_TEMPLATE_BODY,
      })
      .onConflictDoNothing({
        target: [
          whatsappTemplates.restaurantId,
          whatsappTemplates.metaTemplateName,
          whatsappTemplates.language,
        ],
      });

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'WHATSAPP_CONNECTED',
      entityType: 'WHATSAPP_ACCOUNT',
      entityId: account.id,
      metadata: {
        connectionMode,
        maskedNumber,
      },
    });

    const templates = await tx
      .select()
      .from(whatsappTemplates)
      .where(eq(whatsappTemplates.restaurantId, ctx.tenantId));

    return { account, numberRow, templates };
  });

  return c.json({
    connected: true,
    account: {
      id: saved.account.id,
      wabaId: saved.account.wabaId,
      businessDisplayName: saved.account.businessDisplayName,
      connectionStatus: saved.account.connectionStatus,
      connectionMode: saved.account.connectionMode,
      autoSendOnFinalize: saved.account.autoSendOnFinalize,
      defaultTemplateName: saved.account.defaultTemplateName,
      connectedAt: saved.account.connectedAt,
      lastSuccessfulSendAt: saved.account.lastSuccessfulSendAt,
      lastError: saved.account.lastError,
    },
    activeNumber: {
      id: saved.numberRow.id,
      phoneNumberId: saved.numberRow.phoneNumberId,
      maskedNumber: saved.numberRow.maskedNumber,
      verificationStatus: saved.numberRow.verificationStatus,
      qualityRating: saved.numberRow.qualityRating,
    },
    templates: saved.templates,
  });
});

// 3. Get safe WhatsApp connection status, templates, usage, and redacted messages
whatsappProtectedRoutes.get('/whatsapp/status', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;

  const [restRows, accountRows, activeNumRows, templates, activeSubRows, usageRows, rawRecent] =
    await withTenantReadBatch(ctx, (db) => [
      db
        .select({ timezone: restaurants.timezone, name: restaurants.name })
        .from(restaurants)
        .where(eq(restaurants.id, ctx.tenantId)),
      db
        .select()
        .from(whatsappAccounts)
        .where(eq(whatsappAccounts.restaurantId, ctx.tenantId))
        .limit(1),
      db
        .select({
          id: whatsappNumbers.id,
          phoneNumberId: whatsappNumbers.phoneNumberId,
          maskedNumber: whatsappNumbers.maskedNumber,
          verificationStatus: whatsappNumbers.verificationStatus,
          qualityRating: whatsappNumbers.qualityRating,
          isActive: whatsappNumbers.isActive,
        })
        .from(whatsappNumbers)
        .where(and(eq(whatsappNumbers.restaurantId, ctx.tenantId), eq(whatsappNumbers.isActive, true)))
        .limit(1),
      db.select().from(whatsappTemplates).where(eq(whatsappTemplates.restaurantId, ctx.tenantId)),
      db
        .select({ planCode: tenantSubscriptions.planCode })
        .from(tenantSubscriptions)
        .where(
          and(
            eq(tenantSubscriptions.restaurantId, ctx.tenantId),
            eq(tenantSubscriptions.status, 'ACTIVE')
          )
        )
        .limit(1),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(messageUsage)
        .where(
          and(
            eq(messageUsage.restaurantId, ctx.tenantId),
            eq(messageUsage.billable, true),
            sql`${messageUsage.billingPeriod} = to_char(now() AT TIME ZONE coalesce((SELECT timezone FROM public.restaurants WHERE id = ${ctx.tenantId}), 'Asia/Kolkata'), 'YYYY-MM')`
          )
        ),
      ctx.role === 'OWNER'
        ? db
            .select({
              msg: whatsappMessages,
              billNumber: bills.billNumber,
              totalPaise: bills.totalPaise,
            })
            .from(whatsappMessages)
            .leftJoin(bills, eq(whatsappMessages.billId, bills.id))
            .where(eq(whatsappMessages.restaurantId, ctx.tenantId))
            .orderBy(desc(whatsappMessages.createdAt))
            .limit(25)
        : db
            .select({
              msg: whatsappMessages,
              billNumber: bills.billNumber,
              totalPaise: bills.totalPaise,
            })
            .from(whatsappMessages)
            .leftJoin(bills, eq(whatsappMessages.billId, bills.id))
            .where(sql`false`),
    ]);

  const rest = restRows[0];
  const account = accountRows[0];
  const activeNumber = activeNumRows[0];
  const period = getBillingPeriodKey(rest?.timezone || 'Asia/Kolkata');
  const planCode = (activeSubRows[0]?.planCode as PlanCode | undefined) || null;
  const monthlyLimit = planCode ? KANAK_PLANS[planCode].whatsappReceiptsMonthlyLimit : null;
  const usedThisPeriod = Number(usageRows[0]?.count || 0);
  const connected = Boolean(account && account.connectionStatus === 'CONNECTED' && activeNumber);

  if (ctx.role !== 'OWNER') {
    return c.json({
      connected,
      account: account
        ? {
            businessDisplayName: account.businessDisplayName,
            connectionStatus: account.connectionStatus,
            connectionMode: account.connectionMode,
            autoSendOnFinalize: account.autoSendOnFinalize,
            defaultTemplateName: account.defaultTemplateName,
          }
        : null,
      activeNumber: activeNumber
        ? {
            maskedNumber: activeNumber.maskedNumber,
            verificationStatus: activeNumber.verificationStatus,
          }
        : null,
      templates,
      usage: {
        billingPeriod: period,
        sentCount: usedThisPeriod,
        monthlyLimit,
        planCode,
      },
      recentMessages: [],
    });
  }

  return c.json({
    connected,
    account: account
      ? {
          id: account.id,
          wabaId: account.wabaId,
          businessDisplayName: account.businessDisplayName,
          connectionStatus: account.connectionStatus,
          connectionMode: account.connectionMode,
          autoSendOnFinalize: account.autoSendOnFinalize,
          defaultTemplateName: account.defaultTemplateName,
          connectedAt: account.connectedAt,
          disconnectedAt: account.disconnectedAt,
          lastSuccessfulSendAt: account.lastSuccessfulSendAt,
          lastError: account.lastError,
        }
      : null,
    activeNumber: activeNumber ?? null,
    templates,
    usage: {
      billingPeriod: period,
      sentCount: usedThisPeriod,
      monthlyLimit,
      planCode,
    },
    recentMessages: rawRecent.map((r) => ({
      ...sanitizeMessageRecord(r.msg),
      billNumber: r.billNumber || null,
      totalPaise: r.totalPaise ?? null,
    })),
  });
});

// 4. Update Owner WhatsApp delivery preferences (WA-10)
whatsappProtectedRoutes.patch('/whatsapp/preferences', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const body = await c.req.json().catch(() => null);
  const parsed = whatsappPreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid preferences' }, 400);
  }

  const updated = await withTenantTx(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(whatsappAccounts)
      .where(eq(whatsappAccounts.restaurantId, ctx.tenantId))
      .limit(1);

    if (!existing) {
      return null;
    }

    const [row] = await tx
      .update(whatsappAccounts)
      .set({
        autoSendOnFinalize: parsed.data.autoSendOnFinalize,
        ...(parsed.data.defaultTemplateName
          ? { defaultTemplateName: parsed.data.defaultTemplateName }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(whatsappAccounts.id, existing.id))
      .returning();

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'WHATSAPP_PREFERENCES_UPDATED',
      entityType: 'WHATSAPP_ACCOUNT',
      entityId: row.id,
      metadata: { autoSendOnFinalize: row.autoSendOnFinalize },
    });

    return row;
  });

  if (!updated) {
    return c.json({ error: 'Connect your WhatsApp Business account first' }, 404);
  }

  return c.json({
    account: {
      autoSendOnFinalize: updated.autoSendOnFinalize,
      defaultTemplateName: updated.defaultTemplateName,
    },
  });
});

// 5. Sync approved utility templates (Owner only)
whatsappProtectedRoutes.post('/whatsapp/templates/sync', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;

  const syncData = await withTenantTx(ctx, async (tx) => {
    const [account] = await tx
      .select()
      .from(whatsappAccounts)
      .where(eq(whatsappAccounts.restaurantId, ctx.tenantId))
      .limit(1);
    if (!account || account.connectionStatus !== 'CONNECTED') {
      return { error: 'WhatsApp account is not connected', status: 409 as const };
    }

    const [cred] = await tx
      .select()
      .from(whatsappCredentials)
      .where(eq(whatsappCredentials.restaurantId, ctx.tenantId))
      .limit(1);

    return { account, cred };
  });

  if ('error' in syncData) {
    return c.json({ error: syncData.error }, syncData.status);
  }

  let remoteTemplates: Array<{
    name: string;
    language: string;
    category: string;
    status: string;
    bodyText: string;
  }> = [
    {
      name: DEFAULT_TEMPLATE_NAME,
      language: 'en',
      category: 'UTILITY',
      status: 'APPROVED',
      bodyText: DEFAULT_TEMPLATE_BODY,
    },
  ];

  if (syncData.account.connectionMode === 'META_CLOUD' && syncData.cred && !syncData.cred.revokedAt) {
    const token = decryptWhatsappToken(syncData.cred.encryptedAccessToken);
    const metaRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(
        syncData.account.wabaId
      )}/message_templates?fields=name,language,category,status,components&limit=50`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const metaJson = (await metaRes.json().catch(() => ({}))) as {
      data?: Array<{
        name?: string;
        language?: string;
        category?: string;
        status?: string;
        components?: Array<{ type?: string; text?: string }>;
      }>;
    };
    if (metaRes.ok && Array.isArray(metaJson.data) && metaJson.data.length > 0) {
      remoteTemplates = metaJson.data
        .filter((t) => Boolean(t.name))
        .map((t) => ({
          name: t.name!,
          language: t.language || 'en',
          category: (t.category || 'UTILITY').toUpperCase(),
          status: (t.status || 'PENDING').toUpperCase(),
          bodyText:
            t.components?.find((cp) => cp.type?.toUpperCase() === 'BODY')?.text ||
            DEFAULT_TEMPLATE_BODY,
        }));
    }
  }

  const savedTemplates = await withTenantTx(ctx, async (tx) => {
    for (const tpl of remoteTemplates) {
      await tx
        .insert(whatsappTemplates)
        .values({
          restaurantId: ctx.tenantId,
          metaTemplateName: tpl.name,
          language: tpl.language,
          category: tpl.category,
          approvalStatus: tpl.status,
          version: '1',
          bodyText: tpl.bodyText,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            whatsappTemplates.restaurantId,
            whatsappTemplates.metaTemplateName,
            whatsappTemplates.language,
          ],
          set: {
            category: tpl.category,
            approvalStatus: tpl.status,
            bodyText: tpl.bodyText,
            updatedAt: new Date(),
          },
        });
    }
    return tx
      .select()
      .from(whatsappTemplates)
      .where(eq(whatsappTemplates.restaurantId, ctx.tenantId));
  });

  return c.json({ templates: savedTemplates });
});

// 6. Disconnect WhatsApp Business Account & revoke credentials (WA-02 / Section E)
whatsappProtectedRoutes.delete('/whatsapp/connection', requireOwner, async (c) => {
  const ctx = c.get('tenantCtx')!;

  const disconnected = await withTenantTx(ctx, async (tx) => {
    const [account] = await tx
      .select()
      .from(whatsappAccounts)
      .where(eq(whatsappAccounts.restaurantId, ctx.tenantId))
      .limit(1);

    if (!account) return null;

    await tx
      .update(whatsappAccounts)
      .set({
        connectionStatus: 'DISCONNECTED',
        disconnectedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(whatsappAccounts.id, account.id));

    await tx
      .update(whatsappNumbers)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(whatsappNumbers.restaurantId, ctx.tenantId));

    await tx
      .update(whatsappCredentials)
      .set({
        encryptedAccessToken: 'REVOKED',
        revokedAt: new Date(),
      })
      .where(eq(whatsappCredentials.restaurantId, ctx.tenantId));

    await tx.insert(auditLogs).values({
      restaurantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorName: ctx.displayName,
      action: 'WHATSAPP_DISCONNECTED',
      entityType: 'WHATSAPP_ACCOUNT',
      entityId: account.id,
      metadata: {},
    });

    return account;
  });

  if (!disconnected) {
    return c.json({ error: 'No WhatsApp connection found for this outlet' }, 404);
  }

  return c.json({ disconnected: true });
});

// 7. Send WhatsApp Digital Receipt for a finalized bill (WA-03, WA-04, WA-05, WA-06, WA-09)
whatsappProtectedRoutes.post('/bills/:billId/whatsapp-receipt', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const billId = parseUuidParam(c.req.param('billId'));
  if (!billId) {
    return c.json({ error: 'Invalid bill ID' }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = sendWhatsappReceiptSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid WhatsApp send request' }, 400);
  }

  const recipientE164 = normalizePhoneToE164(parsed.data.phone);
  if (!recipientE164) {
    return c.json(
      { error: 'Enter a valid mobile number (e.g. 9876543210 or +919876543210)' },
      400
    );
  }

  const idempotencyKey = parsed.data.idempotencyKey || crypto.randomUUID();
  const baseUrl = resolvePublicBaseUrl(c.req.url, c.req.header('Origin'));

  const prep = await withTenantTx(ctx, async (tx) => {
    const [bill] = await tx
      .select()
      .from(bills)
      .where(and(eq(bills.id, billId), eq(bills.restaurantId, ctx.tenantId)))
      .limit(1);

    if (!bill) {
      return { error: 'Bill not found', status: 404 as const };
    }
    if (bill.status !== 'FINALIZED') {
      return { error: 'Only finalized bills can be sent via WhatsApp', status: 409 as const };
    }

    const [existingByKey] = await tx
      .select()
      .from(whatsappMessages)
      .where(
        and(
          eq(whatsappMessages.restaurantId, ctx.tenantId),
          eq(whatsappMessages.idempotencyKey, idempotencyKey)
        )
      )
      .limit(1);

    if (existingByKey) {
      return {
        replay: true as const,
        message: sanitizeMessageRecord(existingByKey),
      };
    }

    const [account] = await tx
      .select()
      .from(whatsappAccounts)
      .where(eq(whatsappAccounts.restaurantId, ctx.tenantId))
      .limit(1);

    const [activeNumber] = await tx
      .select()
      .from(whatsappNumbers)
      .where(and(eq(whatsappNumbers.restaurantId, ctx.tenantId), eq(whatsappNumbers.isActive, true)))
      .limit(1);

    const [cred] = await tx
      .select()
      .from(whatsappCredentials)
      .where(eq(whatsappCredentials.restaurantId, ctx.tenantId))
      .limit(1);

    if (
      !account ||
      account.connectionStatus !== 'CONNECTED' ||
      !activeNumber ||
      !cred ||
      cred.revokedAt
    ) {
      return {
        error:
          'WhatsApp Business is disconnected. Your finalized bill and thermal print remain unaffected.',
        status: 409 as const,
      };
    }

    const [rest] = await tx
      .select({ name: restaurants.name, timezone: restaurants.timezone })
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));

    const templateName = parsed.data.templateName || account.defaultTemplateName || DEFAULT_TEMPLATE_NAME;
    const [tpl] = await tx
      .select()
      .from(whatsappTemplates)
      .where(
        and(
          eq(whatsappTemplates.restaurantId, ctx.tenantId),
          eq(whatsappTemplates.metaTemplateName, templateName)
        )
      )
      .limit(1);

    // Mint or reuse active unguessable receipt link token for this bill
    let [linkRow] = await tx
      .select()
      .from(receiptLinks)
      .where(and(eq(receiptLinks.restaurantId, ctx.tenantId), eq(receiptLinks.billId, bill.id)))
      .limit(1);

    let rawReceiptToken: string;
    if (!linkRow || linkRow.revokedAt || linkRow.expiresAt < new Date()) {
      rawReceiptToken = generateReceiptToken();
      const tokenHash = hashReceiptToken(rawReceiptToken);
      const tokenCiphertext = encryptWhatsappToken(rawReceiptToken);
      const expiresAt = new Date(Date.now() + PUBLIC_RECEIPT_TTL_DAYS * 86_400_000);

      const [upserted] = await tx
        .insert(receiptLinks)
        .values({
          restaurantId: ctx.tenantId,
          billId: bill.id,
          tokenHash,
          tokenCiphertext,
          expiresAt,
          revokedAt: null,
        })
        .onConflictDoUpdate({
          target: [receiptLinks.restaurantId, receiptLinks.billId],
          set: {
            tokenHash,
            tokenCiphertext,
            expiresAt,
            revokedAt: null,
          },
        })
        .returning();
      linkRow = upserted;
    } else {
      rawReceiptToken = decryptWhatsappToken(linkRow.tokenCiphertext);
    }

    const receiptUrl = `${baseUrl}/r/${rawReceiptToken}`;
    const maskedPhone = maskPhoneNumber(recipientE164);
    const encryptedPhone = encryptWhatsappToken(recipientE164);

    const [insertedMessage] = await tx
      .insert(whatsappMessages)
      .values({
        restaurantId: ctx.tenantId,
        billId: bill.id,
        phoneNumberId: activeNumber.phoneNumberId,
        recipientPhoneMasked: maskedPhone,
        recipientPhoneCiphertext: encryptedPhone,
        customerConsent: true,
        consentCapturedAt: new Date(),
        templateName,
        receiptUrl,
        status: 'QUEUED',
        idempotencyKey,
        attempts: 1,
        maxAttempts: 3,
      })
      .returning();

    return {
      replay: false as const,
      messageId: insertedMessage.id,
      connectionMode: account.connectionMode,
      phoneNumberId: activeNumber.phoneNumberId,
      encryptedAccessToken: cred.encryptedAccessToken,
      templateName,
      templateLanguage: tpl?.language || 'en',
      restaurantName: account.businessDisplayName || rest?.name || 'Kanak POS',
      billNumber: bill.billNumber || 'INV',
      formattedTotal: formatCurrencyForMessage(bill.totalPaise, bill.currency),
      receiptUrl,
      billingPeriod: getBillingPeriodKey(rest?.timezone || 'Asia/Kolkata'),
    };
  });

  if ('error' in prep) {
    return c.json({ error: prep.error }, prep.status);
  }
  if (prep.replay) {
    return c.json({ message: prep.message, idempotentReplay: true }, 200);
  }

  const finalMessage = await deliverAndRecordMessage({
    ctx,
    messageId: prep.messageId,
    connectionMode: prep.connectionMode,
    phoneNumberId: prep.phoneNumberId,
    encryptedAccessToken: prep.encryptedAccessToken,
    recipientE164,
    templateName: prep.templateName,
    templateLanguage: prep.templateLanguage,
    restaurantName: prep.restaurantName,
    billNumber: prep.billNumber,
    formattedTotal: prep.formattedTotal,
    receiptUrl: prep.receiptUrl,
    billingPeriod: prep.billingPeriod,
  });

  return c.json(
    {
      message: finalMessage,
      idempotentReplay: false,
    },
    finalMessage.status === 'FAILED' ? 202 : 201
  );
});

// 8. Retry a failed WhatsApp message safely with attempt cap (WA-06)
whatsappProtectedRoutes.post('/whatsapp/messages/:messageId/retry', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const messageId = parseUuidParam(c.req.param('messageId'));
  if (!messageId) {
    return c.json({ error: 'Invalid message ID' }, 400);
  }

  const prep = await withTenantTx(ctx, async (tx) => {
    const [msg] = await tx
      .select()
      .from(whatsappMessages)
      .where(
        and(eq(whatsappMessages.id, messageId), eq(whatsappMessages.restaurantId, ctx.tenantId))
      )
      .limit(1);

    if (!msg) return { error: 'Message record not found', status: 404 as const };
    if (msg.status !== 'FAILED') {
      return {
        alreadyHandled: true as const,
        message: sanitizeMessageRecord(msg),
      };
    }
    if (msg.attempts >= msg.maxAttempts) {
      return { error: 'Maximum retry attempts reached for this message', status: 409 as const };
    }

    const [account] = await tx
      .select()
      .from(whatsappAccounts)
      .where(eq(whatsappAccounts.restaurantId, ctx.tenantId))
      .limit(1);

    const [cred] = await tx
      .select()
      .from(whatsappCredentials)
      .where(eq(whatsappCredentials.restaurantId, ctx.tenantId))
      .limit(1);

    if (!account || account.connectionStatus !== 'CONNECTED' || !cred || cred.revokedAt) {
      return { error: 'WhatsApp Business is disconnected', status: 409 as const };
    }

    const [bill] = await tx
      .select()
      .from(bills)
      .where(and(eq(bills.id, msg.billId), eq(bills.restaurantId, ctx.tenantId)))
      .limit(1);

    if (!bill) return { error: 'Associated bill not found', status: 404 as const };

    const [rest] = await tx
      .select({ name: restaurants.name, timezone: restaurants.timezone })
      .from(restaurants)
      .where(eq(restaurants.id, ctx.tenantId));

    const [tpl] = await tx
      .select()
      .from(whatsappTemplates)
      .where(
        and(
          eq(whatsappTemplates.restaurantId, ctx.tenantId),
          eq(whatsappTemplates.metaTemplateName, msg.templateName)
        )
      )
      .limit(1);

    await tx
      .update(whatsappMessages)
      .set({
        status: 'QUEUED',
        attempts: msg.attempts + 1,
        errorCode: null,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(eq(whatsappMessages.id, msg.id));

    return {
      alreadyHandled: false as const,
      messageId: msg.id,
      connectionMode: account.connectionMode,
      phoneNumberId: msg.phoneNumberId,
      encryptedAccessToken: cred.encryptedAccessToken,
      recipientE164: decryptWhatsappToken(msg.recipientPhoneCiphertext),
      templateName: msg.templateName,
      templateLanguage: tpl?.language || 'en',
      restaurantName: account.businessDisplayName || rest?.name || 'Kanak POS',
      billNumber: bill.billNumber || 'INV',
      formattedTotal: formatCurrencyForMessage(bill.totalPaise, bill.currency),
      receiptUrl: msg.receiptUrl,
      billingPeriod: getBillingPeriodKey(rest?.timezone || 'Asia/Kolkata'),
    };
  });

  if ('error' in prep) {
    return c.json({ error: prep.error }, prep.status);
  }
  if (prep.alreadyHandled) {
    return c.json({ message: prep.message });
  }

  const finalMessage = await deliverAndRecordMessage({
    ctx,
    messageId: prep.messageId,
    connectionMode: prep.connectionMode,
    phoneNumberId: prep.phoneNumberId,
    encryptedAccessToken: prep.encryptedAccessToken,
    recipientE164: prep.recipientE164,
    templateName: prep.templateName,
    templateLanguage: prep.templateLanguage,
    restaurantName: prep.restaurantName,
    billNumber: prep.billNumber,
    formattedTotal: prep.formattedTotal,
    receiptUrl: prep.receiptUrl,
    billingPeriod: prep.billingPeriod,
  });

  return c.json({ message: finalMessage });
});

// 9. Get tenant-scoped WhatsApp delivery statuses for a specific bill
whatsappProtectedRoutes.get('/bills/:billId/message-status', requireTenant, async (c) => {
  const ctx = c.get('tenantCtx')!;
  const billId = parseUuidParam(c.req.param('billId'));
  if (!billId) {
    return c.json({ error: 'Invalid bill ID' }, 400);
  }

  const baseUrl = resolvePublicBaseUrl(c.req.url, c.req.header('Origin'));

  const [billRows, msgs, linkRows] = await withTenantReadBatch(ctx, (db) => [
    db
      .select({ id: bills.id })
      .from(bills)
      .where(and(eq(bills.id, billId), eq(bills.restaurantId, ctx.tenantId)))
      .limit(1),
    db
      .select()
      .from(whatsappMessages)
      .where(and(eq(whatsappMessages.billId, billId), eq(whatsappMessages.restaurantId, ctx.tenantId)))
      .orderBy(desc(whatsappMessages.createdAt)),
    db
      .select()
      .from(receiptLinks)
      .where(and(eq(receiptLinks.billId, billId), eq(receiptLinks.restaurantId, ctx.tenantId)))
      .limit(1),
  ]);

  if (!billRows[0]) {
    return c.json({ error: 'Bill not found' }, 404);
  }

  const linkRow = linkRows[0];
  let receiptUrl: string | null = null;
  if (linkRow && !linkRow.revokedAt && linkRow.expiresAt > new Date()) {
    try {
      receiptUrl = `${baseUrl}/r/${decryptWhatsappToken(linkRow.tokenCiphertext)}`;
    } catch {
      receiptUrl = null;
    }
  }

  return c.json({
    messages: msgs.map(sanitizeMessageRecord),
    latestStatus: msgs[0]?.status ?? null,
    receiptUrl,
  });
});
