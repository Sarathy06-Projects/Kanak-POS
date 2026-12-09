import { z } from 'zod';
import { parseDecimalToPaise, parsePercentToBps } from './billing-math.js';
import { isSafeAssetOrHttpsUrl } from './security.js';

const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const fssaiRegex = /^[0-9]{14}$/;

export const taxModeEnum = z.enum(['NONE', 'EXCLUSIVE', 'INCLUSIVE']);
export const gstTypeEnum = z.enum(['INTRA', 'INTER']);
export const paymentMethodEnum = z.enum(['CASH', 'UPI', 'CARD', 'SPLIT']);
export const splitPaymentMethodEnum = z.enum(['CASH', 'UPI', 'CARD']);
export const orderTypeEnum = z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']);
export const paperWidthEnum = z.enum(['58mm', '80mm']);
export const receiptPaperWidthEnum = z.enum(['58mm', '80mm', 'CUSTOM']);
export const alignmentEnum = z.enum(['LEFT', 'CENTER']);
export const printerRouteEnum = z.enum(['BROWSER', 'EDGE_HUB']);

export const createRestaurantSchema = z.object({
  name: z.string().trim().min(1, 'Restaurant name is required').max(120),
  address: z.string().trim().max(300).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .default('')
    .refine((val) => val === '' || gstinRegex.test(val), {
      message: 'GSTIN must be a valid 15-character format (e.g. 29ABCDE1234F1Z5)',
    }),
  fssaiNumber: z
    .string()
    .trim()
    .transform((val) => val.replace(/\s+/g, ''))
    .optional()
    .default('')
    .refine((val) => val === '' || fssaiRegex.test(val), {
      message: 'FSSAI licence number must be 14 digits (e.g. 11223344556677)',
    }),
  showPhoneOnReceipt: z.boolean().optional().default(true),
  showGstinOnReceipt: z.boolean().optional().default(true),
  showFssaiOnReceipt: z.boolean().optional().default(true),
  currency: z.string().trim().min(3).max(5).optional().default('INR'),
  timezone: z.string().trim().min(2).max(60).optional().default('Asia/Kolkata'),
  taxMode: taxModeEnum.optional().default('EXCLUSIVE'),
  taxLabel: z.string().trim().min(1).max(20).optional().default('GST'),
  taxRatePercent: z.union([z.string(), z.number()]).optional().default('5'),
  splitGst: z.boolean().optional().default(true),
  gstType: gstTypeEnum.optional().default('INTRA'),
  serviceChargeEnabled: z.boolean().optional().default(false),
  serviceChargeRatePercent: z.union([z.string(), z.number()]).optional().default('0'),
  enableTableManagement: z.boolean().optional().default(false),
  maxDiscountPercent: z.union([z.string(), z.number()]).optional().default('25'),
  roundToNearestRupee: z.boolean().optional().default(false),
  receiptFooter: z.string().trim().max(240).optional().default('Thank you for dining with us!'),
  billPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .min(1)
    .max(10)
    .regex(/^[A-Z0-9-]+$/, 'Bill prefix must use letters, numbers, or hyphens')
    .optional()
    .default('INV'),
  seedStarterMenu: z.boolean().optional().default(false),
});

export const updateRestaurantSchema = z.object({
  name: z.string().trim().min(1, 'Restaurant name is required').max(120),
  address: z.string().trim().max(300).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  logoUrl: z
    .string()
    .trim()
    .max(500)
    .refine(isSafeAssetOrHttpsUrl, {
      message: 'Logo URL must be a valid https:// URL or uploaded Kanak logo path',
    })
    .optional()
    .nullable(),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .default('')
    .refine((val) => val === '' || gstinRegex.test(val), {
      message: 'GSTIN must be a valid 15-character format (e.g. 29ABCDE1234F1Z5)',
    }),
  fssaiNumber: z
    .string()
    .trim()
    .transform((val) => val.replace(/\s+/g, ''))
    .optional()
    .default('')
    .refine((val) => val === '' || fssaiRegex.test(val), {
      message: 'FSSAI licence number must be 14 digits (e.g. 11223344556677)',
    }),
  showPhoneOnReceipt: z.boolean().optional().default(true),
  showGstinOnReceipt: z.boolean().optional().default(true),
  showFssaiOnReceipt: z.boolean().optional().default(true),
  currency: z.string().trim().min(3).max(5).optional().default('INR'),
  timezone: z.string().trim().min(2).max(60).optional().default('Asia/Kolkata'),
  taxMode: taxModeEnum,
  taxLabel: z.string().trim().min(1).max(20),
  taxRatePercent: z.union([z.string(), z.number()]),
  splitGst: z.boolean(),
  gstType: gstTypeEnum.optional().default('INTRA'),
  serviceChargeEnabled: z.boolean().optional().default(false),
  serviceChargeRatePercent: z.union([z.string(), z.number()]).optional().default('0'),
  enableTableManagement: z.boolean().optional().default(false),
  maxDiscountPercent: z.union([z.string(), z.number()]),
  roundToNearestRupee: z.boolean(),
  receiptFooter: z.string().trim().max(240),
  billPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .min(1)
    .max(10)
    .regex(/^[A-Z0-9-]+$/, 'Bill prefix must use letters, numbers, or hyphens'),
});

