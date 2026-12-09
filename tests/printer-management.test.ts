import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { app } from '../server/app.js';
import {
  buildConnectionTestReceipt,
  compileKotPrintPayload,
  compileReceiptPrintPayload,
  containsNonAsciiScript,
  getColumnsForPaperWidth,
  wrapThermalText,
} from '../server/lib/escpos-engine.js';
import {
  DEFAULT_PRINT_ROUTING_CONFIG,
  resolveDeterministicPrintRoute,
} from '../server/lib/print-routing.js';
import {
  getDefaultCapabilitiesForProtocol,
  PRINTER_COMPATIBILITY_REGISTRY,
  PRINTER_MANUFACTURERS,
  searchPrinterCatalog,
} from '../server/lib/printer-registry.js';
import {
  createBridgeSchema,
  createPrinterSchema,
  isSafeLocalPrinterHost,
  updateFullPrinterSettingsSchema,
} from '../server/lib/validators.js';
import { resolveReceiptPaperMm } from '../src/lib/print-engine.js';

describe('Printer compatibility registry & ESC/POS abstraction', () => {
  it('lists all required Indian-market brands as unverified compatibility candidates', () => {
    for (const brand of [
      'Epson',
      'TVS Electronics',
      'Xprinter',
      'Rugtek',
      'Retsol',
      'Posiflex',
      'Bixolon',
      'Star Micronics',
      'Citizen',
      'HPRT',
      'ATPos',
      'Everycom',
    ] as const) {
      expect(PRINTER_MANUFACTURERS).toContain(brand);
    }

    for (const entry of PRINTER_COMPATIBILITY_REGISTRY) {
      expect(entry.verificationStatus).toBe('CANDIDATE_UNVERIFIED');
    }

    const epsonT82 = searchPrinterCatalog('TM-T82');
    expect(epsonT82.length).toBeGreaterThanOrEqual(1);
    const tvs = searchPrinterCatalog('RP 3200');
    expect(tvs.length).toBeGreaterThanOrEqual(1);
  });

  it('wraps text accurately for 58mm (32 cols) and 80mm (48 cols)', () => {
    expect(getColumnsForPaperWidth('58mm')).toBe(32);
    expect(getColumnsForPaperWidth('80mm')).toBe(48);

    const lines58 = wrapThermalText('Paneer Butter Masala Special Combo Family Pack', 32);
    expect(lines58.every((line) => line.length <= 32)).toBe(true);
    expect(lines58.length).toBe(2);
  });

  it('gates ESC/POS cut and QR commands by printer capability profile', () => {
    const basicCaps = {
      ...getDefaultCapabilitiesForProtocol('ESC_POS', '58mm'),
      supportsCut: false,
      supportsQrCode: false,
    };

    const compiled = buildConnectionTestReceipt({
      restaurantName: 'Kanak Test Kitchen',
      dateTimeText: '04/12/2026 09:00 AM',
      paperWidth: '58mm',
      connectionType: 'USB',
      protocol: 'ESC_POS',
      capabilities: basicCaps,
      enableCutCommand: true,
    });

    expect(compiled.escPosBase64).toBeTruthy();
    expect(compiled.skippedUnsupportedFeatures).toContain('Auto-cut');
    expect(compiled.skippedUnsupportedFeatures).toContain('QR code');

    const rawBytes = Buffer.from(compiled.escPosBase64!, 'base64');
    // Partial cut GS V B 0 (1d 56 42 00) should NOT be emitted when supportsCut=false
    expect(rawBytes.includes(Buffer.from([0x1d, 0x56, 0x42, 0x00]))).toBe(false);
  });

  it('detects Tamil script and recommends raster/image fallback on CP437 ESC/POS printers', () => {
    expect(containsNonAsciiScript('மசாலா தோசை')).toBe(true);
    expect(containsNonAsciiScript('Masala Dosa ₹90.00')).toBe(false);

    const compiled = compileReceiptPrintPayload(
      {
        restaurantName: 'Madras Cafe',
        billNumber: 'INV-0012',
        dateTimeText: '04/12/2026',
        items: [
          {
            name: 'மசாலா தோசை / Masala Dosa',
            quantity: 2,
            unitPriceFormatted: '₹90.00',
            lineTotalFormatted: '₹180.00',
          },
        ],
        subtotalFormatted: '₹180.00',
        totalFormatted: '₹180.00',
        paperWidth: '80mm',
      },
      {
        protocol: 'ESC_POS',
        capabilities: getDefaultCapabilitiesForProtocol('ESC_POS', '80mm'),
      }
    );

    expect(compiled.usesImageFallbackForUnicode).toBe(true);
    expect(compiled.unicodeFallbackReason).toContain('Tamil');
  });
});

