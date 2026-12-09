import { jsPDF } from 'jspdf';
import { bpsToPercentString, formatDateTimeInTz } from './currency';
import type { VirtualRenderedReceipt } from './escpos-engine';
import { encodeCode128B, generateQrMatrix } from './thermal-codes';
import type { PublicDigitalReceipt, ReceiptDocument } from './types';

function formatPdfMoney(paise: number, currency = 'INR'): string {
  const prefix = currency === 'INR' ? 'Rs. ' : `${currency} `;
  return `${prefix}${(paise / 100).toFixed(2)}`;
}

interface PdfInvoiceData {
  restaurantName: string;
  restaurantAddress?: string | null;
  restaurantPhone?: string | null;
  restaurantGstin?: string | null;
  restaurantFssai?: string | null;
  billNumber: string;
  status: string;
  dateTimeText: string;
  orderType?: string;
  tableName?: string | null;
  customerName?: string | null;
  cashierName?: string | null;
  currency: string;
  items: Array<{
    name: string;
    quantity: number;
    unitPricePaise: number;
    discountPaise: number;
    taxablePaise: number;
    taxRateBps: number;
    taxMode: string;
    taxPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    lineTotalPaise: number;
  }>;
  subtotalPaise: number;
  itemDiscountPaise: number;
  discountPaise: number;
  serviceChargePaise: number;
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxMode: string;
  taxLabel: string;
  taxRateBps: number;
  splitGst: boolean;
  gstType: string;
  roundOffPaise: number;
  totalPaise: number;
  paymentMethod: string;
  paymentSplits?: Array<{ method: string; amountPaise: number }>;
  cashTenderedPaise?: number | null;
  changeDuePaise?: number;
  footer?: string | null;
}

