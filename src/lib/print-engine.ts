import { api } from './api';
import { formatDateTimeInTz, formatMoney } from './currency';
import {
  buildConnectionTestReceipt,
  compileReceiptPrintPayload,
  type CompiledPrintPayload,
} from './escpos-engine';
import {
  getDefaultCapabilitiesForProtocol,
  type PrinterCapabilitiesProfile,
  type PrinterConnectionType,
  type PrinterProtocolType,
} from './printer-registry';
import type { ReceiptDocument, ReceiptPaperWidth, RestaurantPrinter } from './types';

const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:17420';
const inFlightPrintKeys = new Set<string>();
const DYNAMIC_PRINT_STYLE_ID = 'kanak-print-page-style';

export function resolveReceiptPaperMm(
  paperWidth: ReceiptPaperWidth | undefined,
  customWidthMm?: number | null
): number {
  if (paperWidth === '58mm') return 58;
  if (paperWidth === 'CUSTOM') {
    const num = Number(customWidthMm ?? 80);
    return Math.max(40, Math.min(120, Number.isFinite(num) ? Math.round(num) : 80));
  }
  return 80;
}

export function applyDynamicPrintPageStyle(widthMm: number): void {
  if (typeof document === 'undefined') return;
  const clamped = Math.max(40, Math.min(120, Math.round(widthMm)));
  let styleEl = document.getElementById(DYNAMIC_PRINT_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = DYNAMIC_PRINT_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { size: ${clamped}mm auto; margin: 0; } }`;
}

async function waitForPrintPortalImages(timeoutMs = 1200): Promise<void> {
  if (typeof document === 'undefined') return;
  const portal = document.getElementById('receipt-print-portal');
  if (!portal) return;
  const imgs = Array.from(portal.querySelectorAll('img')).filter((img) => !img.complete);
  if (!imgs.length) return;
  await Promise.race([
    Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          })
      )
    ),
    new Promise<void>((resolve) => globalThis.setTimeout(resolve, timeoutMs)),
  ]);
}

export interface LocalBridgeHealth {
  reachable: boolean;
  paired: boolean;
  bridgeId: string | null;
  bridgeName: string | null;
  platform: string | null;
  version: string | null;
  pendingCloudSyncCount: number;
  error?: string;
}

export interface LocalBridgeDiscovery {
  platform: string;
  windowsPrinters: Array<{
    name: string;
    driverName: string;
    portName: string;
    status: string;
  }>;
  serialPorts: string[];
  warnings: string[];
}

export async function checkLocalBridgeHealth(
  endpoint = DEFAULT_BRIDGE_URL
): Promise<LocalBridgeHealth> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 1800);
  try {
    const res = await fetch(`${endpoint.replace(/\/+$/, '')}/health`, {
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        reachable: false,
        paired: false,
        bridgeId: null,
        bridgeName: null,
        platform: null,
        version: null,
        pendingCloudSyncCount: 0,
        error: data?.error || `Bridge returned ${res.status}`,
      };
    }
    return {
      reachable: true,
      paired: Boolean(data.paired),
      bridgeId: data.bridgeId || null,
      bridgeName: data.bridgeName || null,
      platform: data.platform || null,
      version: data.version || null,
      pendingCloudSyncCount: Number(data.pendingCloudSyncCount || 0),
    };
  } catch (err) {
    return {
      reachable: false,
      paired: false,
      bridgeId: null,
      bridgeName: null,
      platform: null,
      version: null,
      pendingCloudSyncCount: 0,
      error:
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Kanak Print Bridge timed out on this device'
          : 'Kanak Print Bridge is not running on this device',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function discoverLocalBridgeDevices(
  endpoint = DEFAULT_BRIDGE_URL
): Promise<LocalBridgeDiscovery | null> {
  try {
    const res = await fetch(`${endpoint.replace(/\/+$/, '')}/discover`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return (await res.json()) as LocalBridgeDiscovery;
  } catch {
    return null;
  }
}

export async function probePrinterViaLocalBridge(
  printer: Pick<RestaurantPrinter, 'connectionType' | 'connectionConfig'>,
  endpoint = DEFAULT_BRIDGE_URL
): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }> {
  try {
    const res = await fetch(`${endpoint.replace(/\/+$/, '')}/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        connectionType: printer.connectionType,
        ipAddress: printer.connectionConfig?.ipAddress,
        port: printer.connectionConfig?.port || 9100,
      }),
      signal: AbortSignal.timeout(5500),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        errorCode: 'BRIDGE_PROBE_HTTP_ERROR',
        errorMessage: data?.error || `Bridge returned ${res.status}`,
      };
    }
    if (typeof data.ok === 'boolean') {
      return data;
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'BRIDGE_UNAVAILABLE',
      errorMessage: err instanceof Error ? err.message : 'Local Kanak Print Bridge unavailable',
    };
  }
}