describe('Printer & Bridge security validation and API auth gates', () => {
  it('blocks SSRF targets while allowing private LAN/Wi-Fi printer IPs', () => {
    expect(isSafeLocalPrinterHost('192.168.1.50')).toBe(true);
    expect(isSafeLocalPrinterHost('10.0.0.25')).toBe(true);
    expect(isSafeLocalPrinterHost('172.16.5.10')).toBe(true);
    expect(isSafeLocalPrinterHost('printer.local')).toBe(true);

    expect(isSafeLocalPrinterHost('169.254.169.254')).toBe(false);
    expect(isSafeLocalPrinterHost('8.8.8.8')).toBe(false);
    expect(isSafeLocalPrinterHost('http://192.168.1.50')).toBe(false);
    expect(isSafeLocalPrinterHost('0.0.0.0')).toBe(false);
  });

  it('rejects command injection metacharacters in Windows printer names and unsafe bridge endpoints', () => {
    const badPrinter = createPrinterSchema.safeParse({
      name: 'Counter Printer',
      connectionType: 'WINDOWS_DRIVER',
      protocol: 'WINDOWS_DRIVER',
      paperWidth: '80mm',
      assignedRole: 'RECEIPT',
      connectionConfig: {
        windowsPrinterName: 'EPSON; Start-Process calc.exe',
      },
    });
    expect(badPrinter.success).toBe(false);

    const badBridge = createBridgeSchema.safeParse({
      name: 'Remote Bridge',
      platform: 'WINDOWS',
      localEndpoint: 'https://evil.example.com:17420',
    });
    expect(badBridge.success).toBe(false);
  });

  it('requires authentication on printer overview, routing, print job details, and bridge agent access', async () => {
    const unauthOverview = await app.request('http://localhost:4010/api/printers/overview');
    expect(unauthOverview.status).toBe(401);

    const unauthRouting = await app.request('http://localhost:4010/api/printers/routing');
    expect(unauthRouting.status).toBe(401);

    const unauthPrintDetail = await app.request('http://localhost:4010/api/prints/job-123');
    expect(unauthPrintDetail.status).toBe(401);

    const unauthJobs = await app.request('http://localhost:4010/api/print-bridge-agent/jobs');
    expect(unauthJobs.status).toBe(401);

    const badToken = await app.request('http://localhost:4010/api/print-bridge-agent/jobs', {
      headers: { Authorization: 'Bearer not_a_valid_bridge_token' },
    });
    expect(badToken.status).toBe(401);
  });
});

