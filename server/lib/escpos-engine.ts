import type {
  PrinterCapabilitiesProfile,
  PrinterConnectionType,
  PrinterProtocolType,
} from './printer-registry.js';

export interface ReceiptLineInput {
  name: string;
  quantity: number;
  unitPriceFormatted: string;
  lineTotalFormatted: string;
  modifiers?: string[];
  discountFormatted?: string | null;
}

export interface PrintableReceiptPayload {
  restaurantName: string;
  address?: string | null;
  phone?: string | null;
  gstin?: string | null;
  fssaiNumber?: string | null;
  billNumber?: string | null;
  tableName?: string | null;
  orderType?: string | null;
  dateTimeText: string;
  statusLabel?: string;
  customerName?: string | null;
  paymentMethod?: string | null;
  items: ReceiptLineInput[];
  subtotalFormatted: string;
  discountFormatted?: string | null;
  serviceChargeFormatted?: string | null;
  taxLines?: Array<{ label: string; amountFormatted: string }>;
  roundOffFormatted?: string | null;
  totalFormatted: string;
  footerText?: string | null;
  qrPayload?: string | null;
  barcodePayload?: string | null;
  logoDataUrl?: string | null;
  paperWidth: '58mm' | '80mm';
  columnsOverride?: number;
  alignment?: 'LEFT' | 'CENTER';
  showLogo?: boolean;
  showAddress?: boolean;
  showInvoiceNumber?: boolean;
  showPaymentDetails?: boolean;
  showGst?: boolean;
  showQrCode?: boolean;
  showBarcode?: boolean;
  enableCutCommand?: boolean;
  cutType?: 'PARTIAL' | 'FULL' | 'NONE';
  openCashDrawer?: boolean;
  characterSpacing?: number;
  lineSpacing?: number;
  injectInvalidCommand?: boolean;
  underlineHeader?: boolean;
  copies?: number;
}

export interface CompiledPrintPayload {
  protocol: PrinterProtocolType;
  paperWidth: '58mm' | '80mm';
  columnsPerLine: number;
  plainLines: string[];
  escPosBase64: string | null;
  usesImageFallbackForUnicode: boolean;
  unicodeFallbackReason: string | null;
  skippedUnsupportedFeatures: string[];
}

export function getColumnsForPaperWidth(paperWidth: '58mm' | '80mm'): number {
  return paperWidth === '58mm' ? 32 : 48;
}

export function containsNonAsciiScript(text: string): boolean {
  // Detects Tamil (\u0B80-\u0BFF) and other non-Latin / non-ASCII characters (excluding ₹ which maps cleanly or Rs.)
  return /[^\x20-\x7E\r\n₹]/.test(text);
}

export function sanitizeEscPosText(text: string, encoding: string): {
  text: string;
  requiredRasterFallback: boolean;
} {
  const hasIndicOrUnicode = containsNonAsciiScript(text);
  // Normalize INR symbol ₹ -> Rs. on 8-bit ESC/POS codepages so thermal printers never print '?'
  let normalized = text.replace(/₹/g, 'Rs.');
  if (encoding.toUpperCase() !== 'UTF-8' && hasIndicOrUnicode) {
    normalized = normalized.replace(/[^\x20-\x7E]/g, '?');
  }
  return {
    text: normalized,
    requiredRasterFallback: hasIndicOrUnicode && encoding.toUpperCase() !== 'UTF-8',
  };
}

export function wrapThermalText(text: string, maxCols: number): string[] {
  const clean = text.replace(/\r/g, '').trim();
  if (!clean) return [];
  const paragraphs = clean.split('\n');
  const out: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';
    for (const word of words) {
      if (word.length > maxCols) {
        if (current) {
          out.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += maxCols) {
          out.push(word.slice(i, i + maxCols));
        }
        continue;
      }
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxCols) {
        current += ` ${word}`;
      } else {
        out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

export function formatThermalColumns(left: string, right: string, maxCols: number): string {
  const cleanRight = right.trim();
  const minGap = 1;
  const maxLeft = Math.max(4, maxCols - cleanRight.length - minGap);
  const cleanLeft = left.trim().slice(0, maxLeft);
  const spaces = Math.max(1, maxCols - cleanLeft.length - cleanRight.length);
  return `${cleanLeft}${' '.repeat(spaces)}${cleanRight}`;
}

function bytesToBase64(bytes: number[]): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] & 0xff);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  // Node fallback
  return Buffer.from(bytes).toString('base64');
}

function pushAscii(buf: number[], text: string) {
  for (let i = 0; i < text.length; i++) {
    buf.push(text.charCodeAt(i) & 0xff);
  }
}

function pushLine(buf: number[], text: string) {
  pushAscii(buf, text);
  buf.push(0x0a);
}

function appendEscPosQrCode(buf: number[], data: string) {
  const utf8Bytes = Array.from(new TextEncoder().encode(data));
  const len = utf8Bytes.length + 3;
  const pL = len & 0xff;
  const pH = (len >> 8) & 0xff;

  // Model 2
  buf.push(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
  // Module size = 5
  buf.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x05);
  // Error correction M
  buf.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
  // Store data
  buf.push(0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30, ...utf8Bytes);
  // Print QR
  buf.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
}