function generateInvoicePdf(data: PdfInvoiceData, filename: string) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > doc.internal.pageSize.getHeight() - 14) {
      doc.addPage();
      y = 16;
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(data.restaurantName.toUpperCase(), pageWidth / 2, y, { align: 'center' });
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  if (data.restaurantAddress) {
    const addrLines = doc.splitTextToSize(data.restaurantAddress, contentWidth - 20);
    doc.text(addrLines, pageWidth / 2, y, { align: 'center' });
    y += addrLines.length * 4.2;
  }
  if (data.restaurantPhone) {
    doc.text(`Tel: ${data.restaurantPhone}`, pageWidth / 2, y, { align: 'center' });
    y += 4.2;
  }
  if (data.restaurantGstin) {
    doc.setFont('helvetica', 'bold');
    doc.text(`GSTIN: ${data.restaurantGstin}`, pageWidth / 2, y, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    y += 4.2;
  }
  if (data.restaurantFssai) {
    doc.text(`FSSAI: ${data.restaurantFssai}`, pageWidth / 2, y, { align: 'center' });
    y += 4.2;
  }

  y += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(data.restaurantGstin ? 'TAX INVOICE' : 'BILL / INVOICE', pageWidth / 2, y, {
    align: 'center',
  });
  y += 4;
  doc.setDrawColor(180);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // Invoice Metadata
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const leftMeta: string[] = [
    `Invoice No: ${data.billNumber}`,
    `Date & Time: ${data.dateTimeText}`,
  ];
  if (data.orderType) {
    const orderLabel =
      data.orderType === 'DINE_IN'
        ? `Dine-In${data.tableName ? ` (${data.tableName})` : ''}`
        : data.orderType === 'DELIVERY'
          ? 'Delivery'
          : 'Takeaway';
    leftMeta.push(`Order Type: ${orderLabel}`);
  }
  if (data.customerName) leftMeta.push(`Customer: ${data.customerName}`);
  if (data.cashierName) leftMeta.push(`Cashier: ${data.cashierName}`);

  for (const line of leftMeta) {
    doc.text(line, margin, y);
    y += 4.5;
  }

  if (data.status === 'CANCELLED') {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(180, 30, 30);
    doc.text('STATUS: CANCELLED', pageWidth - margin, y - 9, { align: 'right' });
    doc.setTextColor(0, 0, 0);
  }

  y += 2;
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // Item Table Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Item', margin, y);
  doc.text('Qty', margin + 96, y, { align: 'right' });
  doc.text('Rate', margin + 122, y, { align: 'right' });
  doc.text('GST', margin + 146, y, { align: 'right' });
  doc.text('Amount', pageWidth - margin, y, { align: 'right' });
  y += 2.5;
  doc.line(margin, y, pageWidth - margin, y);
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  for (const item of data.items) {
    ensureSpace(12);
    const nameLines = doc.splitTextToSize(item.name, 82);
    doc.text(nameLines, margin, y);
    doc.text(String(item.quantity), margin + 96, y, { align: 'right' });
    doc.text((item.unitPricePaise / 100).toFixed(2), margin + 122, y, { align: 'right' });
    doc.text(
      item.taxMode === 'NONE' || item.taxRateBps === 0
        ? '0%'
        : `${bpsToPercentString(item.taxRateBps)}%`,
      margin + 146,
      y,
      { align: 'right' }
    );
    doc.text((item.lineTotalPaise / 100).toFixed(2), pageWidth - margin, y, { align: 'right' });
    y += Math.max(nameLines.length * 4.2, 4.5);

    if (item.discountPaise > 0) {
      doc.setFontSize(8);
      doc.setTextColor(90);
      doc.text(`  Item Discount: -${formatPdfMoney(item.discountPaise, data.currency)}`, margin, y);
      doc.setTextColor(0);
      doc.setFontSize(9);
      y += 4;
    }
  }

  y += 1.5;
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // Totals
  const drawTotalRow = (label: string, val: string, bold = false) => {
    ensureSpace(6);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 11 : 9.5);
    doc.text(label, margin + 90, y);
    doc.text(val, pageWidth - margin, y, { align: 'right' });
    y += bold ? 6 : 4.8;
  };

  drawTotalRow('Subtotal', formatPdfMoney(data.subtotalPaise, data.currency));
  if (data.itemDiscountPaise > 0) {
    drawTotalRow('Item Discounts', `-${formatPdfMoney(data.itemDiscountPaise, data.currency)}`);
  }
  if (data.discountPaise > 0) {
    drawTotalRow('Bill Discount', `-${formatPdfMoney(data.discountPaise, data.currency)}`);
  }
  if (data.serviceChargePaise > 0) {
    drawTotalRow('Service Charge', formatPdfMoney(data.serviceChargePaise, data.currency));
  }
  if (data.taxPaise > 0) {
    drawTotalRow('Taxable Value', formatPdfMoney(data.taxablePaise, data.currency));
    if (data.igstPaise > 0) {
      drawTotalRow('IGST', formatPdfMoney(data.igstPaise, data.currency));
    } else if (data.cgstPaise > 0 || data.sgstPaise > 0) {
      drawTotalRow('CGST', formatPdfMoney(data.cgstPaise, data.currency));
      drawTotalRow('SGST', formatPdfMoney(data.sgstPaise, data.currency));
    } else {
      drawTotalRow(data.taxLabel || 'GST', formatPdfMoney(data.taxPaise, data.currency));
    }
  }
  if (data.roundOffPaise !== 0) {
    const sign = data.roundOffPaise > 0 ? '+' : '-';
    drawTotalRow('Round Off', `${sign}${formatPdfMoney(Math.abs(data.roundOffPaise), data.currency)}`);
  }

  doc.line(margin + 88, y - 1, pageWidth - margin, y - 1);
  y += 2;
  drawTotalRow('GRAND TOTAL', formatPdfMoney(data.totalPaise, data.currency), true);

  // Payment Summary
  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (data.paymentMethod === 'SPLIT' && data.paymentSplits && data.paymentSplits.length > 0) {
    const splitSummary = data.paymentSplits
      .map((s) => `${s.method}: ${formatPdfMoney(s.amountPaise, data.currency)}`)
      .join(' | ');
    doc.text(`Payment (SPLIT): ${splitSummary}`, margin, y);
    y += 4.5;
  } else {
    doc.text(`Payment Method: ${data.paymentMethod}`, margin, y);
    y += 4.5;
  }
  if (data.cashTenderedPaise && data.cashTenderedPaise > 0) {
    doc.text(
      `Cash Tendered: ${formatPdfMoney(data.cashTenderedPaise, data.currency)}   Change Due: ${formatPdfMoney(data.changeDuePaise || 0, data.currency)}`,
      margin,
      y
    );
    y += 4.5;
  }

  // GST Slab Summary Table (if tax > 0)
  const slabMap = new Map<
    string,
    { rateBps: number; taxable: number; cgst: number; sgst: number; igst: number; total: number }
  >();
  for (const item of data.items) {
    if (item.taxPaise <= 0 && item.taxRateBps <= 0) continue;
    const key = `${item.taxRateBps}`;
    const existing = slabMap.get(key) || {
      rateBps: item.taxRateBps,
      taxable: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: 0,
    };
    existing.taxable += item.taxablePaise;
    existing.cgst += item.cgstPaise;
    existing.sgst += item.sgstPaise;
    existing.igst += item.igstPaise;
    existing.total += item.taxPaise;
    slabMap.set(key, existing);
  }

  if (slabMap.size > 0) {
    ensureSpace(24);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('GST TAX SUMMARY', margin, y);
    y += 4;
    doc.setFontSize(8);
    doc.text('Slab', margin, y);
    doc.text('Taxable', margin + 45, y, { align: 'right' });
    doc.text('CGST', margin + 80, y, { align: 'right' });
    doc.text('SGST', margin + 115, y, { align: 'right' });
    doc.text('IGST', margin + 148, y, { align: 'right' });
    doc.text('Tax', pageWidth - margin, y, { align: 'right' });
    y += 2;
    doc.line(margin, y, pageWidth - margin, y);
    y += 4;
    doc.setFont('helvetica', 'normal');

    for (const slab of slabMap.values()) {
      doc.text(`${bpsToPercentString(slab.rateBps)}%`, margin, y);
      doc.text((slab.taxable / 100).toFixed(2), margin + 45, y, { align: 'right' });
      doc.text((slab.cgst / 100).toFixed(2), margin + 80, y, { align: 'right' });
      doc.text((slab.sgst / 100).toFixed(2), margin + 115, y, { align: 'right' });
      doc.text((slab.igst / 100).toFixed(2), margin + 148, y, { align: 'right' });
      doc.text((slab.total / 100).toFixed(2), pageWidth - margin, y, { align: 'right' });
      y += 4.2;
    }
  }

  if (data.footer) {
    ensureSpace(12);
    y += 6;
    doc.setFontSize(9);
    doc.text(data.footer, pageWidth / 2, y, { align: 'center' });
  }

  doc.save(filename);
}