describe('Deterministic print routing & KOT ESC/POS compilation', () => {
  const samplePrinters = [
    {
      id: 'p-counter',
      name: 'Main Counter',
      connectionStatus: 'CONNECTED',
      connectionType: 'LAN_WIFI',
      assignedRole: 'RECEIPT',
      isDefault: true,
      backupPrinterId: null,
    },
    {
      id: 'p-kitchen-main',
      name: 'Main Kitchen',
      connectionStatus: 'CONNECTED',
      connectionType: 'LAN_WIFI',
      assignedRole: 'KITCHEN',
      isDefault: true,
      backupPrinterId: 'p-kitchen-backup',
    },
    {
      id: 'p-kitchen-offline',
      name: 'Broken Kitchen',
      connectionStatus: 'ERROR',
      connectionType: 'USB',
      assignedRole: 'KITCHEN',
      isDefault: false,
      backupPrinterId: 'p-kitchen-backup',
    },
    {
      id: 'p-broken-no-backup',
      name: 'Broken Standalone Printer',
      connectionStatus: 'DISCONNECTED',
      connectionType: 'USB',
      assignedRole: 'KITCHEN',
      isDefault: false,
      backupPrinterId: null,
    },
    {
      id: 'p-kitchen-backup',
      name: 'Backup Kitchen',
      connectionStatus: 'CONNECTED',
      connectionType: 'LAN_WIFI',
      assignedRole: 'KITCHEN',
      isDefault: false,
      backupPrinterId: null,
    },
  ];

  it('routes enabled workflows, fails over cleanly to backup, and falls back to browser only when allowed', () => {
    const receiptRes = resolveDeterministicPrintRoute({
      workflow: 'RECEIPT',
      printers: samplePrinters,
      routingConfig: {
        ...DEFAULT_PRINT_ROUTING_CONFIG,
        receipt: {
          enabled: true,
          primaryPrinterId: 'p-counter',
          backupPrinterId: null,
          extraPrinterIds: [],
          allowBrowserFallback: true,
        },
      },
    });
    expect(receiptRes.status).toBe('ROUTED');
    expect(receiptRes.selectedPrinterIds).toEqual(['p-counter']);
    expect(receiptRes.usedBackup).toBe(false);

    const failoverRes = resolveDeterministicPrintRoute({
      workflow: 'KOT',
      printers: samplePrinters,
      routingConfig: {
        ...DEFAULT_PRINT_ROUTING_CONFIG,
        kot: {
          enabled: true,
          primaryPrinterId: 'p-kitchen-offline',
          backupPrinterId: 'p-kitchen-backup',
          extraPrinterIds: ['p-kitchen-backup'],
        },
      },
    });
    expect(failoverRes.status).toBe('BACKUP_FAILOVER');
    expect(failoverRes.usedBackup).toBe(true);
    // Deduplicates backup even if listed in extraPrinterIds
    expect(failoverRes.selectedPrinterIds).toEqual(['p-kitchen-backup']);

    const browserFallbackRes = resolveDeterministicPrintRoute({
      workflow: 'RECEIPT',
      printers: samplePrinters,
      routingConfig: {
        ...DEFAULT_PRINT_ROUTING_CONFIG,
        receipt: {
          enabled: true,
          primaryPrinterId: 'p-broken-no-backup',
          backupPrinterId: null,
          extraPrinterIds: [],
          allowBrowserFallback: true,
        },
      },
    });
    expect(browserFallbackRes.status).toBe('BROWSER_FALLBACK');
    expect(browserFallbackRes.selectedPrinterIds).toEqual([]);

    const blockedKotRes = resolveDeterministicPrintRoute({
      workflow: 'KOT',
      printers: samplePrinters,
      routingConfig: {
        ...DEFAULT_PRINT_ROUTING_CONFIG,
        kot: {
          enabled: true,
          primaryPrinterId: 'p-broken-no-backup',
          backupPrinterId: null,
          extraPrinterIds: [],
        },
      },
    });
    expect(blockedKotRes.status).toBe('BLOCKED');

    const disabledBarRes = resolveDeterministicPrintRoute({
      workflow: 'BAR',
      printers: samplePrinters,
      routingConfig: DEFAULT_PRINT_ROUTING_CONFIG,
    });
    expect(disabledBarRes.status).toBe('DISABLED');
  });

  it('applies category printer overrides without duplicating destination jobs', () => {
    const catRes = resolveDeterministicPrintRoute({
      workflow: 'KOT',
      printers: samplePrinters,
      routingConfig: {
        ...DEFAULT_PRINT_ROUTING_CONFIG,
        kot: {
          enabled: true,
          primaryPrinterId: 'p-kitchen-main',
          backupPrinterId: null,
          extraPrinterIds: [],
        },
      },
      categories: [
        { id: 'cat-tandoor', name: 'Tandoor', printerId: 'p-kitchen-backup' },
        { id: 'cat-main', name: 'Main Course', printerId: 'p-kitchen-main' },
      ],
      requestedCategoryIds: ['cat-tandoor', 'cat-main'],
    });
    expect(catRes.status).toBe('ROUTED');
    expect(catRes.categoryOverrides).toHaveLength(2);
    expect(new Set(catRes.selectedPrinterIds)).toEqual(
      new Set(['p-kitchen-backup', 'p-kitchen-main'])
    );
    expect(catRes.selectedPrinterIds).toHaveLength(2);
  });

  it('compiles KOT ESC/POS payload with kitchen details, modifiers, special instructions, and zero prices', () => {
    const compiled = compileKotPrintPayload(
      {
        kotNumber: 'KOT-104',
        orderType: 'DINE IN',
        tableName: 'Table 11',
        dateTimeText: '08 Dec 2026 21:10',
        stationName: 'MAIN KITCHEN',
        specialInstructions: 'Serve piping hot',
        items: [
          {
            name: 'Paneer Tikka',
            quantity: 2,
            modifiers: ['Extra Mint Chutney'],
            notes: 'Less oil',
          },
        ],
        paperWidth: '80mm',
        fontSize: 'LARGE',
      },
      getDefaultCapabilitiesForProtocol('ESC_POS', '80mm')
    );

    const renderedText = compiled.plainLines.join('\n');
    expect(renderedText).toContain('KOT-104');
    expect(renderedText).toContain('Table 11');
    expect(renderedText).toContain('MAIN KITCHEN');
    expect(renderedText).toContain('2x Paneer Tikka');
    expect(renderedText).toContain('+ Extra Mint Chutney');
    expect(renderedText).toContain('* Less oil');
    expect(renderedText).toContain('Serve piping hot');
    expect(renderedText).not.toContain('GST');
    expect(renderedText).not.toContain('₹');
    expect(compiled.hexDump.endsWith('1D 56 42 00')).toBe(true);
  });

  it('never exposes raw localhost or 127.0.0.1 text inside user-facing UI components or pages', () => {
    const roots = ['src/components', 'src/pages'];
    const walk = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      return entries.flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });
    };
    const uiFiles = roots.flatMap((r) => walk(path.resolve(process.cwd(), r)));
    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      // Strip regex checks before asserting no hardcoded localhost UI strings
      const withoutRegex = content.replace(/\/\^?https\?:\\\/\\\/\(localhost\|127\\\.0\\\.0\\\.1\)[^/]*\/i/g, '');
      expect(withoutRegex, `Unexpected localhost literal in ${file}`).not.toMatch(
        /localhost:\d+|127\.0\.0\.1:\d+|http:\/\/localhost/i
      );
    }

    const cliSource = fs.readFileSync(
      path.resolve(process.cwd(), 'print-bridge/src/cli.mjs'),
      'utf8'
    );
    expect(cliSource).toContain('Access-Control-Allow-Private-Network');
    expect(cliSource).toContain('kanakpos');
  });
});