export function compileReceiptPrintPayload(
  receipt: PrintableReceiptPayload,
  options: {
    protocol: PrinterProtocolType;
    capabilities: PrinterCapabilitiesProfile;
  }
): CompiledPrintPayload {
  const cols = getColumnsForPaperWidth(receipt.paperWidth);
  const sep = '-'.repeat(cols);
  const { protocol, capabilities } = options;
  const encoding = capabilities.characterEncoding || 'CP437';
  const skipped: string[] = [];

  const allText = [
    receipt.restaurantName,
    receipt.address || '',
    receipt.customerName || '',
    receipt.footerText || '',
    ...receipt.items.map((it) => it.name),
  ].join('\n');

  const usesNonAscii = containsNonAsciiScript(allText);
  const usesImageFallbackForUnicode =
    usesNonAscii &&
    protocol !== 'BROWSER' &&
    protocol !== 'WINDOWS_DRIVER' &&
    encoding.toUpperCase() !== 'UTF-8';

  const sanitize = (str: string) =>
    protocol === 'BROWSER' || protocol === 'WINDOWS_DRIVER'
      ? str
      : sanitizeEscPosText(str, encoding).text;

  const plainLines: string[] = [];
  plainLines.push(receipt.restaurantName.toUpperCase());
  if (receipt.showAddress !== false && receipt.address) {
    plainLines.push(...wrapThermalText(receipt.address, cols));
  }
  if (receipt.phone) plainLines.push(`Tel: ${receipt.phone}`);
  if (receipt.gstin) plainLines.push(`GSTIN: ${receipt.gstin}`);
  if (receipt.fssaiNumber) plainLines.push(`FSSAI: ${receipt.fssaiNumber}`);
  plainLines.push(sep);

  if (receipt.showInvoiceNumber !== false && receipt.billNumber) {
    plainLines.push(formatThermalColumns('Bill No:', receipt.billNumber, cols));
  }
  plainLines.push(formatThermalColumns('Date:', receipt.dateTimeText, cols));
  if (receipt.customerName) {
    plainLines.push(formatThermalColumns('Customer:', receipt.customerName, cols));
  }
  if (receipt.showPaymentDetails !== false && receipt.paymentMethod) {
    plainLines.push(formatThermalColumns('Paid By:', receipt.paymentMethod, cols));
  }
  if (receipt.statusLabel) {
    plainLines.push(formatThermalColumns('Status:', receipt.statusLabel, cols));
  }

  plainLines.push(sep);
  plainLines.push(formatThermalColumns('ITEM', 'AMOUNT', cols));
  plainLines.push(sep);

  for (const item of receipt.items) {
    const nameLines = wrapThermalText(item.name, cols);
    for (const nl of nameLines) plainLines.push(nl);
    plainLines.push(
      formatThermalColumns(
        `  ${item.quantity} x ${item.unitPriceFormatted}`,
        item.lineTotalFormatted,
        cols
      )
    );
  }

  plainLines.push(sep);
  plainLines.push(formatThermalColumns('Subtotal:', receipt.subtotalFormatted, cols));
  if (receipt.discountFormatted) {
    plainLines.push(formatThermalColumns('Discount:', receipt.discountFormatted, cols));
  }
  for (const tax of receipt.taxLines || []) {
    plainLines.push(formatThermalColumns(`${tax.label}:`, tax.amountFormatted, cols));
  }
  if (receipt.roundOffFormatted) {
    plainLines.push(formatThermalColumns('Round Off:', receipt.roundOffFormatted, cols));
  }
  plainLines.push(sep);
  plainLines.push(formatThermalColumns('GRAND TOTAL:', receipt.totalFormatted, cols));
  plainLines.push(sep);

  if (receipt.footerText) {
    plainLines.push(...wrapThermalText(receipt.footerText, cols));
  }

  if (protocol === 'BROWSER' || protocol === 'WINDOWS_DRIVER') {
    return {
      protocol,
      paperWidth: receipt.paperWidth,
      columnsPerLine: cols,
      plainLines,
      escPosBase64: null,
      usesImageFallbackForUnicode: false,
      unicodeFallbackReason: null,
      skippedUnsupportedFeatures: skipped,
    };
  }

  // Binary command build for ESC_POS (and Star Line compatible subset for STAR_PRNT)
  const buf: number[] = [];
  // Initialize ESC @
  buf.push(0x1b, 0x40);

  // Alignment
  const alignByte = receipt.alignment === 'LEFT' ? 0x00 : 0x01;
  if (capabilities.supportsAlignment) {
    buf.push(0x1b, 0x61, alignByte);
  } else {
    skipped.push('Alignment');
  }

  // Title Bold + Double height
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
  if (capabilities.supportsFontSize) buf.push(0x1d, 0x21, 0x01);
  pushLine(buf, sanitize(receipt.restaurantName.toUpperCase()));
  if (capabilities.supportsFontSize) buf.push(0x1d, 0x21, 0x00);
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);

  if (receipt.showAddress !== false && receipt.address) {
    for (const line of wrapThermalText(sanitize(receipt.address), cols)) {
      pushLine(buf, line);
    }
  }
  if (receipt.phone) pushLine(buf, sanitize(`Tel: ${receipt.phone}`));
  if (receipt.gstin) pushLine(buf, sanitize(`GSTIN: ${receipt.gstin}`));
  if (receipt.fssaiNumber) pushLine(buf, sanitize(`FSSAI: ${receipt.fssaiNumber}`));

  // Reset Left align for body
  if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x00);
  pushLine(buf, sep);

  if (receipt.showInvoiceNumber !== false && receipt.billNumber) {
    pushLine(buf, sanitize(formatThermalColumns('Bill No:', receipt.billNumber, cols)));
  }
  pushLine(buf, sanitize(formatThermalColumns('Date:', receipt.dateTimeText, cols)));
  if (receipt.customerName) {
    pushLine(buf, sanitize(formatThermalColumns('Customer:', receipt.customerName, cols)));
  }
  if (receipt.showPaymentDetails !== false && receipt.paymentMethod) {
    pushLine(buf, sanitize(formatThermalColumns('Paid By:', receipt.paymentMethod, cols)));
  }
  pushLine(buf, sep);
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
  pushLine(buf, formatThermalColumns('ITEM', 'AMOUNT', cols));
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);
  pushLine(buf, sep);

  for (const item of receipt.items) {
    for (const nl of wrapThermalText(sanitize(item.name), cols)) {
      pushLine(buf, nl);
    }
    pushLine(
      buf,
      sanitize(
        formatThermalColumns(
          `  ${item.quantity} x ${item.unitPriceFormatted}`,
          item.lineTotalFormatted,
          cols
        )
      )
    );
  }

  pushLine(buf, sep);
  pushLine(buf, sanitize(formatThermalColumns('Subtotal:', receipt.subtotalFormatted, cols)));
  if (receipt.discountFormatted) {
    pushLine(buf, sanitize(formatThermalColumns('Discount:', receipt.discountFormatted, cols)));
  }
  for (const tax of receipt.taxLines || []) {
    pushLine(buf, sanitize(formatThermalColumns(`${tax.label}:`, tax.amountFormatted, cols)));
  }
  if (receipt.roundOffFormatted) {
    pushLine(buf, sanitize(formatThermalColumns('Round Off:', receipt.roundOffFormatted, cols)));
  }
  pushLine(buf, sep);

  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
  pushLine(buf, sanitize(formatThermalColumns('GRAND TOTAL:', receipt.totalFormatted, cols)));
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);
  pushLine(buf, sep);

  if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, alignByte);
  if (receipt.footerText) {
    for (const fl of wrapThermalText(sanitize(receipt.footerText), cols)) {
      pushLine(buf, fl);
    }
  }

  // Optional QR code gated strictly by capability + setting
  if (receipt.showQrCode && receipt.qrPayload) {
    if (capabilities.supportsQrCode && protocol === 'ESC_POS') {
      buf.push(0x0a);
      if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x01);
      appendEscPosQrCode(buf, receipt.qrPayload);
      buf.push(0x0a);
    } else {
      skipped.push('QR code');
    }
  }

  // Feed 3 lines before cut
  buf.push(0x0a, 0x0a, 0x0a);

  if (receipt.enableCutCommand !== false) {
    if (capabilities.supportsCut) {
      buf.push(0x1d, 0x56, 0x42, 0x00); // GS V B 0 partial cut with feed
    } else {
      skipped.push('Auto-cut');
    }
  }

  return {
    protocol,
    paperWidth: receipt.paperWidth,
    columnsPerLine: cols,
    plainLines,
    escPosBase64: bytesToBase64(buf),
    usesImageFallbackForUnicode,
    unicodeFallbackReason: usesImageFallbackForUnicode
      ? `Detected non-ASCII characters (e.g. Tamil) with ${encoding} printer profile; image-based raster print recommended to avoid garbled characters.`
      : null,
    skippedUnsupportedFeatures: skipped,
  };
}