export function detectBrowserEnvironmentCapabilities() {
  if (typeof navigator === 'undefined') {
    return {
      osLabel: 'Desktop',
      supportsWebSerial: false,
      supportsWebUsb: false,
      supportsWebBluetooth: false,
    };
  }
  const ua = navigator.userAgent || '';
  const isIpad =
    /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const osLabel = isIpad ? 'iPadOS' : isAndroid ? 'Android' : /Win/i.test(ua) ? 'Windows' : 'Desktop';

  return {
    osLabel,
    supportsWebSerial: 'serial' in navigator && !isAndroid && !isIpad,
    supportsWebUsb: 'usb' in navigator && !isIpad,
    supportsWebBluetooth: 'bluetooth' in navigator && !isIpad,
  };
}

export function compileDocumentForPrinter(
  doc: ReceiptDocument,
  printer?: RestaurantPrinter | null
): CompiledPrintPayload {
  const rest = doc.restaurant;
  const bill = doc.bill;
  const paperWidth = (printer?.paperWidth || rest.receiptPaperWidth || '80mm') as '58mm' | '80mm';
  const protocol = (printer?.protocol ||
    (rest.printerRoute === 'EDGE_HUB' ? 'ESC_POS' : 'BROWSER')) as PrinterProtocolType;
  const capabilities = (printer?.capabilities ||
    getDefaultCapabilitiesForProtocol(protocol, paperWidth)) as PrinterCapabilitiesProfile;

  if (doc.isTestPrint) {
    return buildConnectionTestReceipt({
      restaurantName: rest.name,
      dateTimeText: formatDateTimeInTz(
        bill.finalizedAt || bill.createdAt,
        rest.timezone || 'Asia/Kolkata'
      ),
      paperWidth,
      connectionType: (printer?.connectionType || 'BROWSER') as PrinterConnectionType,
      protocol,
      capabilities,
      enableCutCommand: rest.enableCutCommand ?? true,
    });
  }

  const currency = bill.currency || rest.currency || 'INR';
  const taxLines =
    bill.taxPaise > 0
      ? bill.splitGstSnapshot
        ? [
            { label: 'CGST', amountFormatted: formatMoney(bill.cgstPaise, currency) },
            { label: 'SGST', amountFormatted: formatMoney(bill.sgstPaise, currency) },
          ]
        : [
            {
              label: bill.taxLabelSnapshot || 'GST',
              amountFormatted: formatMoney(bill.taxPaise, currency),
            },
          ]
      : [];

  return compileReceiptPrintPayload(
    {
      restaurantName: rest.name,
      address: rest.showReceiptAddress !== false ? rest.address : null,
      phone: rest.showPhoneOnReceipt !== false ? rest.phone : null,
      gstin: rest.showGstinOnReceipt !== false ? rest.gstin : null,
      fssaiNumber: rest.showFssaiOnReceipt !== false ? rest.fssaiNumber : null,
      billNumber: bill.billNumber || 'DRAFT',
      dateTimeText: formatDateTimeInTz(
        bill.finalizedAt || bill.createdAt,
        rest.timezone || 'Asia/Kolkata'
      ),
      statusLabel: bill.status,
      customerName: bill.customerName,
      paymentMethod: bill.paymentMethod,
      items: doc.items.map((item) => ({
        name: item.itemNameSnapshot,
        quantity: item.quantity,
        unitPriceFormatted: formatMoney(item.unitPricePaiseSnapshot, currency),
        lineTotalFormatted: formatMoney(item.lineTotalPaise, currency),
      })),
      subtotalFormatted: formatMoney(bill.subtotalPaise, currency),
      discountFormatted:
        bill.discountPaise > 0 ? `-${formatMoney(bill.discountPaise, currency)}` : null,
      taxLines,
      roundOffFormatted:
        bill.roundOffPaise !== 0 ? formatMoney(bill.roundOffPaise, currency) : null,
      totalFormatted: formatMoney(bill.totalPaise, currency),
      footerText: rest.receiptFooter || 'Thank you for dining with us!',
      paperWidth,
      alignment: rest.receiptAlignment === 'LEFT' ? 'LEFT' : 'CENTER',
      showAddress: rest.showReceiptAddress ?? true,
      showInvoiceNumber: rest.showReceiptInvoiceNumber ?? true,
      showPaymentDetails: rest.showReceiptPaymentDetails ?? true,
      showQrCode: rest.showReceiptQrCode ?? false,
      enableCutCommand: rest.enableCutCommand ?? true,
      copies: rest.printCopies ?? 1,
    },
    { protocol, capabilities }
  );
}

