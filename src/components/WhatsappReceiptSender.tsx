import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  Send,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatMoney } from '../lib/currency';
import { downloadReceiptPdf } from '../lib/pdf-invoice';
import type { ReceiptDocument, WhatsappMessageRecord, WhatsappMessageStatus } from '../lib/types';

function WhatsappBadge({ status }: { status: WhatsappMessageStatus }) {
  const styles: Record<WhatsappMessageStatus, string> = {
    QUEUED: 'bg-[#FF9500]/15 text-[#B25E00]',
    SENT: 'bg-[#0071E3]/12 text-[#0071E3]',
    DELIVERED: 'bg-[#34C759]/15 text-[#17722F]',
    READ: 'bg-[#34C759]/22 text-[#115E24]',
    FAILED: 'bg-[#FF3B30]/12 text-[#C41E15]',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${styles[status]}`}
    >
      WA: {status}
    </span>
  );
}

interface WhatsappReceiptSenderProps {
  billId: string;
  receiptDoc?: ReceiptDocument;
  initialPhone?: string;
  initialConsent?: boolean;
  connected: boolean;
  senderMaskedNumber?: string | null;
  initialMessages?: WhatsappMessageRecord[];
  onSent?: (msg: WhatsappMessageRecord) => void;
}

export function WhatsappReceiptSender({
  billId,
  receiptDoc,
  initialPhone = '',
  initialConsent = false,
  connected,
  senderMaskedNumber,
  initialMessages = [],
  onSent,
}: WhatsappReceiptSenderProps) {
  const { effectiveRole } = useAuth();
  const { showToast } = useToast();

  const [phone, setPhone] = useState(initialPhone);
  const [consent, setConsent] = useState(initialConsent);
  const [messages, setMessages] = useState<WhatsappMessageRecord[]>(initialMessages);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(
    initialMessages[0]?.receiptUrl || null
  );
  const [sending, setSending] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setPhone(initialPhone);
    setConsent(initialConsent);
    setMessages(initialMessages);
    setReceiptUrl(initialMessages[0]?.receiptUrl || null);

    let active = true;
    api
      .getBillWhatsappStatus(billId)
      .then((res) => {
        if (!active) return;
        if (res.messages.length > 0) setMessages(res.messages);
        if (res.receiptUrl) setReceiptUrl(res.receiptUrl);
      })
      .catch(() => {
        // Silent fallback when unavailable; bill details and printing continue working
      });

    return () => {
      active = false;
    };
  }, [billId]);

  const latestMsg = messages[0] || null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) {
      showToast('Enter customer mobile number first', 'error');
      return;
    }
    if (!consent) {
      showToast('Confirm customer consent before sending on WhatsApp', 'error');
      return;
    }

    setSending(true);
    try {
      const res = await api.sendBillWhatsappReceipt(billId, {
        phone: phone.trim(),
        consent,
        idempotencyKey: crypto.randomUUID(),
      });
      setMessages((prev) => [res.message, ...prev.filter((m) => m.id !== res.message.id)]);
      setReceiptUrl(res.message.receiptUrl);
      onSent?.(res.message);

      if (res.message.status === 'FAILED') {
        showToast(res.message.errorMessage || 'WhatsApp delivery failed', 'error');
      } else {
        showToast(`WhatsApp receipt ${res.message.status.toLowerCase()}`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send on WhatsApp', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleRetry = async (messageId: string) => {
    setRetrying(true);
    try {
      const res = await api.retryWhatsappMessage(messageId);
      setMessages((prev) => [res.message, ...prev.filter((m) => m.id !== res.message.id)]);
      setReceiptUrl(res.message.receiptUrl);
      onSent?.(res.message);
      showToast(
        res.message.status === 'FAILED'
          ? res.message.errorMessage || 'Retry failed'
          : 'WhatsApp receipt sent!',
        res.message.status === 'FAILED' ? 'error' : 'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retry failed', 'error');
    } finally {
      setRetrying(false);
    }
  };

  const handleCopyLink = async () => {
    if (!receiptUrl) return;
    try {
      await navigator.clipboard.writeText(receiptUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Copy failed; use Open Link instead', 'info');
    }
  };

  return (
    <div className="rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/75 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-[#1D1D1F]">
          <MessageCircle className="h-4 w-4 text-[#17722F]" />
          <span>WhatsApp Digital Receipt</span>
        </div>

        <div className="flex items-center gap-2">
          {latestMsg && <WhatsappBadge status={latestMsg.status} />}
          {connected && senderMaskedNumber ? (
            <span className="rounded-full bg-white px-2.5 py-0.5 font-mono-receipt text-[10.5px] font-medium text-[#6E6E73]">
              From {senderMaskedNumber}
            </span>
          ) : (
            <span className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[10.5px] font-medium text-[#6E6E73]">
              WhatsApp Disconnected
            </span>
          )}
        </div>
      </div>

      {!connected ? (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Customer mobile (e.g. 9876543210)"
              className="h-9 flex-1 rounded-xl border border-black/[0.1] bg-white px-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const digits = phone.replace(/\D/g, '');
                if (digits.length < 10) {
                  showToast('Enter a valid 10-digit mobile number', 'error');
                  return;
                }
                const normalized = digits.length === 10 ? `91${digits}` : digits;
                const restName = receiptDoc?.restaurant.name || 'Restaurant';
                const billNo = receiptDoc?.bill.billNumber || '';
                const totalStr = receiptDoc
                  ? formatMoney(
                      receiptDoc.bill.totalPaise,
                      receiptDoc.bill.currency || receiptDoc.restaurant.currency
                    )
                  : '';
                const gstLine = receiptDoc?.restaurant.gstin
                  ? `\nGSTIN: ${receiptDoc.restaurant.gstin}`
                  : '';
                const linkLine = receiptUrl ? `\nDigital Invoice: ${receiptUrl}` : '';
                const text = encodeURIComponent(
                  `Thank you for visiting *${restName}*!${gstLine}\nBill No: ${billNo}\nTotal Paid: ${totalStr}${linkLine}`
                );
                window.open(`https://wa.me/${normalized}?text=${text}`, '_blank', 'noopener,noreferrer');
              }}
              className="apple-btn-primary min-h-9 shrink-0 px-4 text-xs"
            >
              <Send className="h-3.5 w-3.5" />
              Share on WhatsApp
            </button>
            {receiptDoc && (
              <button
                type="button"
                onClick={() => downloadReceiptPdf(receiptDoc)}
                className="apple-btn-secondary min-h-9 shrink-0 px-3 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </button>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-[#6E6E73]">
            Direct WhatsApp share opens WhatsApp with the invoice summary without storing customer phone numbers.{' '}
            {effectiveRole === 'OWNER' && (
              <Link to="/whatsapp" className="font-semibold text-[#0071E3] hover:underline">
                Connect Meta Cloud API →
              </Link>
            )}
          </p>
        </div>
      ) : (
        <form onSubmit={handleSend} className="mt-3 space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Customer mobile (e.g. 9876543210)"
              className="h-9 flex-1 rounded-xl border border-black/[0.1] bg-white px-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              className="apple-btn-primary min-h-9 shrink-0 px-4 text-xs"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Sending...' : 'Send on WhatsApp'}
            </button>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[#3A3A3C]">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-black/25 accent-[#0071E3]"
            />
            <span>Customer consented to receive digital bill on WhatsApp</span>
          </label>
        </form>
      )}

      {latestMsg && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 text-[11px]">
          <div className="text-[#6E6E73]">
            Last attempt to <strong className="text-[#1D1D1F]">{latestMsg.recipientPhoneMasked}</strong>
            {latestMsg.errorMessage && (
              <span className="ml-1.5 font-medium text-[#C41E15]">· {latestMsg.errorMessage}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {latestMsg.status === 'FAILED' && latestMsg.attempts < latestMsg.maxAttempts && (
              <button
                type="button"
                disabled={retrying}
                onClick={() => handleRetry(latestMsg.id)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0071E3] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${retrying ? 'animate-spin' : ''}`} />
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {receiptUrl && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-white px-3 py-2 text-[11px]">
          <span className="truncate font-mono-receipt text-[#6E6E73]">{receiptUrl}</span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1 font-semibold text-[#0071E3] hover:underline"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
            <a
              href={receiptUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#1D1D1F] hover:underline"
            >
              <span>Open</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