export function buildConnectionTestReceipt(params: {
  restaurantName: string;
  dateTimeText: string;
  paperWidth: '58mm' | '80mm';
  connectionType: PrinterConnectionType;
  protocol: PrinterProtocolType;
  capabilities: PrinterCapabilitiesProfile;
  enableCutCommand?: boolean;
}): CompiledPrintPayload {
  return compileReceiptPrintPayload(
    {
      restaurantName: params.restaurantName,
      billNumber: 'CONNECTION-TEST',
      dateTimeText: params.dateTimeText,
      statusLabel: 'TEST SUCCESSFUL',
      items: [
        {
          name: 'KANAK POS - Printer Connection Test',
          quantity: 1,
          unitPriceFormatted: params.connectionType,
          lineTotalFormatted: params.paperWidth,
        },
        {
          name: 'Paper & Alignment Check',
          quantity: 1,
          unitPriceFormatted: params.protocol,
          lineTotalFormatted: 'OK',
        },
      ],
      subtotalFormatted: 'READY',
      totalFormatted: 'CONNECTED',
      footerText: 'KANAK POS Printer Test Successful. Receipt layout verified.',
      qrPayload: `KANAK-POS-TEST:${params.restaurantName}:${params.paperWidth}`,
      paperWidth: params.paperWidth,
      alignment: 'CENTER',
      showAddress: false,
      showInvoiceNumber: true,
      showPaymentDetails: false,
      showQrCode: true,
      enableCutCommand: params.enableCutCommand ?? params.capabilities.supportsCut,
    },
    {
      protocol: params.protocol,
      capabilities: params.capabilities,
    }
  );
}

// ---------------------------------------------------------------------------
// Virtual Thermal Printer Lab — Structured ESC/POS Encoder, Parser & Interpreter
// ---------------------------------------------------------------------------

export interface EscPosCommandEntry {
  index: number;
  offset: number;
  name: string;
  opcode: string;
  hexBytes: string;
  byteCount: number;
  description: string;
  status: 'EXECUTED' | 'SKIPPED' | 'ERROR';
  errorMessage?: string | null;
}

export interface VirtualRenderedLine {
  id: string;
  kind: 'TEXT' | 'SEPARATOR' | 'LOGO' | 'QR' | 'BARCODE' | 'CUT' | 'BLANK';
  text: string;
  align: 'LEFT' | 'CENTER' | 'RIGHT';
  bold: boolean;
  underline: boolean;
  doubleWidth: boolean;
  doubleHeight: boolean;
  charSpacing: number;
  lineSpacing: number;
  cutMode?: 'PARTIAL' | 'FULL';
  payload?: string;
  overflowed?: boolean;
}

export interface VirtualRenderedReceipt {
  columnsPerLine: number;
  paperWidth: '58mm' | '80mm';
  lines: VirtualRenderedLine[];
  cashDrawerPulsed: boolean;
  cutExecuted: 'NONE' | 'PARTIAL' | 'FULL';
  statusQueried: boolean;
  overflowWarnings: string[];
  errors: string[];
}

export interface VirtualEscPosCompilation {
  bytes: number[];
  hexDump: string;
  base64: string;
  columnsPerLine: number;
  commands: EscPosCommandEntry[];
  rendered: VirtualRenderedReceipt;
  plainLines: string[];
  skippedUnsupportedFeatures: string[];
}