export interface PrintExecutionResult {
  outcome: 'PRINTED' | 'QUEUED_FOR_BRIDGE' | 'FAILED' | 'UNKNOWN' | 'DUPLICATE_SKIPPED';
  printJobId: string | null;
  message: string;
  usedFallbackBrowserPrint?: boolean;
}

/**
 * Centralized receipt printing service used across Billing, History, and Printer pages.
 */
export async function executeReceiptPrint(params: {
  doc: ReceiptDocument;
  jobType: 'INITIAL' | 'REPRINT' | 'TEST';
  targetPrinter?: RestaurantPrinter | null;
  forceBrowserFallback?: boolean;
  skipJobPersistence?: boolean;
  onRenderBrowserDoc: (doc: ReceiptDocument) => void;
}): Promise<PrintExecutionResult> {
  const {
    doc,
    jobType,
    targetPrinter,
    forceBrowserFallback,
    skipJobPersistence = false,
    onRenderBrowserDoc,
  } = params;
  const billKey = jobType === 'TEST' ? `TEST:${targetPrinter?.id || 'browser'}` : `${jobType}:${doc.bill.id}`;

  if (jobType === 'INITIAL' && inFlightPrintKeys.has(billKey)) {
    return {
      outcome: 'DUPLICATE_SKIPPED',
      printJobId: null,
      message: 'Print is already in progress for this invoice. Wait for completion before retrying.',
    };
  }

  inFlightPrintKeys.add(billKey);
  let recordedJobId: string | null = null;

  try {
    const useBridge =
      !forceBrowserFallback &&
      !skipJobPersistence &&
      Boolean(targetPrinter && targetPrinter.connectionType !== 'BROWSER' && targetPrinter.protocol !== 'BROWSER');

    const bridgeHealth = useBridge && targetPrinter ? await checkLocalBridgeHealth() : null;
    const directBridgeDispatch = Boolean(useBridge && bridgeHealth?.reachable);

    const printerRoute = useBridge ? 'EDGE_HUB' : 'BROWSER';
    const rawPaperWidth = targetPrinter?.paperWidth || doc.restaurant.receiptPaperWidth || '80mm';
    const jobLogPaperWidth: '58mm' | '80mm' = rawPaperWidth === '58mm' ? '58mm' : '80mm';
    const protocol = targetPrinter?.protocol || (useBridge ? 'ESC_POS' : 'BROWSER');
    const idempotencyKey =
      jobType === 'INITIAL' && doc.bill.id ? `init_${doc.bill.id}` : undefined;

    if (!skipJobPersistence) {
      const recordRes = await api
        .recordPrintJob({
          billId: jobType === 'TEST' ? null : doc.bill.id,
          printerId: targetPrinter?.id ?? null,
          printPurpose:
            jobType === 'TEST' ? 'TEST' : targetPrinter?.assignedRole || 'RECEIPT',
          protocol,
          jobType,
          printerRoute,
          paperWidth: jobLogPaperWidth,
          // Mark SENT immediately when dispatching directly from this browser so the cloud poller does not double-print
          status: useBridge ? (directBridgeDispatch ? 'SENT' : 'QUEUED') : 'SENT',
          idempotencyKey,
        })
        .catch(() => null);

      recordedJobId = recordRes?.printJob?.id ?? null;

      if (recordRes?.idempotentReplay && recordRes.printJob.status === 'PRINTED') {
        return {
          outcome: 'DUPLICATE_SKIPPED',
          printJobId: recordedJobId,
          message: 'Initial print was already completed for this bill. Use Reprint if another copy is needed.',
        };
      }
    }

    if (useBridge && targetPrinter) {
      const compiled = compileDocumentForPrinter(doc, targetPrinter);

      if (bridgeHealth?.reachable) {
        try {
          const printRes = await fetch(`${DEFAULT_BRIDGE_URL}/print`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(bridgeHealth.bridgeId ? { 'X-Kanak-Bridge-Id': bridgeHealth.bridgeId } : {}),
            },
            body: JSON.stringify({
              printer: targetPrinter,
              compiled,
              copies: doc.restaurant.printCopies ?? 1,
            }),
            signal: AbortSignal.timeout(8000),
          });
          const bridgeData = await printRes.json().catch(() => ({}));
          if (printRes.ok && bridgeData.ok) {
            if (recordedJobId) {
              await api.updatePrintJobStatus(recordedJobId, 'PRINTED').catch(() => {});
            }
            return {
              outcome: 'PRINTED',
              printJobId: recordedJobId,
              message: compiled.usesImageFallbackForUnicode
                ? `Printed to ${targetPrinter.name} (Unicode fallback note applied).`
                : `Printed to ${targetPrinter.name}.`,
            };
          }

          if (bridgeData.errorCode === 'TIMEOUT_UNKNOWN') {
            if (recordedJobId) {
              await api
                .updatePrintJobStatus(recordedJobId, 'UNKNOWN', bridgeData.errorMessage)
                .catch(() => {});
            }
            return {
              outcome: 'UNKNOWN',
              printJobId: recordedJobId,
              message:
                'Print result unknown (printer timed out). Check printer paper/output before retrying.',
            };
          }

          if (recordedJobId) {
            await api
              .updatePrintJobStatus(
                recordedJobId,
                'FAILED',
                bridgeData.errorMessage || 'Bridge print failed'
              )
              .catch(() => {});
          }
          return {
            outcome: 'FAILED',
            printJobId: recordedJobId,
            message: bridgeData.errorMessage || 'Hardware printer failed to respond.',
          };
        } catch {
          if (recordedJobId) {
            await api
              .updatePrintJobStatus(
                recordedJobId,
                'UNKNOWN',
                'Local print bridge connection interrupted during print'
              )
              .catch(() => {});
          }
          return {
            outcome: 'UNKNOWN',
            printJobId: recordedJobId,
            message:
              'Local print bridge timed out. Verify whether the receipt printed before retrying.',
          };
        }
      }

      // Remote browser (e.g. Android tablet / iPad) or bridge offline: stays QUEUED in cloud for paired bridge!
      return {
        outcome: 'QUEUED_FOR_BRIDGE',
        printJobId: recordedJobId,
        message: `Print job queued for paired Kanak Print Bridge (${targetPrinter.name}).`,
      };
    }

    // Browser OS print dialog (window.print)
    const effectivePaperWidth: ReceiptPaperWidth =
      forceBrowserFallback || skipJobPersistence
        ? doc.restaurant.receiptPaperWidth || '80mm'
        : targetPrinter?.paperWidth || doc.restaurant.receiptPaperWidth || '80mm';
    const widthMm = resolveReceiptPaperMm(
      effectivePaperWidth,
      doc.restaurant.receiptCustomWidthMm
    );

    const effectiveDoc: ReceiptDocument = {
      ...doc,
      restaurant: {
        ...doc.restaurant,
        receiptPaperWidth: effectivePaperWidth,
        receiptCustomWidthMm: widthMm,
        printerRoute: 'BROWSER',
      },
    };
    onRenderBrowserDoc(effectiveDoc);
    applyDynamicPrintPageStyle(widthMm);

    await new Promise<void>((resolve, reject) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(async () => {
          try {
            await waitForPrintPortalImages();
            window.print();
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      });
    });

    if (recordedJobId) {
      await api.updatePrintJobStatus(recordedJobId, 'PRINTED').catch(() => {});
    }
    return {
      outcome: 'PRINTED',
      printJobId: recordedJobId,
      usedFallbackBrowserPrint: true,
      message: skipJobPersistence
        ? 'Browser print dialog opened for Test Print (no transaction saved).'
        : 'Browser print dialog opened (select your installed or PDF printer).',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Printing failed';
    if (recordedJobId) {
      await api.updatePrintJobStatus(recordedJobId, 'FAILED', msg).catch(() => {});
    }
    return {
      outcome: 'FAILED',
      printJobId: recordedJobId,
      message: msg,
    };
  } finally {
    inFlightPrintKeys.delete(billKey);
  }
}
