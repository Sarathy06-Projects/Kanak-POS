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
  receiptPaperWidth: paperWidthEnum,
  receiptMarginMm: z.number().int().min(0).max(10),
  receiptAlignment: alignmentEnum,
  printerRoute: printerRouteEnum,
  printerName: z.string().trim().min(1).max(120),
  receiptFooter: z.string().trim().max(240),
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
  jobType: z.enum(['INITIAL', 'REPRINT', 'TEST']),
  printerRoute: printerRouteEnum.optional().default('BROWSER'),
  paperWidth: paperWidthEnum.optional().default('80mm'),
  status: z.enum(['QUEUED', 'SENT', 'PRINTED', 'FAILED']).optional().default('SENT'),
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
  status: z.enum(['SENT', 'PRINTED', 'FAILED']),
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