export function downloadReceiptPdf(receiptDoc: ReceiptDocument) {
  const { restaurant, bill, items } = receiptDoc;
  const tz = restaurant.timezone || 'Asia/Kolkata';
  const billNo = bill.billNumber || 'DRAFT';
  generateInvoicePdf(
    {
      restaurantName: restaurant.name,
      restaurantAddress: restaurant.showReceiptAddress !== false ? restaurant.address : null,
      restaurantPhone: restaurant.showPhoneOnReceipt !== false ? restaurant.phone : null,
      restaurantGstin: restaurant.showGstinOnReceipt !== false ? restaurant.gstin : null,
      restaurantFssai: restaurant.showFssaiOnReceipt !== false ? restaurant.fssaiNumber : null,
      billNumber: billNo,
      status: bill.status,
      dateTimeText: formatDateTimeInTz(bill.finalizedAt || bill.createdAt, tz),
      orderType: bill.orderType,
      tableName: bill.tableNameSnapshot,
      customerName: bill.customerName,
      cashierName: bill.createdByName,
      currency: bill.currency || restaurant.currency || 'INR',
      items: items.map((it) => ({
        name: it.itemNameSnapshot,
        quantity: it.quantity,
        unitPricePaise: it.unitPricePaiseSnapshot,
        discountPaise: it.discountPaise ?? 0,
        taxablePaise: it.taxablePaise ?? it.lineTotalPaise,
        taxRateBps: it.taxRateBpsSnapshot ?? bill.taxRateBpsSnapshot,
        taxMode: it.taxModeSnapshot ?? bill.taxModeSnapshot,
        taxPaise: it.taxPaise ?? 0,
        cgstPaise: it.cgstPaise ?? 0,
        sgstPaise: it.sgstPaise ?? 0,
        igstPaise: it.igstPaise ?? 0,
        lineTotalPaise: it.lineTotalPaise,
      })),
      subtotalPaise: bill.subtotalPaise,
      itemDiscountPaise: bill.itemDiscountPaise ?? 0,
      discountPaise: bill.discountPaise,
      serviceChargePaise: bill.serviceChargePaise ?? 0,
      taxablePaise: bill.taxablePaise,
      taxPaise: bill.taxPaise,
      cgstPaise: bill.cgstPaise,
      sgstPaise: bill.sgstPaise,
      igstPaise: bill.igstPaise ?? 0,
      taxMode: bill.taxModeSnapshot,
      taxLabel: bill.taxLabelSnapshot,
      taxRateBps: bill.taxRateBpsSnapshot,
      splitGst: bill.splitGstSnapshot,
      gstType: bill.gstTypeSnapshot ?? 'INTRA',
      roundOffPaise: bill.roundOffPaise,
      totalPaise: bill.totalPaise,
      paymentMethod: bill.paymentMethod,
      paymentSplits: bill.paymentSplits,
      cashTenderedPaise: bill.cashTenderedPaise,
      changeDuePaise: bill.changeDuePaise,
      footer: restaurant.receiptFooter,
    },
    `Kanak-Invoice-${billNo}.pdf`
  );
}