function toHexString(bytes: number[]): string {
  return bytes.map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

function appendEscPosBarcodeCode128(buf: number[], value: string) {
  const ascii = value.replace(/[^\x20-\x7E]/g, '').slice(0, 24) || 'KANAKPOS';
  const payload = `{B${ascii}`;
  const dataBytes = Array.from(payload).map((ch) => ch.charCodeAt(0) & 0xff);
  // GS H 2 (HRI below), GS h 48 (height), GS w 2 (width), GS k 73 len ...data
  buf.push(0x1d, 0x48, 0x02);
  buf.push(0x1d, 0x68, 0x30);
  buf.push(0x1d, 0x77, 0x02);
  buf.push(0x1d, 0x6b, 0x49, dataBytes.length, ...dataBytes);
}

function appendEscPosRasterLogoPlaceholder(buf: number[]) {
  // Minimal GS v 0 raster bitmap header: 16px wide (2 bytes) x 4 rows
  buf.push(0x1d, 0x76, 0x30, 0x00, 0x02, 0x00, 0x04, 0x00);
  buf.push(0xff, 0xff, 0x81, 0x81, 0x81, 0x81, 0xff, 0xff);
}

/**
 * Builds a complete, authentic ESC/POS byte stream from a receipt document model
 * and passes those exact bytes through `parseEscPosByteStream` + `interpretEscPosByteStream`
 * so the simulated output is genuinely driven by the binary ESC/POS stream.
 */
export function buildVirtualEscPosReceipt(
  receipt: PrintableReceiptPayload,
  capabilities: PrinterCapabilitiesProfile
): VirtualEscPosCompilation {
  const cols =
    typeof receipt.columnsOverride === 'number' && receipt.columnsOverride >= 24
      ? Math.min(64, Math.floor(receipt.columnsOverride))
      : getColumnsForPaperWidth(receipt.paperWidth);
  const sep = '-'.repeat(cols);
  const encoding = capabilities.characterEncoding || 'CP437';
  const skipped: string[] = [];
  const sanitize = (s: string) => sanitizeEscPosText(s, encoding).text;
  const alignByte = receipt.alignment === 'LEFT' ? 0x00 : 0x01;

  const buf: number[] = [];

  // 1. Real-time status query (DLE EOT 1) & Printer Init (ESC @)
  buf.push(0x10, 0x04, 0x01);
  buf.push(0x1b, 0x40);

  // 2. Character & Line Spacing
  const charSpacing = Math.max(0, Math.min(12, Math.floor(receipt.characterSpacing ?? 0)));
  if (charSpacing > 0) {
    buf.push(0x1b, 0x20, charSpacing);
  }
  const lineSpacing = Math.max(18, Math.min(60, Math.floor(receipt.lineSpacing ?? 30)));
  if (lineSpacing !== 30) {
    buf.push(0x1b, 0x33, lineSpacing);
  } else {
    buf.push(0x1b, 0x32);
  }

  // 3. Optional Raster Bitmap Logo
  if (receipt.showLogo) {
    if (capabilities.supportsImage) {
      if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x01);
      appendEscPosRasterLogoPlaceholder(buf);
      buf.push(0x0a);
    } else {
      skipped.push('Bitmap logo');
    }
  }

  // 4. Optional simulated invalid ESC/POS opcode injection for error testing
  if (receipt.injectInvalidCommand) {
    buf.push(0x1b, 0xff, 0x99);
  }

  // 5. Header (Alignment + Bold + Double Size + Optional Underline)
  if (capabilities.supportsAlignment) {
    buf.push(0x1b, 0x61, alignByte);
  } else {
    skipped.push('Alignment');
  }
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
  if (capabilities.supportsFontSize) buf.push(0x1d, 0x21, 0x11);
  if (receipt.underlineHeader) buf.push(0x1b, 0x2d, 0x01);
  for (const nl of wrapThermalText(sanitize(receipt.restaurantName.toUpperCase()), Math.max(12, Math.floor(cols / 2)))) {
    pushLine(buf, nl);
  }
  if (receipt.underlineHeader) buf.push(0x1b, 0x2d, 0x00);
  if (capabilities.supportsFontSize) buf.push(0x1d, 0x21, 0x00);
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);

  if (receipt.showAddress !== false && receipt.address) {
    for (const line of wrapThermalText(sanitize(receipt.address), cols)) {
      pushLine(buf, line);
    }
  }
  if (receipt.phone) pushLine(buf, sanitize(`Tel: ${receipt.phone}`));
  if (receipt.showGst !== false && receipt.gstin) {
    pushLine(buf, sanitize(`GSTIN: ${receipt.gstin}`));
  }
  if (receipt.fssaiNumber) pushLine(buf, sanitize(`FSSAI: ${receipt.fssaiNumber}`));

  // Reset Left Align for structured body
  if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x00);
  pushLine(buf, sep);

  if (receipt.showInvoiceNumber !== false && receipt.billNumber) {
    pushLine(buf, sanitize(formatThermalColumns('Bill No:', receipt.billNumber, cols)));
  }
  pushLine(buf, sanitize(formatThermalColumns('Date:', receipt.dateTimeText, cols)));
  if (receipt.orderType) {
    const label = receipt.tableName ? `${receipt.orderType} (${receipt.tableName})` : receipt.orderType;
    pushLine(buf, sanitize(formatThermalColumns('Order:', label, cols)));
  }
  if (receipt.customerName) {
    pushLine(buf, sanitize(formatThermalColumns('Customer:', receipt.customerName, cols)));
  }
  if (receipt.showPaymentDetails !== false && receipt.paymentMethod) {
    pushLine(buf, sanitize(formatThermalColumns('Paid By:', receipt.paymentMethod, cols)));
  }
  if (receipt.statusLabel) {
    pushLine(buf, sanitize(formatThermalColumns('Status:', receipt.statusLabel, cols)));
  }

  pushLine(buf, sep);
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
  pushLine(buf, formatThermalColumns('ITEM', 'AMOUNT', cols));
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);
  pushLine(buf, sep);

  for (const item of receipt.items) {
    for (const nl of wrapThermalText(sanitize(item.name), cols)) {
      pushLine(buf, nl);
    }
    pushLine(
      buf,
      sanitize(
        formatThermalColumns(
          `  ${item.quantity} x ${item.unitPriceFormatted}`,
          item.lineTotalFormatted,
          cols
        )
      )
    );
    if (item.modifiers?.length) {
      for (const mod of item.modifiers) {
        for (const ml of wrapThermalText(sanitize(`  + ${mod}`), cols)) {
          pushLine(buf, ml);
        }
      }
    }
    if (item.discountFormatted) {
      pushLine(buf, sanitize(formatThermalColumns('  Item Disc:', item.discountFormatted, cols)));
    }
  }

  pushLine(buf, sep);
  pushLine(buf, sanitize(formatThermalColumns('Subtotal:', receipt.subtotalFormatted, cols)));
  if (receipt.discountFormatted) {
    pushLine(buf, sanitize(formatThermalColumns('Discount:', receipt.discountFormatted, cols)));
  }
  if (receipt.serviceChargeFormatted) {
    pushLine(
      buf,
      sanitize(formatThermalColumns('Service Chg:', receipt.serviceChargeFormatted, cols))
    );
  }
  if (receipt.showGst !== false) {
    for (const tax of receipt.taxLines || []) {
      pushLine(buf, sanitize(formatThermalColumns(`${tax.label}:`, tax.amountFormatted, cols)));
    }
  }
  if (receipt.roundOffFormatted) {
    pushLine(buf, sanitize(formatThermalColumns('Round Off:', receipt.roundOffFormatted, cols)));
  }
  pushLine(buf, sep);

  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
  if (capabilities.supportsFontSize) buf.push(0x1d, 0x21, 0x01); // Double height total
  pushLine(buf, sanitize(formatThermalColumns('GRAND TOTAL', receipt.totalFormatted, cols)));
  if (capabilities.supportsFontSize) buf.push(0x1d, 0x21, 0x00);
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);
  pushLine(buf, sep);

  // Footer
  if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, alignByte);
  if (receipt.footerText) {
    for (const fl of wrapThermalText(sanitize(receipt.footerText), cols)) {
      pushLine(buf, fl);
    }
  }

  // QR Code
  if (receipt.showQrCode && receipt.qrPayload) {
    if (capabilities.supportsQrCode) {
      buf.push(0x0a);
      if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x01);
      appendEscPosQrCode(buf, receipt.qrPayload);
      buf.push(0x0a);
    } else {
      skipped.push('QR code');
    }
  }

  // Barcode
  if (receipt.showBarcode && receipt.barcodePayload) {
    if (capabilities.supportsBarcode) {
      buf.push(0x0a);
      if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x01);
      appendEscPosBarcodeCode128(buf, receipt.barcodePayload);
      buf.push(0x0a);
    } else {
      skipped.push('Barcode');
    }
  }

  // Cash drawer pulse
  if (receipt.openCashDrawer) {
    if (capabilities.supportsCashDrawer) {
      buf.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
    } else {
      skipped.push('Cash drawer pulse');
    }
  }

  // Feed 2 lines
  buf.push(0x0a, 0x0a);

  // Cut command
  const cutType = receipt.cutType ?? (receipt.enableCutCommand === false ? 'NONE' : 'PARTIAL');
  if (cutType !== 'NONE') {
    if (capabilities.supportsCut) {
      if (cutType === 'FULL') {
        buf.push(0x1d, 0x56, 0x00);
      } else {
        buf.push(0x1d, 0x56, 0x42, 0x00);
      }
    } else {
      skipped.push('Auto-cut');
    }
  }

  const parsed = interpretEscPosByteStream(buf, {
    paperWidth: receipt.paperWidth,
    columnsPerLine: cols,
  });

  const plainLines = parsed.rendered.lines
    .filter((l) => l.kind === 'TEXT' || l.kind === 'SEPARATOR')
    .map((l) => l.text);

  return {
    bytes: buf,
    hexDump: toHexString(buf),
    base64: bytesToBase64(buf),
    columnsPerLine: cols,
    commands: parsed.commands,
    rendered: parsed.rendered,
    plainLines,
    skippedUnsupportedFeatures: skipped,
  };
}

