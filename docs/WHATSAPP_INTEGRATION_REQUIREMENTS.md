# Kanak POS (RestaurantOS) — WhatsApp Bill Delivery Requirements & Architecture

Version: 1.0 Addendum Implementation  
Target Workspace: `D:\projects V2\Drafts\Kanak`  
Architecture: React + Vite + Hono Serverless API + Neon PostgreSQL (Multi-Tenant RLS) + Meta WhatsApp Business Platform Cloud API

---

## 1. Purpose & Core Product Boundary

WhatsApp Bill Delivery adds an optional, tenant-owned digital receipt channel alongside Kanak POS's core billing and thermal receipt printing workflow (`Add menu -> Select items -> Generate bill -> Print`).

- **Optional & Non-Blocking (`WA-09`)**: Phone number entry is strictly optional. WhatsApp configuration failures, Meta Cloud API downtime, or offline state must **never** abort bill finalization, alter immutable finalized bill totals, or block 58mm/80mm thermal printing and reprinting.
- **Tenant-Owned Identity (`WA-01`)**: Each restaurant connects and authenticates its own WhatsApp Business Account (WABA) and business phone number through Meta Embedded Signup. Owners must never be asked to copy-paste raw long-lived Meta access tokens into UI forms.
- **Non-Goals**: No promotional broadcasts, marketing automation, payment processing over WhatsApp, or shared aggregator phone numbers.

---

## 2. User Roles & Permissions

| Role | Responsibilities & Permissions |
| --- | --- |
| **Restaurant Owner** | Navigates to **WhatsApp Receipts** (`/whatsapp`) in the sidebar menu; connects/disconnects the restaurant's WABA via Meta Embedded Signup; views masked phone number, connection health, template approval status, and monthly usage; configures automatic vs manual send behavior (`WA-10`); views & retries message deliveries. |
| **Cashier** | Sees the restaurant's connected masked sender number inside **Billing Counter** and **Bill History**; captures optional customer phone number and explicit consent; clicks **Send on WhatsApp** for finalized bills; views message status separately from bill/payment status; retries eligible failed messages. |
| **Kanak Backend** | Encrypts credentials at rest using authenticated AES-256-GCM (keys kept outside PostgreSQL); resolves tenant identity strictly from authenticated server session (`X-Tenant-Id` validated against membership + Neon RLS); verifies Meta webhook HMAC-SHA256 signatures; deduplicates retries and webhook events; redacts recipient phone numbers and tokens from routine logs. |

---

## 3. Functional Requirements Matrix (`WA-01` – `WA-10`)

| ID | Priority | Requirement | Implementation Target |
| --- | --- | --- | --- |
| **WA-01** | P1 | Owner connects business phone number(s) via Meta Embedded Signup | `/whatsapp` + `POST /api/whatsapp/connect/session`, `POST /api/whatsapp/callback` |
| **WA-02** | P1 | Owner views connection status, masked number, health, last send, disconnect/reconnect | `/whatsapp` + `GET /api/whatsapp/status`, `DELETE /api/whatsapp/connection` |
| **WA-03** | P1 | Cashier sends finalized bill receipt to consented customer phone number | Billing Counter modal + Bill History detail + `POST /api/bills/:billId/whatsapp-receipt` |
| **WA-04** | P1 | System uses approved Meta WhatsApp utility template for transactional receipt | `whatsapp_templates` sync + Graph API template dispatch |
| **WA-05** | P1 | Customer receives secure, unguessable digital bill link (`/r/:token`) | `receipt_links` SHA-256 token hash + `GET /api/public/receipts/:token` + `PublicReceiptPage` |
| **WA-06** | P1 | System records `QUEUED`, `SENT`, `DELIVERED`, `READ`, `FAILED`, and bounded retry states | `whatsapp_messages` + `POST /api/whatsapp/messages/:messageId/retry` |
| **WA-07** | P1 | System verifies, stores, deduplicates, and applies Meta webhook delivery callbacks | `GET/POST /api/integrations/whatsapp/webhook` + `whatsapp_webhook_events` |
| **WA-08** | P1 | System tracks billable utility message usage by tenant, category, and billing period | `message_usage` table (unique per `message_id`) |
| **WA-09** | P1 | WhatsApp outage or failure never prevents bill finalization or thermal printing | Independent transaction boundary after bill finalization |
| **WA-10** | P2 | Owner toggles manual vs automatic send on finalization when phone + consent supplied | `PATCH /api/whatsapp/preferences` (`autoSendOnFinalize`) |

---

## 4. Multi-Tenant Data Model & Row-Level Security