export function downloadPublicReceiptPdf(receipt: PublicDigitalReceipt) {
  const tz = receipt.timezone || 'Asia/Kolkata';
  const billNo = receipt.billNumber || 'RECEIPT';
  generateInvoicePdf(
    {
      restaurantName: receipt.restaurantName,
      restaurantAddress: receipt.restaurantAddress,
      restaurantPhone: receipt.restaurantPhone,
      restaurantGstin: receipt.restaurantGstin,
      restaurantFssai: receipt.restaurantFssai,
      billNumber: billNo,
      status: receipt.status,
      dateTimeText: formatDateTimeInTz(receipt.finalizedAt || receipt.createdAt, tz),
      orderType: receipt.orderType,
      tableName: receipt.tableName,
      customerName: receipt.customerName,
      currency: receipt.currency || 'INR',
      items: receipt.items.map((it) => ({
        name: it.itemName,
        quantity: it.quantity,
        unitPricePaise: it.unitPricePaise,
        discountPaise: it.discountPaise ?? 0,
        taxablePaise: it.taxablePaise ?? it.lineTotalPaise,
        taxRateBps: it.taxRateBps ?? receipt.taxRateBps,
        taxMode: it.taxMode ?? receipt.taxMode,
        taxPaise: it.taxPaise ?? 0,
        cgstPaise: it.cgstPaise ?? 0,
        sgstPaise: it.sgstPaise ?? 0,
        igstPaise: it.igstPaise ?? 0,
        lineTotalPaise: it.lineTotalPaise,
      })),
      subtotalPaise: receipt.subtotalPaise,
      itemDiscountPaise: receipt.itemDiscountPaise ?? 0,
      discountPaise: receipt.discountPaise,
      serviceChargePaise: receipt.serviceChargePaise ?? 0,
      taxablePaise: receipt.taxablePaise,
      taxPaise: receipt.taxPaise,
      cgstPaise: receipt.cgstPaise,
      sgstPaise: receipt.sgstPaise,
      igstPaise: receipt.igstPaise ?? 0,
      taxMode: receipt.taxMode,
      taxLabel: receipt.taxLabel,
      taxRateBps: receipt.taxRateBps,
      splitGst: receipt.splitGst,
      gstType: receipt.gstType ?? 'INTRA',
      roundOffPaise: receipt.roundOffPaise,
      totalPaise: receipt.totalPaise,
      paymentMethod: receipt.paymentMethod,
      paymentSplits: receipt.paymentSplits,
      cashTenderedPaise: receipt.cashTenderedPaise,
      changeDuePaise: receipt.changeDuePaise,
      footer: receipt.receiptFooter,
    },
    `Kanak-Invoice-${billNo}.pdf`
  );
}

/**
 * Generates an exact 58mm or 80mm thermal roll PDF matching the virtual ESC/POS interpreter output
 * (never A4 whitespace), preserving monospaced columns, logos, QR codes, and barcodes.
 */
