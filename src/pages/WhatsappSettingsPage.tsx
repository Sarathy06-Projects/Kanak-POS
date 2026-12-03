import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unplug,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { formatDateTimeInTz, formatMoney } from '../lib/currency';
import type { WhatsappMessageStatus, WhatsappStatusResponse } from '../lib/types';
import { AppleSwitch } from '../components/AppleControls';
import { Modal } from '../components/Modal';

declare global {
  interface Window {
    FB?: {
      init: (config: { appId: string; cookie?: boolean; xfbml?: boolean; version: string }) => void;
      login: (
        cb: (res: { authResponse?: { code?: string }; status?: string }) => void,
        options: {
          config_id: string;
          response_type: 'code';
          override_default_response_type: boolean;
          extras?: Record<string, unknown>;
        }
      ) => void;
    };
  }
}

function StatusBadge({ status }: { status: WhatsappMessageStatus }) {
  const styles: Record<WhatsappMessageStatus, string> = {
    QUEUED: 'bg-[#FF9500]/15 text-[#B25E00]',
    SENT: 'bg-[#0071E3]/12 text-[#0071E3]',
    DELIVERED: 'bg-[#34C759]/15 text-[#17722F]',
    READ: 'bg-[#34C759]/22 text-[#115E24]',
    FAILED: 'bg-[#FF3B30]/12 text-[#C41E15]',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${styles[status]}`}
    >
      {status}
    </span>
  );
}

async function ensureMetaSdk(appId: string, version: string) {
  if (window.FB) {
    window.FB.init({ appId, cookie: true, xfbml: false, version });
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const existing = document.getElementById('facebook-jssdk') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Meta SDK')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.id = 'facebook-jssdk';
    script.async = true;
    script.defer = true;
    script.src = 'https://connect.facebook.net/en_US/sdk.js';
    script.onload = () => {
      if (window.FB) {
        window.FB.init({ appId, cookie: true, xfbml: false, version });
        resolve();
      } else {
        reject(new Error('Meta SDK loaded without window.FB'));
      }
    };
    script.onerror = () => reject(new Error('Could not load Meta Embedded Signup SDK'));
    document.body.appendChild(script);
  });
}

export function WhatsappSettingsPage() {
  const { restaurant } = useAuth();
  const { showToast } = useToast();
  const tz = restaurant?.timezone || 'Asia/Kolkata';
  const currency = restaurant?.currency || 'INR';

  const initialWaCache = api.peekWhatsappStatus();
  const [statusData, setStatusData] = useState<WhatsappStatusResponse | null>(
    initialWaCache?.value ?? null
  );
  const [loading, setLoading] = useState(!initialWaCache);
  const [connecting, setConnecting] = useState(false);
  const [syncingTemplates, setSyncingTemplates] = useState(false);
  const [updatingPref, setUpdatingPref] = useState(false);
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  // Sandbox Embedded Signup simulator dialog (used only when Meta App env vars aren't configured)
  const [sandboxModalOpen, setSandboxModalOpen] = useState(false);
  const [sandboxStateToken, setSandboxStateToken] = useState('');
  const [sandboxBusinessName, setSandboxBusinessName] = useState(restaurant?.name || '');
  const [sandboxDisplayNumber, setSandboxDisplayNumber] = useState(restaurant?.phone || '');

  const loadStatus = async (force = false) => {
    if (!statusData) setLoading(true);
    try {
      const res = await api.getWhatsappStatus(force);
      setStatusData(res);
    } catch (err) {
      if (!statusData) {
        showToast(err instanceof Error ? err.message : 'Failed to load WhatsApp status', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus(Boolean(initialWaCache?.isStale));
  }, []);

  useEffect(() => {
    if (restaurant?.name && !sandboxBusinessName) {
      setSandboxBusinessName(restaurant.name);
    }
    if (restaurant?.phone && !sandboxDisplayNumber) {
      setSandboxDisplayNumber(restaurant.phone);
    }
  }, [restaurant?.name, restaurant?.phone]);

  const handleStartConnect = async () => {
    setConnecting(true);
    try {
      const session = await api.startWhatsappConnect();

      if (session.metaAppConfigured && session.appId && session.configId) {
        await ensureMetaSdk(session.appId, session.graphApiVersion);

        let embeddedWabaId: string | undefined;
        let embeddedPhoneId: string | undefined;

        const onSessionInfo = (event: MessageEvent) => {
          if (
            typeof event.origin === 'string' &&
            event.origin !== 'https://www.facebook.com' &&
            event.origin !== 'https://web.facebook.com'
          ) {
            return;
          }
          try {
            const parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            if (parsed?.type === 'WA_EMBEDDED_SIGNUP' && parsed?.event === 'FINISH') {
              embeddedWabaId = parsed.data?.waba_id;
              embeddedPhoneId = parsed.data?.phone_number_id;
            }
          } catch {
            // ignore unrelated window messages
          }
        };

        window.addEventListener('message', onSessionInfo);

        window.FB!.login(
          (loginRes) => {
            window.removeEventListener('message', onSessionInfo);
            const code = loginRes?.authResponse?.code;
            if (!code) {
              setConnecting(false);
              showToast('Meta Embedded Signup was cancelled or did not return an auth code.', 'info');
              return;
            }
            api
              .completeWhatsappCallback({
                state: session.state,
                mode: 'META_EMBEDDED',
                code,
                wabaId: embeddedWabaId,
                phoneNumberId: embeddedPhoneId,
              })
              .then(() => {
                showToast('WhatsApp Business connected!', 'success');
                return loadStatus();
              })
              .catch((err) => {
                showToast(err instanceof Error ? err.message : 'Meta callback failed', 'error');
              })
              .finally(() => setConnecting(false));
          },
          {
            config_id: session.configId,
            response_type: 'code',
            override_default_response_type: true,
            extras: {
              feature: 'whatsapp_embedded_signup',
              sessionInfoVersion: 2,
            },
          }
        );
        return;
      }

      // Meta developer keys aren't configured in this environment -> open local Embedded Signup verification dialog
      setSandboxStateToken(session.state);
      setSandboxModalOpen(true);
      setConnecting(false);
    } catch (err) {
      setConnecting(false);
      showToast(err instanceof Error ? err.message : 'Unable to start Embedded Signup', 'error');
    }
  };

  const handleCompleteSandboxConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnecting(true);
    try {
      await api.completeWhatsappCallback({
        state: sandboxStateToken,
        mode: 'SANDBOX',
        businessDisplayName: sandboxBusinessName.trim() || restaurant?.name || 'Kanak Outlet',
        displayNumber: sandboxDisplayNumber.trim(),
      });
      setSandboxModalOpen(false);
      showToast('WhatsApp Business connected in test mode!', 'success');
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Connection failed', 'error');
    } finally {
      setConnecting(false);
    }
  };

  const handleToggleAutoSend = async (nextVal: boolean) => {
    if (!statusData?.connected) {
      showToast('Connect your WhatsApp Business account first', 'info');
      return;
    }
    setUpdatingPref(true);
    try {
      await api.updateWhatsappPreferences({ autoSendOnFinalize: nextVal });
      setStatusData((prev) =>
        prev && prev.account
          ? { ...prev, account: { ...prev.account, autoSendOnFinalize: nextVal } }
          : prev
      );
      showToast(
        nextVal
          ? 'Auto-send enabled when phone & customer consent are captured'
          : 'Switched to manual WhatsApp receipt sending',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update preference', 'error');
    } finally {
      setUpdatingPref(false);
    }
  };

  const handleSyncTemplates = async () => {
    setSyncingTemplates(true);
    try {
      const res = await api.syncWhatsappTemplates();
      setStatusData((prev) => (prev ? { ...prev, templates: res.templates } : prev));
      showToast('Utility templates synchronized', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Template sync failed', 'error');
    } finally {
      setSyncingTemplates(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await api.disconnectWhatsapp();
      setDisconnectModalOpen(false);
      showToast('WhatsApp Business disconnected. Audit history preserved.', 'success');
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Disconnect failed', 'error');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleRetryMessage = async (messageId: string) => {
    setRetryingId(messageId);
    try {
      const res = await api.retryWhatsappMessage(messageId);
      showToast(
        res.message.status === 'FAILED'
          ? `Retry failed: ${res.message.errorMessage || 'Check connection'}`
          : 'WhatsApp receipt queued/sent!',
        res.message.status === 'FAILED' ? 'error' : 'success'
      );
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retry failed', 'error');
    } finally {
      setRetryingId(null);
    }
  };

  const connected = Boolean(statusData?.connected);
  const account = statusData?.account;
  const activeNumber = statusData?.activeNumber;
  const usage = statusData?.usage;
  const templates = statusData?.templates || [];
  const primaryTemplate = templates[0];

  const usagePct =
    usage?.monthlyLimit && usage.monthlyLimit > 0
      ? Math.min(100, Math.round((usage.sentCount / usage.monthlyLimit) * 100))
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
            Digital Receipts
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
            WhatsApp Bill Delivery
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] text-[#6E6E73]">
            Connect your outlet&apos;s own WhatsApp Business number via Meta Embedded Signup to send
            verified digital bill links. Billing and thermal printing remain unaffected if WhatsApp
            is disconnected.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadStatus(true)}
          disabled={loading}
          className="apple-btn-secondary shrink-0 px-4 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* Connection Status & Health */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="apple-card p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                  connected ? 'bg-[#34C759]/15 text-[#17722F]' : 'bg-black/[0.06] text-[#6E6E73]'
                }`}
              >
                <MessageCircle className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-[#1D1D1F]">
                    {connected
                      ? account?.businessDisplayName || restaurant?.name
                      : 'WhatsApp Business Not Connected'}
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      connected
                        ? 'bg-[#34C759]/15 text-[#17722F]'
                        : 'bg-black/[0.06] text-[#6E6E73]'
                    }`}
                  >
                    {connected ? 'Connected' : account?.connectionStatus === 'DISCONNECTED' ? 'Disconnected' : 'Not Connected'}
                  </span>
                  {connected && account?.connectionMode === 'SANDBOX' && (
                    <span className="rounded-full bg-[#FF9500]/15 px-2 py-0.5 text-[10px] font-semibold text-[#B25E00]">
                      Dev Sandbox
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#6E6E73]">
                  {connected && activeNumber
                    ? `Sending identity: ${activeNumber.maskedNumber}`
                    : 'Use Meta Embedded Signup so credentials stay server-encrypted and tenant-isolated.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {connected ? (
                <>
                  <button
                    type="button"
                    onClick={handleStartConnect}
                    disabled={connecting}
                    className="apple-btn-secondary px-4 text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reconnect
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisconnectModalOpen(true)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[11px] bg-[#FF3B30]/10 px-4 text-xs font-semibold text-[#C41E15] hover:bg-[#FF3B30]/18"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleStartConnect}
                  disabled={connecting}
                  className="apple-btn-primary px-5 text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {connecting ? 'Preparing Embedded Signup...' : 'Connect WhatsApp Business'}
                </button>
              )}
            </div>
          </div>

          {account?.lastError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FF3B30]/20 bg-[#FF3B30]/[0.07] px-3.5 py-2.5 text-xs font-medium text-[#C41E15]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Last delivery error: {account.lastError}</span>
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-black/[0.05] bg-[#F5F5F7] p-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#86868B]">
                Sender Number
              </div>
              <div className="mt-1 truncate font-mono-receipt text-xs font-semibold text-[#1D1D1F]">
                {activeNumber?.maskedNumber || '—'}
              </div>
            </div>
            <div className="rounded-2xl border border-black/[0.05] bg-[#F5F5F7] p-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#86868B]">
                Phone Health
              </div>
              <div className="mt-1 text-xs font-semibold text-[#1D1D1F]">
                {connected
                  ? `${activeNumber?.verificationStatus || 'VERIFIED'} · ${activeNumber?.qualityRating || 'GREEN'}`
                  : '—'}
              </div>
            </div>
            <div className="rounded-2xl border border-black/[0.05] bg-[#F5F5F7] p-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#86868B]">
                Template Status
              </div>
              <div className="mt-1 text-xs font-semibold text-[#1D1D1F]">
                {primaryTemplate ? primaryTemplate.approvalStatus : '—'}
              </div>
            </div>
            <div className="rounded-2xl border border-black/[0.05] bg-[#F5F5F7] p-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#86868B]">
                Last Successful Send
              </div>
              <div className="mt-1 truncate text-xs font-semibold text-[#1D1D1F]">
                {account?.lastSuccessfulSendAt
                  ? formatDateTimeInTz(account.lastSuccessfulSendAt, tz)
                  : 'None yet'}
              </div>
            </div>
          </div>

          {/* Delivery Preference (WA-10) */}
          <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/70 px-4 py-3.5">
            <div>
              <div className="text-xs font-semibold text-[#1D1D1F]">
                Auto-send WhatsApp receipt on bill finalization
              </div>
              <p className="mt-0.5 text-[11.5px] text-[#6E6E73]">
                Applies only when customer phone number and consent are entered at billing. Manual
                sending from Billing &amp; History stays available anytime.
              </p>
            </div>
            <AppleSwitch
              checked={Boolean(account?.autoSendOnFinalize)}
              disabled={!connected || updatingPref}
              onChange={handleToggleAutoSend}
              label="Auto-send WhatsApp receipt on bill finalization"
            />
          </div>
        </section>

        {/* Monthly Usage & Plan Allowance */}
        <section className="apple-card flex flex-col justify-between p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                Monthly Usage · {usage?.billingPeriod || 'Current'}
              </span>
              {usage?.planCode ? (
                <span className="rounded-full bg-[#0071E3]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0071E3]">
                  Kanak {usage.planCode === 'BASIC' ? 'Basic' : 'Growth'}
                </span>
              ) : (
                <Link to="/pricing" className="text-xs font-semibold text-[#0071E3] hover:underline">
                  Choose a Plan →
                </Link>
              )}
            </div>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-mono-receipt text-3xl font-bold tracking-tight text-[#1D1D1F]">
                {usage?.sentCount ?? 0}
              </span>
              <span className="text-xs font-medium text-[#6E6E73]">
                {usage?.monthlyLimit
                  ? `/ ${usage.monthlyLimit.toLocaleString('en-IN')} included receipts`
                  : 'utility receipts sent this period'}
              </span>
            </div>

            {usagePct !== null && (
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/[0.07]">
                <div
                  className={`h-full rounded-full transition-all ${
                    usagePct >= 90 ? 'bg-[#FF9500]' : 'bg-[#0071E3]'
                  }`}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            )}

            <p className="mt-3 text-xs leading-relaxed text-[#6E6E73]">
              Kanak Basic includes 300 WhatsApp receipts/month and Kanak Growth includes 1,000
              WhatsApp receipts/month. Only accepted transactional utility messages are metered—retries
              and failed attempts are never double-counted.
            </p>
          </div>

          <div className="mt-5 flex items-center gap-2 rounded-xl border border-black/[0.06] bg-[#F5F5F7] px-3.5 py-2.5 text-[11.5px] text-[#6E6E73]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#17722F]" />
            <span>
              Access tokens are encrypted at rest (AES-256-GCM) and never sent to the browser.
            </span>
          </div>
        </section>
      </div>

      {/* Approved Utility Template */}
      <section className="apple-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1D1D1F]">Approved Utility Template</h2>
            <p className="mt-0.5 text-xs text-[#6E6E73]">
              Transactional receipt notifications remain strictly free of promotional content per
              Meta Utility Template guidelines.
            </p>
          </div>
          <button
            type="button"
            disabled={!connected || syncingTemplates}
            onClick={handleSyncTemplates}
            className="apple-btn-secondary px-4 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingTemplates ? 'animate-spin' : ''}`} />
            {syncingTemplates ? 'Syncing...' : 'Sync Templates'}
          </button>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {(templates.length > 0
            ? templates
            : [
                {
                  id: 'default-preview',
                  metaTemplateName: 'bill_receipt_utility',
                  language: 'en',
                  category: 'UTILITY',
                  approvalStatus: connected ? 'APPROVED' : 'PENDING CONNECTION',
                  version: '1',
                  bodyText:
                    'Your bill from {{1}}\nBill number: {{2}}\nTotal: {{3}}\nThank you for visiting. View your receipt: {{4}}',
                  updatedAt: '',
                },
              ]
          ).map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/75 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-receipt text-xs font-semibold text-[#1D1D1F]">
                  {tpl.metaTemplateName} ({tpl.language})
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10px] font-semibold text-[#6E6E73]">
                    {tpl.category}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      tpl.approvalStatus === 'APPROVED'
                        ? 'bg-[#34C759]/15 text-[#17722F]'
                        : 'bg-[#FF9500]/15 text-[#B25E00]'
                    }`}
                  >
                    {tpl.approvalStatus}
                  </span>
                </div>
              </div>
              <pre className="mt-3 whitespace-pre-wrap rounded-xl border border-black/[0.05] bg-white p-3 font-sans text-xs leading-relaxed text-[#3A3A3C]">
                {tpl.bodyText}
              </pre>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Message Delivery Log */}
      <section className="apple-card overflow-hidden">
        <div className="border-b border-black/[0.06] px-6 py-4">
          <h2 className="text-base font-bold text-[#1D1D1F]">Recent WhatsApp Deliveries</h2>
          <p className="mt-0.5 text-xs text-[#6E6E73]">
            Masked recipient phones, delivery webhook tracking, and retry controls.
          </p>
        </div>

        {!statusData?.recentMessages?.length ? (
          <div className="p-8 text-center text-sm text-[#86868B]">
            No WhatsApp bill receipts have been sent yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left">
              <thead>
                <tr className="border-b border-black/[0.06] bg-[#F5F5F7]/70 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                  <th className="px-5 py-3">Bill No</th>
                  <th className="px-5 py-3">Recipient</th>
                  <th className="px-5 py-3">Amount</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Sent At</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] text-xs">
                {statusData.recentMessages.map((msg) => (
                  <tr key={msg.id} className="hover:bg-[#F5F5F7]/50">
                    <td className="px-5 py-3.5 font-mono-receipt font-semibold text-[#1D1D1F]">
                      {msg.billNumber || '—'}
                    </td>
                    <td className="px-5 py-3.5 font-mono-receipt text-[#3A3A3C]">
                      {msg.recipientPhoneMasked}
                    </td>
                    <td className="px-5 py-3.5 font-mono-receipt text-[#1D1D1F]">
                      {typeof msg.totalPaise === 'number'
                        ? formatMoney(msg.totalPaise, currency)
                        : '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={msg.status} />
                      {msg.errorMessage && (
                        <div className="mt-1 max-w-[240px] truncate text-[11px] text-[#C41E15]">
                          {msg.errorMessage}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-[#6E6E73]">
                      {formatDateTimeInTz(msg.sentAt || msg.createdAt, tz)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={msg.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7]"
                        >
                          <span>Receipt</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        {msg.status === 'FAILED' && msg.attempts < msg.maxAttempts && (
                          <button
                            type="button"
                            onClick={() => handleRetryMessage(msg.id)}
                            disabled={retryingId === msg.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0071E3] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${retryingId === msg.id ? 'animate-spin' : ''}`}
                            />
                            Retry
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Local Sandbox Embedded Signup Simulation Modal (only shown if Meta App env vars aren't set) */}
      <Modal
        open={sandboxModalOpen}
        onClose={() => setSandboxModalOpen(false)}
        title="Connect WhatsApp Business (Dev Test Mode)"
      >
        <form onSubmit={handleCompleteSandboxConnect} className="space-y-4">
          <div className="rounded-xl border border-[#0071E3]/20 bg-[#0071E3]/[0.06] px-3.5 py-2.5 text-xs leading-relaxed text-[#0A4DA2]">
            Live Meta App credentials (<code>META_APP_ID</code>, <code>VITE_META_EMBEDDED_CONFIG_ID</code>)
            are not configured yet. Complete this Embedded Signup verification check to test digital
            receipt links, encrypted credentials, delivery status, and usage tracking locally.
          </div>

          <div>
            <label
              htmlFor="wa-sandbox-name"
              className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
            >
              WhatsApp Business Display Name
            </label>
            <input
              id="wa-sandbox-name"
              type="text"
              value={sandboxBusinessName}
              onChange={(e) => setSandboxBusinessName(e.target.value)}
              placeholder={restaurant?.name || 'e.g. Aroma South Indian'}
              required
              className="apple-input"
            />
          </div>

          <div>
            <label
              htmlFor="wa-sandbox-phone"
              className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
            >
              Business WhatsApp Number (E.164 or 10-digit)
            </label>
            <input
              id="wa-sandbox-phone"
              type="tel"
              value={sandboxDisplayNumber}
              onChange={(e) => setSandboxDisplayNumber(e.target.value)}
              placeholder="+91 98765 43210"
              required
              className="apple-input"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setSandboxModalOpen(false)}
              className="apple-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={connecting} className="apple-btn-primary">
              <CheckCircle2 className="h-4 w-4" />
              {connecting ? 'Connecting...' : 'Authorize & Bind Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Disconnect Confirmation Modal */}
      <Modal
        open={disconnectModalOpen}
        onClose={() => setDisconnectModalOpen(false)}
        title="Disconnect WhatsApp Business?"
      >
        <p className="text-[13.5px] leading-relaxed text-[#6E6E73]">
          Disconnecting revokes your outlet&apos;s stored WhatsApp credentials and stops new bill
          dispatches. Existing finalized bills, print jobs, and historical delivery logs are retained
          for audit.
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setDisconnectModalOpen(false)}
            className="apple-btn-secondary"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={disconnecting}
            onClick={handleDisconnect}
            className="inline-flex min-h-[42px] items-center justify-center rounded-[11px] bg-[#FF3B30] px-4 text-xs font-semibold text-white hover:bg-[#E0352B] disabled:opacity-50"
          >
            {disconnecting ? 'Disconnecting...' : 'Confirm Disconnect'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