/**
 * Low-level binary ESC/POS stream parser and stateful virtual thermal printer interpreter.
 */
export function interpretEscPosByteStream(
  rawBytes: number[] | Uint8Array,
  options: {
    paperWidth: '58mm' | '80mm';
    columnsPerLine?: number;
  }
): {
  commands: EscPosCommandEntry[];
  rendered: VirtualRenderedReceipt;
} {
  const bytes = Array.isArray(rawBytes) ? rawBytes : Array.from(rawBytes);
  const cols = options.columnsPerLine ?? getColumnsForPaperWidth(options.paperWidth);
  const commands: EscPosCommandEntry[] = [];
  const lines: VirtualRenderedLine[] = [];
  const overflowWarnings: string[] = [];
  const errors: string[] = [];

  let align: 'LEFT' | 'CENTER' | 'RIGHT' = 'LEFT';
  let bold = false;
  let underline = false;
  let doubleWidth = false;
  let doubleHeight = false;
  let charSpacing = 0;
  let lineSpacing = 30;
  let cashDrawerPulsed = false;
  let cutExecuted: 'NONE' | 'PARTIAL' | 'FULL' = 'NONE';
  let statusQueried = false;

  let textBuf: number[] = [];
  let textStartOffset = 0;
  let cmdIdx = 0;
  let lineCounter = 0;

  const flushText = (withNewline: boolean) => {
    if (textBuf.length === 0) {
      if (withNewline) {
        lines.push({
          id: `ln_${lineCounter++}`,
          kind: 'BLANK',
          text: '',
          align,
          bold,
          underline,
          doubleWidth,
          doubleHeight,
          charSpacing,
          lineSpacing,
        });
        commands.push({
          index: cmdIdx++,
          offset: textStartOffset,
          name: 'LF',
          opcode: '0A',
          hexBytes: '0A',
          byteCount: 1,
          description: 'Print and line feed',
          status: 'EXECUTED',
        });
      }
      return;
    }

    const decoded = String.fromCharCode(...textBuf.map((b) => b & 0xff));
    const effCols = doubleWidth ? Math.max(8, Math.floor(cols / 2)) : cols;
    const isSeparator = decoded.length >= 16 && /^-+$/.test(decoded.trim());
    const overflowed = decoded.length > effCols;
    if (overflowed) {
      overflowWarnings.push(
        `Line "${decoded.slice(0, 22)}..." (${decoded.length} chars) exceeds ${effCols} cols`
      );
    }

    lines.push({
      id: `ln_${lineCounter++}`,
      kind: isSeparator ? 'SEPARATOR' : 'TEXT',
      text: decoded,
      align,
      bold,
      underline,
      doubleWidth,
      doubleHeight,
      charSpacing,
      lineSpacing,
      overflowed,
    });

    const rawSlice = withNewline ? [...textBuf, 0x0a] : [...textBuf];
    commands.push({
      index: cmdIdx++,
      offset: textStartOffset,
      name: isSeparator ? 'SEPARATOR_LINE' : 'TEXT_LINE',
      opcode: 'ASCII',
      hexBytes: toHexString(rawSlice.slice(0, 24)) + (rawSlice.length > 24 ? ' ...' : ''),
      byteCount: rawSlice.length,
      description: `Print text (${decoded.length} chars${bold ? ', bold' : ''}${doubleWidth ? ', 2W' : ''}${doubleHeight ? ', 2H' : ''})`,
      status: 'EXECUTED',
    });

    textBuf = [];
  };

  let i = 0;
  let qrPendingData: string | null = null;
  let barcodeHeight = 48;

  while (i < bytes.length) {
    const b = bytes[i] & 0xff;

    // DLE EOT n (Real-time status query)
    if (b === 0x10 && i + 2 < bytes.length && (bytes[i + 1] & 0xff) === 0x04) {
      flushText(false);
      const n = bytes[i + 2] & 0xff;
      statusQueried = true;
      commands.push({
        index: cmdIdx++,
        offset: i,
        name: 'DLE EOT',
        opcode: '10 04',
        hexBytes: toHexString([0x10, 0x04, n]),
        byteCount: 3,
        description: `Real-time printer status query (n=${n})`,
        status: 'EXECUTED',
      });
      i += 3;
      continue;
    }

    // ESC (0x1B) commands
    if (b === 0x1b) {
      flushText(false);
      const next = bytes[i + 1] !== undefined ? bytes[i + 1] & 0xff : null;
      if (next === null) {
        const msg = `Truncated ESC sequence at byte offset ${i}`;
        errors.push(msg);
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'TRUNCATED_ESC',
          opcode: '1B',
          hexBytes: '1B',
          byteCount: 1,
          description: 'Incomplete ESC command',
          status: 'ERROR',
          errorMessage: msg,
        });
        break;
      }

      if (next === 0x40) {
        // ESC @ Initialize
        align = 'LEFT';
        bold = false;
        underline = false;
        doubleWidth = false;
        doubleHeight = false;
        charSpacing = 0;
        lineSpacing = 30;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'ESC @',
          opcode: '1B 40',
          hexBytes: '1B 40',
          byteCount: 2,
          description: 'Initialize printer & reset formatting registers',
          status: 'EXECUTED',
        });
        i += 2;
        continue;
      }

      if (next === 0x61 && i + 2 < bytes.length) {
        const n = bytes[i + 2] & 0xff;
        align = n === 1 || n === 49 ? 'CENTER' : n === 2 || n === 50 ? 'RIGHT' : 'LEFT';
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'ESC a',
          opcode: '1B 61',
          hexBytes: toHexString([0x1b, 0x61, n]),
          byteCount: 3,
          description: `Set text alignment -> ${align}`,
          status: 'EXECUTED',
        });
        i += 3;
        continue;
      }

      if (next === 0x45 && i + 2 < bytes.length) {
        const n = bytes[i + 2] & 0xff;
        bold = (n & 1) === 1;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'ESC E',
          opcode: '1B 45',
          hexBytes: toHexString([0x1b, 0x45, n]),
          byteCount: 3,
          description: `Emphasized / Bold mode -> ${bold ? 'ON' : 'OFF'}`,
          status: 'EXECUTED',
        });
        i += 3;
        continue;
      }

      if (next === 0x2d && i + 2 < bytes.length) {
        const n = bytes[i + 2] & 0xff;
        underline = n > 0 && n !== 48;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'ESC -',
          opcode: '1B 2D',
          hexBytes: toHexString([0x1b, 0x2d, n]),
          byteCount: 3,
          description: `Underline mode -> ${underline ? 'ON' : 'OFF'}`,
          status: 'EXECUTED',
        });
        i += 3;
        continue;
      }

      if (next === 0x20 && i + 2 < bytes.length) {
        const n = bytes[i + 2] & 0xff;
        charSpacing = n;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'ESC SP',
          opcode: '1B 20',
          hexBytes: toHexString([0x1b, 0x20, n]),
          byteCount: 3,
          description: `Right-side character spacing -> ${n} dots`,
          status: 'EXECUTED',
        });
        i += 3;
        continue;
      }

      if (next === 0x32) {
        lineSpacing = 30;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'ESC 2',
          opcode: '1B 32',
          hexBytes: '1B 32',
          byteCount: 2,
          description: 'Select default line spacing (1/6 inch)',
          status: 'EXECUTED',
        });
        i += 2;
        continue;
      }

      if (next === 0x33 && i + 2 < bytes.length) {
        const n = bytes[i + 2] & 0xff;
        lineSpacing = n;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'ESC 3',
          opcode: '1B 33',
          hexBytes: toHexString([0x1b, 0x33, n]),
          byteCount: 3,
          description: `Set custom line spacing -> ${n} dots`,
          status: 'EXECUTED',
        });
        i += 3;
        continue;
      }

      if (next === 0x70 && i + 4 < bytes.length) {
        const slice = bytes.slice(i, i + 5);
        cashDrawerPulsed = true;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'ESC p',
          opcode: '1B 70',
          hexBytes: toHexString(slice),
          byteCount: 5,
          description: `Generate cash drawer kick pulse (pin=${slice[2]})`,
          status: 'EXECUTED',
        });
        i += 5;
        continue;
      }

      // Unknown / unsupported ESC opcode
      const badSlice = bytes.slice(i, Math.min(bytes.length, i + 3));
      const msg = `Unsupported or invalid ESC/POS command (${toHexString(badSlice)}) at offset ${i}`;
      errors.push(msg);
      commands.push({
        index: cmdIdx++,
        offset: i,
        name: 'INVALID_ESC_CMD',
        opcode: toHexString(badSlice.slice(0, 2)),
        hexBytes: toHexString(badSlice),
        byteCount: badSlice.length,
        description: 'Unrecognized ESC/POS command',
        status: 'ERROR',
        errorMessage: msg,
      });
      i += badSlice.length;
      continue;
    }

    // GS (0x1D) commands
    if (b === 0x1d) {
      flushText(false);
      const next = bytes[i + 1] !== undefined ? bytes[i + 1] & 0xff : null;
      if (next === null) break;

      if (next === 0x21 && i + 2 < bytes.length) {
        const n = bytes[i + 2] & 0xff;
        doubleWidth = ((n >> 4) & 0x07) >= 1;
        doubleHeight = (n & 0x07) >= 1;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'GS !',
          opcode: '1D 21',
          hexBytes: toHexString([0x1d, 0x21, n]),
          byteCount: 3,
          description: `Character size -> ${doubleWidth ? '2xW' : '1xW'} / ${doubleHeight ? '2xH' : '1xH'}`,
          status: 'EXECUTED',
        });
        i += 3;
        continue;
      }

      if ((next === 0x48 || next === 0x68 || next === 0x77) && i + 2 < bytes.length) {
        const n = bytes[i + 2] & 0xff;
        if (next === 0x68) barcodeHeight = n;
        const cmdName = next === 0x48 ? 'GS H' : next === 0x68 ? 'GS h' : 'GS w';
        const desc =
          next === 0x48
            ? `Barcode HRI position -> ${n}`
            : next === 0x68
              ? `Barcode height -> ${barcodeHeight} dots`
              : `Barcode module width -> ${n}`;
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: cmdName,
          opcode: `1D ${next.toString(16).toUpperCase()}`,
          hexBytes: toHexString([0x1d, next, n]),
          byteCount: 3,
          description: desc,
          status: 'EXECUTED',
        });
        i += 3;
        continue;
      }

      if (next === 0x6b && i + 3 < bytes.length) {
        // GS k m len ...
        const m = bytes[i + 2] & 0xff;
        const len = bytes[i + 3] & 0xff;
        const rawSlice = bytes.slice(i, i + 4 + len);
        const rawStr = String.fromCharCode(...bytes.slice(i + 4, i + 4 + len));
        const cleanCode = rawStr.replace(/^\{B/, '');
        lines.push({
          id: `ln_${lineCounter++}`,
          kind: 'BARCODE',
          text: cleanCode,
          payload: cleanCode,
          align,
          bold: false,
          underline: false,
          doubleWidth: false,
          doubleHeight: false,
          charSpacing,
          lineSpacing,
        });
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'GS k',
          opcode: '1D 6B',
          hexBytes: toHexString(rawSlice.slice(0, 14)) + (rawSlice.length > 14 ? ' ...' : ''),
          byteCount: rawSlice.length,
          description: `Print Code128 barcode (m=${m}, data="${cleanCode}")`,
          status: 'EXECUTED',
        });
        i += 4 + len;
        continue;
      }

      if (next === 0x76 && i + 7 < bytes.length && (bytes[i + 2] & 0xff) === 0x30) {
        // GS v 0 m xL xH yL yH d1...dk
        const xL = bytes[i + 4] & 0xff;
        const xH = bytes[i + 5] & 0xff;
        const yL = bytes[i + 6] & 0xff;
        const yH = bytes[i + 7] & 0xff;
        const widthBytes = xL + (xH << 8);
        const heightDots = yL + (yH << 8);
        const totalData = widthBytes * heightDots;
        const totalCmdLen = 8 + totalData;
        lines.push({
          id: `ln_${lineCounter++}`,
          kind: 'LOGO',
          text: '[RASTER BITMAP LOGO]',
          align,
          bold: false,
          underline: false,
          doubleWidth: false,
          doubleHeight: false,
          charSpacing,
          lineSpacing,
        });
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'GS v 0',
          opcode: '1D 76 30',
          hexBytes: toHexString(bytes.slice(i, i + 8)) + ' ...',
          byteCount: totalCmdLen,
          description: `Print raster bit image (${widthBytes * 8}x${heightDots} px)`,
          status: 'EXECUTED',
        });
        i += totalCmdLen;
        continue;
      }

      if (next === 0x28 && i + 4 < bytes.length && (bytes[i + 2] & 0xff) === 0x6b) {
        // GS ( k pL pH cn fn ...
        const pL = bytes[i + 3] & 0xff;
        const pH = bytes[i + 4] & 0xff;
        const paramLen = pL + (pH << 8);
        const totalCmdLen = 5 + paramLen;
        const fn = bytes[i + 6] ?? 0;
        const slice = bytes.slice(i, i + totalCmdLen);

        let desc = 'QR Code command';
        if (fn === 0x41) desc = 'QR Code: Select Model 2';
        else if (fn === 0x43) desc = `QR Code: Module size = ${bytes[i + 7] ?? 5}`;
        else if (fn === 0x45) desc = 'QR Code: Error correction level M';
        else if (fn === 0x50) {
          const dataBytes = bytes.slice(i + 8, i + totalCmdLen);
          qrPendingData = new TextDecoder().decode(new Uint8Array(dataBytes));
          desc = `QR Code: Store ${dataBytes.length} bytes payload`;
        } else if (fn === 0x51) {
          desc = 'QR Code: Print symbol';
          if (qrPendingData) {
            lines.push({
              id: `ln_${lineCounter++}`,
              kind: 'QR',
              text: qrPendingData,
              payload: qrPendingData,
              align: 'CENTER',
              bold: false,
              underline: false,
              doubleWidth: false,
              doubleHeight: false,
              charSpacing,
              lineSpacing,
            });
          }
        }

        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'GS ( k',
          opcode: `1D 28 6B`,
          hexBytes: toHexString(slice.slice(0, 14)) + (slice.length > 14 ? ' ...' : ''),
          byteCount: totalCmdLen,
          description: desc,
          status: 'EXECUTED',
        });
        i += totalCmdLen;
        continue;
      }

      if (next === 0x56 && i + 2 < bytes.length) {
        const m = bytes[i + 2] & 0xff;
        if ((m === 0x41 || m === 0x42) && i + 3 < bytes.length) {
          const n = bytes[i + 3] & 0xff;
          cutExecuted = 'PARTIAL';
          lines.push({
            id: `ln_${lineCounter++}`,
            kind: 'CUT',
            text: '--- PARTIAL PAPER CUT ---',
            cutMode: 'PARTIAL',
            align: 'CENTER',
            bold: false,
            underline: false,
            doubleWidth: false,
            doubleHeight: false,
            charSpacing,
            lineSpacing,
          });
          commands.push({
            index: cmdIdx++,
            offset: i,
            name: 'GS V',
            opcode: '1D 56',
            hexBytes: toHexString([0x1d, 0x56, m, n]),
            byteCount: 4,
            description: `Feed & Partial Paper Cut (feed=${n})`,
            status: 'EXECUTED',
          });
          i += 4;
          continue;
        }
        cutExecuted = m === 1 || m === 49 ? 'PARTIAL' : 'FULL';
        lines.push({
          id: `ln_${lineCounter++}`,
          kind: 'CUT',
          text: cutExecuted === 'FULL' ? '--- FULL PAPER CUT ---' : '--- PARTIAL PAPER CUT ---',
          cutMode: cutExecuted,
          align: 'CENTER',
          bold: false,
          underline: false,
          doubleWidth: false,
          doubleHeight: false,
          charSpacing,
          lineSpacing,
        });
        commands.push({
          index: cmdIdx++,
          offset: i,
          name: 'GS V',
          opcode: '1D 56',
          hexBytes: toHexString([0x1d, 0x56, m]),
          byteCount: 3,
          description: `${cutExecuted === 'FULL' ? 'Full' : 'Partial'} Paper Cut`,
          status: 'EXECUTED',
        });
        i += 3;
        continue;
      }

      const unknownGs = bytes.slice(i, Math.min(bytes.length, i + 3));
      const msg = `Unsupported GS command (${toHexString(unknownGs)}) at offset ${i}`;
      errors.push(msg);
      commands.push({
        index: cmdIdx++,
        offset: i,
        name: 'INVALID_GS_CMD',
        opcode: toHexString(unknownGs.slice(0, 2)),
        hexBytes: toHexString(unknownGs),
        byteCount: unknownGs.length,
        description: 'Unrecognized GS command',
        status: 'ERROR',
        errorMessage: msg,
      });
      i += unknownGs.length;
      continue;
    }

    // LF (0x0A)
    if (b === 0x0a) {
      flushText(true);
      i += 1;
      textStartOffset = i;
      continue;
    }

    // CR (0x0D) - ignore cleanly
    if (b === 0x0d) {
      i += 1;
      continue;
    }

    if (textBuf.length === 0) {
      textStartOffset = i;
    }
    textBuf.push(b);
    i += 1;
  }

  flushText(false);

  return {
    commands,
    rendered: {
      columnsPerLine: cols,
      paperWidth: options.paperWidth,
      lines,
      cashDrawerPulsed,
      cutExecuted,
      statusQueried,
      overflowWarnings,
      errors,
    },
  };
}