export const updatePrinterSettingsSchema = z.object({
  receiptPaperWidth: receiptPaperWidthEnum,
  receiptCustomWidthMm: z.number().int().min(40).max(120).optional().default(80),
  receiptMarginMm: z.number().int().min(0).max(10),
  receiptAlignment: alignmentEnum,
  printerRoute: printerRouteEnum,
  printerName: z.string().trim().min(1).max(120),
  receiptHeaderText: z.string().trim().max(180).optional().default(''),
  receiptFooter: z.string().trim().max(240),
  showReceiptGstDetails: z.boolean().optional(),
  showReceiptCustomerInfo: z.boolean().optional(),
  showReceiptCashierInfo: z.boolean().optional(),
});

export const joinRestaurantSchema = z.object({
  joinCode: z.string().trim().min(4, 'Join code is required').max(32),
  displayName: z.string().trim().min(1).max(80).optional(),
});

const optionalTaxModeField = taxModeEnum.nullable().optional();
const optionalTaxRatePercentField = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .transform((val, ctx) => {
    if (val === undefined || val === null || val === '') return null;
    try {
      const bps = parsePercentToBps(val);
      if (bps < 0 || bps > 10000) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Tax rate must be between 0 and 100%' });
        return z.NEVER;
      }
      return bps;
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid tax rate percentage' });
      return z.NEVER;
    }
  });

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(80),
  isActive: z.boolean().optional().default(true),
  taxMode: optionalTaxModeField,
  taxRateBps: optionalTaxRatePercentField,
});

export const reorderCategoriesSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1),
});

export const menuItemInputSchema = z.object({
  categoryId: z.string().uuid('Valid category is required'),
  name: z.string().trim().min(1, 'Item name is required').max(120),
  price: z
    .union([z.string(), z.number()])
    .transform((val, ctx) => {
      try {
        const paise = parseDecimalToPaise(val);
        if (paise <= 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Selling price must be greater than zero',
          });
          return z.NEVER;
        }
        return paise;
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter a valid selling price (up to 2 decimal places)',
        });
        return z.NEVER;
      }
    }),
  isAvailable: z.boolean().optional().default(true),
  taxMode: optionalTaxModeField,
  taxRateBps: optionalTaxRatePercentField,
  description: z.string().trim().max(300).optional().default(''),
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .refine(isSafeAssetOrHttpsUrl, {
      message: 'Image URL must be a valid https:// URL or uploaded Kanak asset path',
    })
    .optional()
    .default(''),
});

const discountInputSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('NONE') }),
    z.object({
      type: z.literal('PERCENT'),
      percent: z.union([z.string(), z.number()]).transform((v, ctx) => {
        try {
          const bps = parsePercentToBps(v);
          if (bps < 0 || bps > 10000) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Percent must be 0-100' });
            return z.NEVER;
          }
          return bps;
        } catch {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid discount percent' });
          return z.NEVER;
        }
      }),
    }),
    z.object({
      type: z.literal('FLAT'),
      amount: z.union([z.string(), z.number()]).transform((v, ctx) => {
        try {
          return parseDecimalToPaise(v);
        } catch {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid discount amount' });
          return z.NEVER;
        }
      }),
    }),
  ])
  .optional()
  .default({ type: 'NONE' });

