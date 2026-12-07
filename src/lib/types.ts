export type TenantRole = 'OWNER' | 'CASHIER';
export type TaxMode = 'NONE' | 'EXCLUSIVE' | 'INCLUSIVE';
export type GstType = 'INTRA' | 'INTER';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'SPLIT';
export type SplitPaymentMethod = 'CASH' | 'UPI' | 'CARD';
export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
export type BillStatus = 'DRAFT' | 'FINALIZED' | 'CANCELLED';
export type PaperWidth = '58mm' | '80mm';
export type ReceiptAlignment = 'LEFT' | 'CENTER';
export type PrinterRoute = 'BROWSER' | 'EDGE_HUB';
export type DiscountType = 'NONE' | 'PERCENT' | 'FLAT';

export interface PaymentSplit {
  method: SplitPaymentMethod;
  amountPaise: number;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface MembershipSummary {
  restaurantId: string;
  restaurantName: string;
  role: TenantRole;
  displayName: string;
  currency: string;
  timezone: string;
}

export interface Restaurant {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  logoKey: string | null;
  logoUrl: string | null;
  gstin: string | null;
  fssaiNumber: string | null;
  showPhoneOnReceipt: boolean;
  showGstinOnReceipt: boolean;
  showFssaiOnReceipt: boolean;
  currency: string;
  timezone: string;
  taxMode: TaxMode;
  taxLabel: string;
  taxRateBps: number;
  splitGst: boolean;
  gstType?: GstType;
  serviceChargeEnabled?: boolean;
  serviceChargeRateBps?: number;
  enableTableManagement?: boolean;
  maxDiscountPercentBps: number;
  roundToNearestRupee: boolean;
  receiptFooter: string;
  receiptPaperWidth: PaperWidth;
  receiptMarginMm: number;
  receiptAlignment: ReceiptAlignment;
  printerRoute: PrinterRoute;
  printerName: string;
  billPrefix: string;
  nextBillSeq: number;
  cashierJoinCode: string | null;
  cashierJoinEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantMember {
  id: string;
  restaurantId: string;
  userId: string;
  role: TenantRole;
  status: 'ACTIVE' | 'REVOKED';
  displayName: string;
  createdAt: string;
}

export interface Category {
  id: string;
  restaurantId: string;
  name: string;
  displayOrder: number;
  isActive: boolean;
  taxMode?: TaxMode | null;
  taxRateBps?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  pricePaise: number;
  isAvailable: boolean;
  taxMode?: TaxMode | null;
  taxRateBps?: number | null;
  description: string | null;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantTable {
  id: string;
  restaurantId: string;
  name: string;
  section: string;
  capacity: number;
  status: 'AVAILABLE' | 'OCCUPIED';
  currentBillId: string | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  currentBill?: {
    id: string;
    tableId: string | null;
    totalPaise: number;
    itemCount?: number;
    customerName: string | null;
    billNote?: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
}

export interface Bill {
  id: string;
  restaurantId: string;
  billNumber: string | null;
  status: BillStatus;
  idempotencyKey: string | null;
  subtotalPaise: number;
  itemDiscountPaise?: number;
  discountType: DiscountType;
  discountValueBps: number;
  discountPaise: number;
  serviceChargeRateBpsSnapshot?: number;
  serviceChargePaise?: number;
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise?: number;
  gstTypeSnapshot?: GstType;
  roundOffPaise: number;
  totalPaise: number;
  taxModeSnapshot: TaxMode;
  taxLabelSnapshot: string;
  taxRateBpsSnapshot: number;
  splitGstSnapshot: boolean;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentSplits?: PaymentSplit[];
  cashTenderedPaise?: number | null;
  changeDuePaise?: number;
  orderType?: OrderType;
  tableId?: string | null;
  tableNameSnapshot?: string | null;
  customerName: string | null;
  billNote: string | null;
  latestWhatsappStatus?: WhatsappMessageStatus | null;
  createdByUserId: string;
  createdByName: string;
  finalizedAt: string | null;
  cancelledAt: string | null;
  cancelledByUserId: string | null;
  cancelledByName: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BillItem {
  id: string;
  restaurantId: string;
  billId: string;
  menuItemId: string | null;
  itemNameSnapshot: string;
  unitPricePaiseSnapshot: number;
  quantity: number;
  discountType?: DiscountType;
  discountValueBps?: number;
  discountPaise?: number;
  taxablePaise?: number;
  taxModeSnapshot?: TaxMode;
  taxRateBpsSnapshot?: number;
  taxPaise?: number;
  cgstPaise?: number;
  sgstPaise?: number;
  igstPaise?: number;
  taxTreatmentSnapshot: string;
  lineTotalPaise: number;
  createdAt: string;
}

export interface PrintJob {
  id: string;
  restaurantId: string;
  billId: string | null;
  jobType: 'INITIAL' | 'REPRINT' | 'TEST';
  printerRoute: PrinterRoute;
  paperWidth: PaperWidth;
  status: 'QUEUED' | 'SENT' | 'PRINTED' | 'FAILED';
  attempts: number;
  errorDetails: string | null;
  triggeredByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardData {
  todayBillCount: number;
  todaySalesPaise: number;
  draftCount: number;
  recentBills: Bill[];
  lastPrintJob: PrintJob | null;
  restaurant: Restaurant;
}

export interface PlanUsageSummary {
  isPaid: boolean;
  planCode: PlanCode | null;
  planName: string;
  monthlyBillsUsed: number;
  monthlyBillsLimit: number | null;
  menuItemsUsed: number;
  menuItemsLimit: number | null;
}

export interface MeResponse {
  user: AuthUser;
  memberships: MembershipSummary[];
  activeTenantId: string | null;
  activeRole: TenantRole | null;
  restaurant: Restaurant | null;
  planUsage?: PlanUsageSummary | null;
}

export interface ReceiptDocument {
  restaurant: Restaurant;
  bill: Bill;
  items: BillItem[];
  isTestPrint?: boolean;
}

export type PlanCode = 'BASIC' | 'GROWTH';
export type BillingPeriod = 'MONTHLY' | 'YEARLY';

export interface TenantSubscription {
  id: string;
  restaurantId: string;
  planCode: PlanCode;
  billingPeriod: BillingPeriod;
  status: 'ACTIVE' | 'SUPERSEDED' | 'CANCELLED';
  idempotencyKey: string;
  basePricePaise: number;
  gstRateBps: number;
  gstPaise: number;
  totalPayablePaise: number;
  currency: string;
  createdByUserId: string;
  activatedAt: string;
  createdAt: string;
}

export type WhatsappMessageStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export interface WhatsappAccountSummary {
  id?: string;
  wabaId?: string;
  businessDisplayName: string;
  connectionStatus: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  connectionMode: 'META_CLOUD' | 'SANDBOX';
  autoSendOnFinalize: boolean;
  defaultTemplateName: string;
  connectedAt?: string;
  disconnectedAt?: string | null;
  lastSuccessfulSendAt?: string | null;
  lastError?: string | null;
}

export interface WhatsappActiveNumber {
  id?: string;
  phoneNumberId?: string;
  maskedNumber: string;
  verificationStatus: string;
  qualityRating?: string;
  isActive?: boolean;
}

export interface WhatsappTemplate {
  id: string;
  metaTemplateName: string;
  language: string;
  category: string;
  approvalStatus: string;
  version: string;
  bodyText: string;
  updatedAt: string;
}

export interface WhatsappMessageRecord {
  id: string;
  billId: string;
  billNumber?: string | null;
  totalPaise?: number | null;
  phoneNumberId: string;
  recipientPhoneMasked: string;
  customerConsent: boolean;
  consentCapturedAt: string;
  templateName: string;
  metaMessageId: string | null;
  receiptUrl: string;
  status: WhatsappMessageStatus;
  attempts: number;
  maxAttempts: number;
  errorCode: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsappStatusResponse {
  connected: boolean;
  account: WhatsappAccountSummary | null;
  activeNumber: WhatsappActiveNumber | null;
  templates: WhatsappTemplate[];
  usage: {
    billingPeriod: string;
    sentCount: number;
    monthlyLimit: number | null;
    planCode: PlanCode | null;
  };
  recentMessages: WhatsappMessageRecord[];
}

export interface PublicDigitalReceipt {
  billNumber: string;
  status: BillStatus;
  finalizedAt: string | null;
  createdAt: string;
  subtotalPaise: number;
  discountPaise: number;
  itemDiscountPaise?: number;
  serviceChargePaise?: number;
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise?: number;
  roundOffPaise: number;
  totalPaise: number;
  taxMode: TaxMode;
  taxLabel: string;
  taxRateBps: number;
  splitGst: boolean;
  gstType?: GstType;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentSplits?: PaymentSplit[];
  cashTenderedPaise?: number | null;
  changeDuePaise?: number;
  orderType?: OrderType;
  tableName?: string | null;
  customerName: string | null;
  restaurantName: string;
  restaurantAddress: string | null;
  restaurantPhone: string | null;
  restaurantGstin: string | null;
  restaurantFssai: string | null;
  receiptFooter: string | null;
  receiptPaperWidth: PaperWidth;
  timezone: string;
  expiresAt: string;
  items: Array<{
    itemName: string;
    unitPricePaise: number;
    quantity: number;
    discountPaise?: number;
    taxablePaise?: number;
    taxRateBps?: number;
    taxMode?: TaxMode;
    taxPaise?: number;
    cgstPaise?: number;
    sgstPaise?: number;
    igstPaise?: number;
    lineTotalPaise: number;
  }>;
}

export interface ReportsSummaryResponse {
  from: string;
  to: string;
  timezone: string;
  currency: string;
  summary: {
    finalizedCount: number;
    cancelledCount: number;
    cancelledPaise: number;
    grossSalesPaise: number;
    itemDiscountPaise: number;
    billDiscountPaise: number;
    totalDiscountPaise: number;
    serviceChargePaise: number;
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    totalTaxPaise: number;
    roundOffPaise: number;
    netSalesPaise: number;
    averageBillPaise: number;
  };
  paymentBreakdown: Array<{
    method: string;
    count: number;
    amountPaise: number;
  }>;
  itemSales: Array<{
    itemName: string;
    quantitySold: number;
    grossPaise: number;
    discountPaise: number;
    taxablePaise: number;
    taxPaise: number;
  }>;
  gstSlabs: Array<{
    taxRateBps: number;
    taxMode: string;
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    taxPaise: number;
  }>;
  dailyTrend: Array<{
    day: string;
    billCount: number;
    netSalesPaise: number;
    taxPaise: number;
  }>;
}