export function buildThermalReceiptPdfDocument(
  rendered: VirtualRenderedReceipt,
  options?: {
    logoDataUrl?: string | null;
    marginMm?: number;
  }
): jsPDF {
  const paperWidthMm = rendered.paperWidth === '58mm' ? 58 : 80;
  const marginMm = Math.max(1.5, Math.min(6, options?.marginMm ?? 3));
  const usableWidthMm = paperWidthMm - marginMm * 2;
  const baseFontPt = rendered.paperWidth === '58mm' ? 7.2 : 8.4;

  let estimatedHeightMm = marginMm * 2 + 8;
  for (const line of rendered.lines) {
    if (line.kind === 'QR') estimatedHeightMm += 26;
    else if (line.kind === 'BARCODE') estimatedHeightMm += 15;
    else if (line.kind === 'LOGO') estimatedHeightMm += 13;
    else if (line.kind === 'CUT') estimatedHeightMm += 6;
    else if (line.kind === 'BLANK') estimatedHeightMm += 2.6;
    else estimatedHeightMm += line.doubleHeight ? 5.2 : 3.4;
  }
  const pageHeightMm = Math.max(60, Math.ceil(estimatedHeightMm));

  const doc = new jsPDF({
    unit: 'mm',
    format: [paperWidthMm, pageHeightMm],
    orientation: 'portrait',
  });

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, paperWidthMm, pageHeightMm, 'F');
  doc.setTextColor(0, 0, 0);

  let y = marginMm + 3;

  for (const line of rendered.lines) {
    if (line.kind === 'BLANK') {
      y += 2.4;
      continue;
    }

    if (line.kind === 'CUT') {
      y += 1.5;
      doc.setDrawColor(140);
      doc.setLineDashPattern([1.2, 1.2], 0);
      doc.line(marginMm, y, paperWidthMm - marginMm, y);
      doc.setLineDashPattern([], 0);
      y += 4;
      continue;
    }

    if (line.kind === 'LOGO') {
      if (options?.logoDataUrl && options.logoDataUrl.startsWith('data:image/')) {
        try {
          const logoW = Math.min(20, usableWidthMm * 0.45);
          const logoH = 10;
          doc.addImage(options.logoDataUrl, 'PNG', (paperWidthMm - logoW) / 2, y, logoW, logoH);
          y += logoH + 2;
          continue;
        } catch {
          // Fallback cleanly to box header if data URI decode fails
        }
      }
      doc.setFont('courier', 'bold');
      doc.setFontSize(baseFontPt);
      doc.text('[LOGO]', paperWidthMm / 2, y + 3, { align: 'center' });
      y += 6;
      continue;
    }

    if (line.kind === 'QR' && line.payload) {
      const matrix = generateQrMatrix(line.payload);
      const qrSizeMm = rendered.paperWidth === '58mm' ? 20 : 24;
      const moduleSize = qrSizeMm / matrix.length;
      const startX = (paperWidthMm - qrSizeMm) / 2;
      doc.setFillColor(0, 0, 0);
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix.length; c++) {
          if (matrix[r][c]) {
            doc.rect(startX + c * moduleSize, y + r * moduleSize, moduleSize, moduleSize, 'F');
          }
        }
      }
      y += qrSizeMm + 3;
      continue;
    }

    if (line.kind === 'BARCODE' && line.payload) {
      const { bars, totalModules } = encodeCode128B(line.payload);
      const barWidthMm = Math.min(usableWidthMm, rendered.paperWidth === '58mm' ? 46 : 62);
      const modW = barWidthMm / totalModules;
      const startX = (paperWidthMm - barWidthMm) / 2;
      const barH = 9;
      doc.setFillColor(0, 0, 0);
      for (const bar of bars) {
        doc.rect(startX + bar.x * modW, y, bar.w * modW, barH, 'F');
      }
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.5);
      doc.text(line.payload, paperWidthMm / 2, y + barH + 2.5, { align: 'center' });
      y += barH + 5;
      continue;
    }

    if (line.kind === 'SEPARATOR') {
      doc.setDrawColor(40);
      doc.setLineDashPattern([0.8, 0.8], 0);
      doc.line(marginMm, y - 0.8, paperWidthMm - marginMm, y - 0.8);
      doc.setLineDashPattern([], 0);
      y += 3;
      continue;
    }

    // Normal or styled thermal text
    const safeAsciiText = line.text.replace(/₹/g, 'Rs.');
    const fontSize = line.doubleHeight || line.doubleWidth ? baseFontPt + 2.2 : baseFontPt;
    doc.setFont('courier', line.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);

    const alignOption: 'left' | 'center' | 'right' =
      line.align === 'CENTER' ? 'center' : line.align === 'RIGHT' ? 'right' : 'left';
    const xPos =
      alignOption === 'center'
        ? paperWidthMm / 2
        : alignOption === 'right'
          ? paperWidthMm - marginMm
          : marginMm;

    doc.text(safeAsciiText, xPos, y, { align: alignOption });

    if (line.underline) {
      const approxWidth = Math.min(usableWidthMm, doc.getTextWidth(safeAsciiText));
      const ulStart =
        alignOption === 'center'
          ? xPos - approxWidth / 2
          : alignOption === 'right'
            ? xPos - approxWidth
            : xPos;
      doc.setDrawColor(0);
      doc.line(ulStart, y + 0.6, ulStart + approxWidth, y + 0.6);
    }

    const extraLineMm = line.lineSpacing > 30 ? (line.lineSpacing - 30) * 0.05 : 0;
    y += (line.doubleHeight ? 4.8 : 3.4) + extraLineMm;
  }

  return doc;
}

export function downloadThermalReceiptPdf(
  rendered: VirtualRenderedReceipt,
  filename: string,
  options?: { logoDataUrl?: string | null; marginMm?: number }
) {
  const doc = buildThermalReceiptPdfDocument(rendered, options);
  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