export const billMutationSchema = z.object({
  action: z.enum(['DRAFT', 'FINALIZE']),
  billId: z.string().uuid().optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        quantity: z.number().int().min(1).max(9999),
        discount: discountInputSchema,
      })
    )
    .min(1, 'Add at least one item to the bill'),
  discount: discountInputSchema,
  paymentMethod: paymentMethodEnum.optional().default('CASH'),
  paymentSplits: z
    .array(
      z.object({
        method: splitPaymentMethodEnum,
        amountPaise: z.number().int().min(1),
      })
    )
    .max(5)
    .optional()
    .default([]),
  cashTenderedPaise: z.number().int().min(0).optional().nullable(),
  orderType: orderTypeEnum.optional().default('TAKEAWAY'),
  tableId: z.string().uuid().optional().nullable(),
  gstType: gstTypeEnum.optional(),
  applyServiceCharge: z.boolean().optional(),
  customerName: z.string().trim().max(120).optional().default(''),
  billNote: z.string().trim().max(300).optional().default(''),
});

export const createTableSchema = z.object({
  name: z.string().trim().min(1, 'Table name is required').max(40),
  section: z.string().trim().min(1).max(40).optional().default('Main Hall'),
  capacity: z.number().int().min(1).max(50).optional().default(4),
});

export const updateTableSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  section: z.string().trim().min(1).max(40).optional(),
  capacity: z.number().int().min(1).max(50).optional(),
  isActive: z.boolean().optional(),
});

export const transferTableSchema = z.object({
  fromTableId: z.string().uuid(),
  toTableId: z.string().uuid(),
});

export const tableSettingsSchema = z.object({
  enableTableManagement: z.boolean(),
});

export const waiterTableOrderSchema = z.object({
  mode: z.enum(['APPEND', 'REPLACE']).optional().default('APPEND'),
  items: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        quantity: z.number().int().min(1).max(9999),
      })
    )
    .min(1, 'Select at least one menu item'),
  customerName: z.string().trim().max(120).optional(),
  billNote: z.string().trim().max(300).optional(),
});

export const cancelBillSchema = z.object({
  reason: z.string().trim().min(3, 'Provide a cancellation reason (min 3 characters)').max(300),
});

export const recordPrintJobSchema = z.object({
  billId: z.string().uuid().optional().nullable(),
  printerId: z.string().uuid().optional().nullable(),
  printPurpose: z.enum(['RECEIPT', 'KITCHEN', 'KOT', 'BAR', 'COUNTER', 'PACKING', 'BACKUP', 'TEST']).optional().default('RECEIPT'),
  protocol: z.enum(['ESC_POS', 'STAR_PRNT', 'WINDOWS_DRIVER', 'BROWSER']).optional().default('BROWSER'),
  jobType: z.enum(['INITIAL', 'REPRINT', 'TEST']),
  printerRoute: printerRouteEnum.optional().default('BROWSER'),
  paperWidth: paperWidthEnum.optional().default('80mm'),
  status: z
    .enum(['PENDING', 'QUEUED', 'SENT', 'PRINTED', 'FAILED', 'UNKNOWN'])
    .optional()
    .default('SENT'),
  idempotencyKey: z.string().trim().min(6).max(120).optional().nullable(),
  errorDetails: z.string().trim().max(400).optional().nullable(),
});