export interface PrintableKotPayload {
  kotNumber: string;
  orderType: string;
  tableName?: string | null;
  dateTimeText: string;
  stationName: string;
  headerTitle?: string;
  specialInstructions?: string | null;
  items: Array<{
    name: string;
    quantity: number;
    modifiers?: string[];
    notes?: string | null;
  }>;
  paperWidth: '58mm' | '80mm';
  fontSize?: 'NORMAL' | 'LARGE';
  showKotNumber?: boolean;
  showOrderType?: boolean;
  showTableNumber?: boolean;
  showTimestamp?: boolean;
  showModifiers?: boolean;
  showSpecialInstructions?: boolean;
  showStationName?: boolean;
  enableCutCommand?: boolean;
  footerText?: string | null;
}

/**
 * Dedicated Kitchen Order Ticket (KOT) ESC/POS compiler — strictly separate from Customer Receipt formatting.
 * Never prints GST, totals, or payment details; highlights table, quantities, modifiers, and kitchen station.
 */
export function compileKotPrintPayload(
  kot: PrintableKotPayload,
  capabilities: PrinterCapabilitiesProfile
): VirtualEscPosCompilation {
  const cols = getColumnsForPaperWidth(kot.paperWidth);
  const sep = '='.repeat(cols);
  const dash = '-'.repeat(cols);
  const sanitize = (s: string) => sanitizeEscPosText(s, capabilities.characterEncoding || 'CP437').text;
  const skipped: string[] = [];
  const buf: number[] = [];

  buf.push(0x1b, 0x40); // ESC @
  if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x01);
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
  if (capabilities.supportsFontSize) {
    buf.push(0x1d, 0x21, kot.fontSize === 'LARGE' ? 0x11 : 0x01);
  }
  pushLine(buf, sanitize((kot.headerTitle || 'KITCHEN ORDER TICKET').toUpperCase()));
  if (capabilities.supportsFontSize) buf.push(0x1d, 0x21, 0x00);
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);

  if (kot.showStationName !== false && kot.stationName) {
    pushLine(buf, sanitize(`[ ${kot.stationName.toUpperCase()} ]`));
  }

  if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x00);
  pushLine(buf, sep);

  if (kot.showKotNumber !== false) {
    pushLine(buf, sanitize(formatThermalColumns('KOT #:', kot.kotNumber, cols)));
  }
  if (kot.showOrderType !== false) {
    pushLine(buf, sanitize(formatThermalColumns('Order Type:', kot.orderType, cols)));
  }
  if (kot.showTableNumber !== false && kot.tableName) {
    if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
    pushLine(buf, sanitize(formatThermalColumns('TABLE:', kot.tableName, cols)));
    if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);
  }
  if (kot.showTimestamp !== false) {
    pushLine(buf, sanitize(formatThermalColumns('Time:', kot.dateTimeText, cols)));
  }

  pushLine(buf, dash);
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
  pushLine(buf, formatThermalColumns('QTY  ITEM', 'NOTE', cols));
  if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);
  pushLine(buf, dash);

  for (const item of kot.items) {
    const qtyPrefix = `${String(item.quantity).padStart(2, ' ')}x `;
    if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
    const wrapped = wrapThermalText(`${qtyPrefix}${sanitize(item.name)}`, cols);
    for (const line of wrapped) pushLine(buf, line);
    if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);

    if (kot.showModifiers !== false && item.modifiers?.length) {
      for (const mod of item.modifiers) {
        for (const ml of wrapThermalText(`    + ${sanitize(mod)}`, cols)) {
          pushLine(buf, ml);
        }
      }
    }
    if (kot.showSpecialInstructions !== false && item.notes) {
      for (const nl of wrapThermalText(`    * ${sanitize(item.notes)}`, cols)) {
        pushLine(buf, nl);
      }
    }
  }

  if (kot.showSpecialInstructions !== false && kot.specialInstructions) {
    pushLine(buf, dash);
    if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x01);
    pushLine(buf, 'SPECIAL INSTRUCTIONS:');
    if (capabilities.supportsBold) buf.push(0x1b, 0x45, 0x00);
    for (const sl of wrapThermalText(sanitize(kot.specialInstructions), cols)) {
      pushLine(buf, sl);
    }
  }

  pushLine(buf, sep);
  if (kot.footerText) {
    if (capabilities.supportsAlignment) buf.push(0x1b, 0x61, 0x01);
    for (const fl of wrapThermalText(sanitize(kot.footerText), cols)) pushLine(buf, fl);
  }
  buf.push(0x0a, 0x0a);

  if (kot.enableCutCommand !== false) {
    if (capabilities.supportsCut) {
      buf.push(0x1d, 0x56, 0x42, 0x00);
    } else {
      skipped.push('Auto-cut');
    }
  }

  const parsed = interpretEscPosByteStream(buf, { paperWidth: kot.paperWidth, columnsPerLine: cols });
  return {
    bytes: buf,
    hexDump: toHexString(buf),
    base64: bytesToBase64(buf),
    columnsPerLine: cols,
    commands: parsed.commands,
    rendered: parsed.rendered,
    plainLines: parsed.rendered.lines
      .filter((l) => l.kind === 'TEXT' || l.kind === 'SEPARATOR')
      .map((l) => l.text),
    skippedUnsupportedFeatures: skipped,
  };
}