Every restaurant-owned WhatsApp table enforces `restaurant_id` isolation via PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY` on `restaurantos_app` with `NOBYPASSRLS`):

1. **`whatsapp_accounts`**: Tenant WABA binding (`waba_id`, `business_display_name`, `connection_status`, `auto_send_on_finalize`, `default_template_name`, `connected_at`, `disconnected_at`, `last_successful_send_at`, `last_error`).
2. **`whatsapp_numbers`**: Connected phone metadata (`whatsapp_account_id`, `phone_number_id`, `masked_number`, `display_number`, `verification_status`, `quality_rating`, `is_active`).
3. **`whatsapp_credentials`**: Encrypted OAuth/System tokens (`encrypted_access_token` AES-256-GCM, `key_version`, `token_type`, `expires_at`, `rotated_at`, `revoked_at`). Never returned to client API responses or logs.
4. **`whatsapp_templates`**: Utility templates synced or registered per outlet (`meta_template_name`, `language`, `category`, `approval_status`, `version`, `body_text`). Default utility preview:
   ```text
   Your bill from {{1}}
   Bill number: {{2}}
   Total: {{3}}
   Thank you for visiting. View your receipt: {{4}}
   ```
5. **`receipt_links`**: Customer-safe access tokens (`bill_id`, `token_hash` SHA-256 of 256-bit random URL token, `expires_at`, `revoked_at`) exposed via constrained `SECURITY DEFINER` function `public.get_public_receipt_by_token(text)` so unauthenticated diners never query multi-tenant tables directly or guess bill IDs.
6. **`whatsapp_messages`**: Outbound send ledger (`bill_id`, `phone_number_id`, `recipient_phone_masked`, `recipient_phone_e164`, `customer_consent`, `consent_captured_at`, `template_name`, `meta_message_id`, `receipt_url`, `status`, `idempotency_key`, `attempts`, `max_attempts`, `next_retry_at`, `error_code`, `error_message`, `sent_at`, `delivered_at`, `read_at`).
7. **`whatsapp_webhook_events`**: Raw persisted Meta webhook payloads deduplicated by unique `meta_event_id` before status reconciliation.
8. **`message_usage`**: One billable usage ledger row per accepted outbound `message_id`, grouped by `billing_period` (`YYYY-MM`) and `message_category` (`UTILITY`) to support plan allowances (`300` in Kanak Basic, `1,000` in Kanak Growth) and transparent operator reporting.

---

## 5. API & Webhook Surface

| Endpoint | Role / Auth | Responsibility |
| --- | --- | --- |
| `POST /api/whatsapp/connect/session` | Owner | Creates signed CSRF state and Embedded Signup launch parameters |
| `POST /api/whatsapp/callback` | Owner | Validates state, exchanges Meta Embedded Signup auth code (or verified local sandbox payload when Meta credentials are absent), encrypts token, stores account/number |
| `GET /api/whatsapp/status` | Owner / Cashier (safe slice) | Returns connection state, masked phone number, templates, preferences, monthly usage vs plan limit, recent redacted deliveries |
| `PATCH /api/whatsapp/preferences` | Owner | Updates `autoSendOnFinalize` and default utility template |
| `POST /api/whatsapp/templates/sync` | Owner | Syncs Meta utility templates for connected WABA |
| `DELETE /api/whatsapp/connection` | Owner | Revokes credentials, sets `DISCONNECTED`, preserves audit/message history |
| `POST /api/bills/:billId/whatsapp-receipt` | Owner / Cashier | Validates finalized bill + customer consent + E.164 phone + idempotency key; generates `/r/:token`; sends Meta utility template with bounded retries |
| `POST /api/whatsapp/messages/:messageId/retry` | Owner / Cashier | Bounded idempotent retry for eligible failed messages |
| `GET /api/bills/:billId/message-status` | Owner / Cashier | Returns tenant-scoped delivery status and safe failure reason for a bill |
| `GET /api/public/receipts/:token` | Public (token-scoped) | Customer-safe finalized digital receipt JSON for `/r/:token` |
| `GET /api/integrations/whatsapp/webhook` | Meta Hub Verification | Validates `hub.verify_token` and echoes `hub.challenge` |
| `POST /api/integrations/whatsapp/webhook` | Meta Signed Webhook | Validates `X-Hub-Signature-256` HMAC-SHA256, persists & deduplicates event, updates message delivery statuses |

---

## 6. Required Production Environment Variables

```env
WHATSAPP_TOKEN_ENCRYPTION_KEY="<64-char-hex-or-32-byte-base64-secret>"
WHATSAPP_PUBLIC_APP_URL="https://app.kanakpos.in"
META_APP_ID="<meta-developer-app-id>"
META_APP_SECRET="<meta-app-secret>"
META_WEBHOOK_VERIFY_TOKEN="<random-verify-token>"
META_GRAPH_API_VERSION="v21.0"
VITE_META_APP_ID="<meta-developer-app-id>"
VITE_META_EMBEDDED_CONFIG_ID="<meta-embedded-signup-config-id>"
```

*Note*: Before production Meta launch, the SaaS operator must configure a Meta Developer App, complete WhatsApp Tech Provider / Embedded Signup onboarding and App Review, and submit the transactional utility template for Meta approval.