export function parseValidatedPercentBps(val: string | number, maxBps = 10000): number {
  const bps = parsePercentToBps(val);
  if (bps < 0 || bps > maxBps) {
    throw new Error(`Percentage must be between 0 and ${maxBps / 100}`);
  }
  return bps;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseUuidParam(raw: string | undefined): string | null {
  if (!raw || !UUID_RE.test(raw)) return null;
  return raw;
}

export const updatePrintJobStatusSchema = z.object({
  status: z.enum(['PENDING', 'QUEUED', 'SENT', 'PRINTED', 'FAILED', 'UNKNOWN']),
  errorDetails: z.string().trim().max(400).optional().nullable(),
});

export const cashierCodeActionSchema = z.object({
  enabled: z.boolean().optional(),
  regenerate: z.boolean().optional(),
});

export const menuItemAvailabilitySchema = z.object({
  isAvailable: z.boolean(),
});

export const subscriptionCheckoutSchema = z.object({
  planCode: z.enum(['BASIC', 'GROWTH']),
  billingPeriod: z.enum(['MONTHLY', 'YEARLY']),
  idempotencyKey: z.string().trim().min(8, 'Idempotency key is required').max(120),
});

export const createRazorpayOrderSchema = z.object({
  amount: z
    .number()
    .int('Order amount must be an integer in paise')
    .min(100, 'Minimum order amount is 100 paise')
    .optional(),
  currency: z.string().trim().min(3).max(5).optional().default('INR'),
  receipt: z.string().trim().max(40).optional(),
  planCode: z.enum(['BASIC', 'GROWTH']),
  billingPeriod: z.enum(['MONTHLY', 'YEARLY']),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const verifyRazorpayPaymentSchema = z.object({
  razorpay_order_id: z.string().trim().min(1, 'razorpay_order_id is required'),
  razorpay_payment_id: z.string().trim().min(1, 'razorpay_payment_id is required'),
  razorpay_signature: z.string().trim().min(1, 'razorpay_signature is required'),
  planCode: z.enum(['BASIC', 'GROWTH']),
  billingPeriod: z.enum(['MONTHLY', 'YEARLY']),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const whatsappCallbackSchema = z.object({
  state: z.string().trim().min(10, 'Invalid Embedded Signup session state'),
  mode: z.enum(['META_EMBEDDED', 'SANDBOX']).optional().default('META_EMBEDDED'),
  code: z.string().trim().max(2048).optional(),
  wabaId: z.string().trim().min(3).max(80).optional(),
  phoneNumberId: z.string().trim().min(3).max(80).optional(),
  displayNumber: z.string().trim().min(6).max(32).optional(),
  businessDisplayName: z.string().trim().min(1).max(120).optional(),
});

export const whatsappPreferencesSchema = z.object({
  autoSendOnFinalize: z.boolean(),
  defaultTemplateName: z.string().trim().min(1).max(120).optional(),
});

export const sendWhatsappReceiptSchema = z.object({
  phone: z.string().trim().min(8, 'Customer WhatsApp number is required').max(25),
  consent: z.boolean().refine((v) => v === true, {
    message: 'Customer consent is required before sending a WhatsApp receipt',
  }),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  templateName: z.string().trim().min(1).max(120).optional(),
});

export const printerConnectionTypeEnum = z.enum([
  'USB',
  'BLUETOOTH',
  'LAN',
  'WIFI',
  'SERIAL',
  'WINDOWS_DRIVER',
  'BROWSER',
]);
export const printerProtocolEnum = z.enum(['ESC_POS', 'STAR_PRNT', 'WINDOWS_DRIVER', 'BROWSER']);
export const printerRoleEnum = z.enum(['RECEIPT', 'KITCHEN', 'BAR', 'COUNTER', 'PACKING', 'BACKUP']);
export const printerModelMatchEnum = z.enum(['LISTED', 'UNLISTED', 'UNKNOWN']);

export function isSafeLocalPrinterHost(rawHost: string | undefined): boolean {
  if (!rawHost) return true;
  const host = rawHost.trim().toLowerCase();
  if (!host) return true;
  // Block cloud metadata / wildcard / URL schemes
  if (host.includes('://') || host.includes('/') || host.startsWith('169.254.') || host === '0.0.0.0') {
    return false;
  }
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
    return true;
  }
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const octets = m.slice(1).map(Number);
  if (octets.some((o) => o < 0 || o > 255)) return false;
  const [a, b] = octets;
  // Strictly RFC1918 private LAN ranges: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export const printerCapabilitiesSchema = z.object({
  characterEncoding: z.enum(['CP437', 'CP858', 'UTF-8', 'PC437', 'PC850', 'WPC1252']).default('CP437'),
  supportsAlignment: z.boolean().default(true),
  supportsBold: z.boolean().default(true),
  supportsFontSize: z.boolean().default(true),
  supportsImage: z.boolean().default(true),
  supportsQrCode: z.boolean().default(true),
  supportsBarcode: z.boolean().default(true),
  supportsCut: z.boolean().default(true),
  supportsCashDrawer: z.boolean().default(false),
  supportsDensity: z.boolean().default(false),
  supportsSpeed: z.boolean().default(false),
});

export const printerConnectionConfigSchema = z
  .object({
    ipAddress: z
      .string()
      .trim()
      .max(64)
      .optional()
      .refine((v) => isSafeLocalPrinterHost(v), {
        message: 'Printer IP must be a valid local network IPv4 address (192.168.x.x, 10.x.x.x, 172.16-31.x.x) or .local host',
      }),
    port: z.number().int().min(1).max(65535).optional(),
    usbVendorId: z.string().trim().max(16).optional(),
    usbProductId: z.string().trim().max(16).optional(),
    usbDeviceName: z.string().trim().max(120).optional(),
    bluetoothAddress: z.string().trim().max(64).optional(),
    bluetoothDeviceName: z.string().trim().max(120).optional(),
    serialPort: z
      .string()
      .trim()
      .max(40)
      .regex(/^(COM\d{1,3}|\/dev\/tty[A-Za-z0-9._-]+)?$/i, 'Invalid serial port format (e.g. COM3)')
      .optional(),
    baudRate: z.number().int().min(1200).max(921600).optional(),
    windowsPrinterName: z
      .string()
      .trim()
      .max(120)
      .refine((v) => !/[;&|`$<>]/.test(v), 'Invalid characters in Windows printer name')
      .optional(),
    bridgeId: z.string().uuid().optional(),
    stationTag: z.string().trim().max(60).optional(),
    printDensity: z.number().int().min(1).max(15).optional(),
    printSpeed: z.number().int().min(1).max(10).optional(),
    timeoutMs: z.number().int().min(1000).max(30000).optional(),
    retryLimit: z.number().int().min(0).max(5).optional(),
  })
  .default({});

export const createPrinterSchema = z.object({
  name: z.string().trim().min(1, 'Printer name is required').max(120),
  manufacturer: z.string().trim().min(1).max(80).default('Generic'),
  model: z.string().trim().min(1).max(120).default('Generic ESC/POS'),
  modelMatchType: printerModelMatchEnum.default('LISTED'),
  connectionType: printerConnectionTypeEnum,
  protocol: printerProtocolEnum,
  paperWidth: paperWidthEnum.default('80mm'),
  location: z.string().trim().min(1).max(80).optional().default('Main Counter'),
  assignedRole: printerRoleEnum.default('RECEIPT'),
  assignedPurposes: z.array(printerRoleEnum).min(1).max(6).optional(),
  isDefault: z.boolean().optional().default(false),
  backupPrinterId: z.string().uuid().optional().nullable(),
  connectionConfig: printerConnectionConfigSchema,
  capabilities: printerCapabilitiesSchema.optional(),
  secretCredential: z.string().trim().max(256).optional(),
});

export const updatePrinterSchema = createPrinterSchema.partial().extend({
  name: z.string().trim().min(1).max(120).optional(),
});

export const printerConnectionStatusSchema = z.object({
  connectionStatus: z.enum(['CONNECTED', 'DISCONNECTED', 'CONNECTING', 'ERROR', 'REQUIRES_SETUP']),
  lastError: z.string().trim().max(400).optional().nullable(),
  verifiedBy: z.enum(['BRIDGE_PROBE', 'TEST_PRINT', 'BROWSER_GRANT', 'MANUAL_DISCONNECT']),
});

export const updateFullPrinterSettingsSchema = z.object({
  receiptPaperWidth: receiptPaperWidthEnum,
  receiptCustomWidthMm: z.number().int().min(40).max(120).optional().default(80),
  receiptMarginMm: z.number().int().min(0).max(10),
  receiptAlignment: alignmentEnum,
  printerRoute: printerRouteEnum,
  printerName: z.string().trim().min(1).max(120),
  receiptHeaderText: z.string().trim().max(180).optional().default(''),
  receiptFooter: z.string().trim().max(240),
  defaultReceiptPrinterId: z.string().uuid().optional().nullable(),
  defaultKitchenPrinterId: z.string().uuid().optional().nullable(),
  autoPrintAfterBilling: z.boolean().default(false),
  printCopies: z.number().int().min(1).max(5).default(1),
  enableCutCommand: z.boolean().default(true),
  showReceiptLogo: z.boolean().default(true),
  showReceiptAddress: z.boolean().default(true),
  showReceiptInvoiceNumber: z.boolean().default(true),
  showReceiptPaymentDetails: z.boolean().default(true),
  showReceiptGstDetails: z.boolean().optional().default(true),
  showReceiptCustomerInfo: z.boolean().optional().default(true),
  showReceiptCashierInfo: z.boolean().optional().default(true),
  showReceiptQrCode: z.boolean().default(false),
});

export const createBridgeSchema = z.object({
  name: z.string().trim().min(1, 'Bridge name is required').max(120),
  platform: z.enum(['WINDOWS', 'MACOS', 'LINUX']).default('WINDOWS'),
  localEndpoint: z
    .string()
    .trim()
    .url()
    .refine(
      (u) => /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(u),
      'Bridge local endpoint must bind strictly to http://127.0.0.1 or http://localhost'
    )
    .optional()
    .default('http://127.0.0.1:17420'),
});

export const pairBridgeSchema = z.object({
  pairingCode: z.string().trim().min(6).max(64),
  bridgeName: z.string().trim().min(1).max(120).optional(),
  platform: z.enum(['WINDOWS', 'MACOS', 'LINUX']).optional(),
  appVersion: z.string().trim().max(40).optional(),
});

export const bridgeHeartbeatSchema = z.object({
  appVersion: z.string().trim().max(40).optional(),
  printerStates: z
    .array(
      z.object({
        printerId: z.string().uuid(),
        connectionStatus: z.enum(['CONNECTED', 'DISCONNECTED', 'ERROR']),
        lastError: z.string().trim().max(400).optional().nullable(),
      })
    )
    .optional(),
});

export const bridgeJobAckSchema = z.object({
  status: z.enum(['PRINTED', 'FAILED', 'UNKNOWN']),
  printerId: z.string().uuid().optional().nullable(),
  adapter: z
    .enum([
      'BROWSER',
      'BRIDGE_LAN',
      'BRIDGE_USB',
      'BRIDGE_SERIAL',
      'BRIDGE_WINDOWS',
      'BRIDGE_BLUETOOTH',
      'WEBSERIAL',
      'WEBUSB',
    ])
    .optional()
    .default('BRIDGE_WINDOWS'),
  errorCode: z.string().trim().max(80).optional().nullable(),
  errorMessage: z.string().trim().max(400).optional().nullable(),
});

export const testPrintRequestSchema = z
  .object({
    template: z
      .enum(['BASIC_TEXT', 'RESTAURANT_RECEIPT', 'LOGO', 'QR_CODE', 'BARCODE'])
      .optional()
      .default('RESTAURANT_RECEIPT'),
    openCashDrawer: z.boolean().optional().default(false),
  })
  .default({ template: 'RESTAURANT_RECEIPT', openCashDrawer: false });

export const assignCategoryPrintersSchema = z.object({
  assignments: z
    .array(
      z.object({
        categoryId: z.string().uuid(),
        printerId: z.string().uuid().nullable(),
      })
    )
    .min(1),
});

export const bridgeSyncOfflineSchema = z.object({
  records: z
    .array(
      z.object({
        localJobId: z.string().trim().min(1).max(120),
        billId: z.string().uuid().optional().nullable(),
        printerId: z.string().uuid().optional().nullable(),
        printerName: z.string().trim().max(120).optional().nullable(),
        printPurpose: z.enum(['RECEIPT', 'KITCHEN', 'BAR', 'COUNTER', 'BACKUP', 'TEST']).default('RECEIPT'),
        paperWidth: paperWidthEnum.default('80mm'),
        status: z.enum(['PRINTED', 'FAILED', 'UNKNOWN']),
        adapter: z.string().trim().max(40).default('BRIDGE_WINDOWS'),
        errorMessage: z.string().trim().max(400).optional().nullable(),
        printedAt: z.string().trim().max(64).optional(),
      })
    )
    .max(50),
});

export const virtualPrinterProfileEnum = z.enum([
  'GENERIC_58MM',
  'GENERIC_80MM',
  'GENERIC_3INCH',
]);
export const virtualConnectionEnum = z.enum([
  'USB',
  'BLUETOOTH',
  'NETWORK',
  'SERIAL',
  'BROWSER',
]);
export const virtualPrintJobStatusEnum = z.enum([
  'QUEUED',
  'PROCESSING',
  'PRINTED_SIMULATED',
  'FAILED',
  'CANCELLED',
]);

export const createVirtualPrinterSchema = z.object({
  name: z.string().trim().min(1, 'Virtual printer name is required').max(120),
  profile: virtualPrinterProfileEnum.default('GENERIC_80MM'),
  paperWidth: paperWidthEnum.default('80mm'),
  printableWidthMm: z.number().int().min(36).max(80).optional(),
  columnsPerLine: z.number().int().min(24).max(64).optional(),
  connectionType: virtualConnectionEnum.default('USB'),
  isEnabled: z.boolean().optional().default(true),
});

export const updateVirtualPrinterSchema = createVirtualPrinterSchema.partial();

export const virtualPrinterSettingsSchema = z.object({
  paperWidth: paperWidthEnum.default('80mm'),
  printLogo: z.boolean().default(true),
  printGst: z.boolean().default(true),
  printQrCode: z.boolean().default(true),
  printBarcode: z.boolean().default(false),
  footerText: z.string().trim().max(240).default('Thank you for dining with us!'),
  characterSpacing: z.number().int().min(0).max(12).default(0),
  lineSpacing: z.number().int().min(18).max(60).default(30),
});

export const createVirtualPrintJobSchema = z.object({
  printerId: z.string().uuid().optional().nullable(),
  billId: z.string().uuid().optional().nullable(),
  sourceType: z.enum(['EXISTING_BILL', 'SAMPLE_BILL', 'CUSTOM_BILL']).default('SAMPLE_BILL'),
  billRefLabel: z.string().trim().min(1).max(80).default('SAMPLE-001'),
  printerNameSnapshot: z.string().trim().min(1).max(120),
  paperWidth: paperWidthEnum.default('80mm'),
  connectionType: virtualConnectionEnum.default('USB'),
  status: virtualPrintJobStatusEnum.default('QUEUED'),
  jobPayload: z.record(z.string(), z.unknown()).default({}),
  errorMessage: z.string().trim().max(400).optional().nullable(),
  idempotencyKey: z.string().trim().min(6).max(120).optional().nullable(),
});

export const updateVirtualPrintJobSchema = z.object({
  status: virtualPrintJobStatusEnum,
  errorMessage: z.string().trim().max(400).optional().nullable(),
  incrementRetry: z.boolean().optional(),
  jobPayload: z.record(z.string(), z.unknown()).optional(),
});

const workflowRouteRuleSchema = z.object({
  enabled: z.boolean(),
  primaryPrinterId: z.string().uuid().nullable(),
  backupPrinterId: z.string().uuid().nullable(),
  extraPrinterIds: z.array(z.string().uuid()).max(5).default([]),
  allowBrowserFallback: z.boolean().optional(),
});

export const printRoutingUpdateSchema = z.object({
  routingConfig: z.object({
    receipt: workflowRouteRuleSchema,
    kot: workflowRouteRuleSchema,
    bar: workflowRouteRuleSchema,
    packing: workflowRouteRuleSchema,
  }),
  categoryAssignments: z
    .array(
      z.object({
        categoryId: z.string().uuid(),
        printerId: z.string().uuid().nullable(),
      })
    )
    .optional(),
});

export const kotTemplateUpdateSchema = z.object({
  paperWidth: paperWidthEnum.default('80mm'),
  headerTitle: z.string().trim().min(1).max(60).default('KITCHEN ORDER TICKET'),
  stationLabel: z.string().trim().min(1).max(40).default('MAIN KITCHEN'),
  showKotNumber: z.boolean().default(true),
  showOrderType: z.boolean().default(true),
  showTableNumber: z.boolean().default(true),
  showTimestamp: z.boolean().default(true),
  showModifiers: z.boolean().default(true),
  showSpecialInstructions: z.boolean().default(true),
  showStationName: z.boolean().default(true),
  enableCutCommand: z.boolean().default(true),
  fontSize: z.enum(['NORMAL', 'LARGE']).default('NORMAL'),
  footerText: z.string().trim().max(180).default(''),
});

export const assignCategoryPrintersSchemaFixed = assignCategoryPrintersSchema;