describe('Browser-based receipt printing (window.print, Custom paper sizes & CSS @media print)', () => {
  it('resolves 58mm, 80mm, and clamped custom paper widths accurately', () => {
    expect(resolveReceiptPaperMm('58mm')).toBe(58);
    expect(resolveReceiptPaperMm('80mm')).toBe(80);
    expect(resolveReceiptPaperMm('CUSTOM', 72)).toBe(72);
    expect(resolveReceiptPaperMm('CUSTOM', 25)).toBe(40);
    expect(resolveReceiptPaperMm('CUSTOM', 200)).toBe(120);
  });

  it('validates custom paper width and customer/cashier/GST receipt visibility settings', () => {
    const validCustom = updateFullPrinterSettingsSchema.safeParse({
      receiptPaperWidth: 'CUSTOM',
      receiptCustomWidthMm: 72,
      receiptMarginMm: 2,
      receiptAlignment: 'CENTER',
      printerRoute: 'BROWSER',
      printerName: 'OS Print Dialog',
      receiptHeaderText: 'Authentic Kitchen',
      receiptFooter: 'Thank you!',
      autoPrintAfterBilling: false,
      printCopies: 1,
      enableCutCommand: true,
      showReceiptLogo: true,
      showReceiptAddress: true,
      showReceiptInvoiceNumber: true,
      showReceiptPaymentDetails: true,
      showReceiptGstDetails: false,
      showReceiptCustomerInfo: false,
      showReceiptCashierInfo: true,
      showReceiptQrCode: false,
    });
    expect(validCustom.success).toBe(true);
    if (validCustom.success) {
      expect(validCustom.data.receiptPaperWidth).toBe('CUSTOM');
      expect(validCustom.data.receiptCustomWidthMm).toBe(72);
      expect(validCustom.data.showReceiptGstDetails).toBe(false);
      expect(validCustom.data.showReceiptCustomerInfo).toBe(false);
    }

    const outOfRange = updateFullPrinterSettingsSchema.safeParse({
      receiptPaperWidth: 'CUSTOM',
      receiptCustomWidthMm: 150,
      receiptMarginMm: 2,
      receiptAlignment: 'CENTER',
      printerRoute: 'BROWSER',
      printerName: 'OS Print Dialog',
      receiptFooter: 'Thanks',
    });
    expect(outOfRange.success).toBe(false);
  });

  it('provides a dedicated @media print stylesheet supporting 58mm, 80mm, custom widths, and page-break protection', () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), 'src/styles/thermal-print.css'),
      'utf8'
    );
    expect(css).toContain('@media print');
    expect(css).toContain('@page');
    expect(css).toContain('#app-root-shell');
    expect(css).toContain('#receipt-print-portal');
    expect(css).toContain('.receipt-paper-58');
    expect(css).toContain('.receipt-paper-80');
    expect(css).toContain('.receipt-paper-custom');
    expect(css).toContain('.receipt-item-row');
    expect(css).toContain('break-inside: avoid');
  });
});
