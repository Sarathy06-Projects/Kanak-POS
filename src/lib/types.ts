export type TenantRole = 'OWNER' | 'CASHIER';
export type TaxMode = 'NONE' | 'EXCLUSIVE' | 'INCLUSIVE';
export type GstType = 'INTRA' | 'INTER';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'SPLIT';
export type SplitPaymentMethod = 'CASH' | 'UPI' | 'CARD';
export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
export type BillStatus = 'DRAFT' | 'FINALIZED' | 'CANCELLED';
export type PaperWidth = '58mm' | '80mm';
export type ReceiptPaperWidth = '58mm' | '80mm' | 'CUSTOM';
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
  receiptHeaderText?: string;
  receiptPaperWidth: ReceiptPaperWidth;
  receiptCustomWidthMm?: number;
  receiptMarginMm: number;
  receiptAlignment: ReceiptAlignment;
  printerRoute: PrinterRoute;
  printerName: string;
  defaultReceiptPrinterId?: string | null;
  defaultKitchenPrinterId?: string | null;
  autoPrintAfterBilling?: boolean;
  printCopies?: number;
  enableCutCommand?: boolean;
  showReceiptLogo?: boolean;
  showReceiptAddress?: boolean;
  showReceiptInvoiceNumber?: boolean;
  showReceiptPaymentDetails?: boolean;
  showReceiptGstDetails?: boolean;
  showReceiptCustomerInfo?: boolean;
  showReceiptCashierInfo?: boolean;
  showReceiptQrCode?: boolean;
  kotTemplateConfig?: KotTemplateConfigClient;
  printRoutingConfig?: PrintRoutingConfigClient;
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
  printerId?: string | null;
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
  billNumber?: string | null;
  printerId?: string | null;
  printerNameSnapshot?: string | null;
  printPurpose?: 'RECEIPT' | 'KITCHEN' | 'KOT' | 'BAR' | 'COUNTER' | 'PACKING' | 'BACKUP' | 'TEST';
  protocol?: 'ESC_POS' | 'STAR_PRNT' | 'WINDOWS_DRIVER' | 'BROWSER';
  jobType: 'INITIAL' | 'REPRINT' | 'TEST';
  printerRoute: PrinterRoute;
  paperWidth: PaperWidth;
  status: 'PENDING' | 'QUEUED' | 'SENT' | 'PRINTED' | 'FAILED' | 'UNKNOWN' | 'CANCELLED';
  attempts: number;
  routingDecision?: Record<string, unknown> | null;
  errorDetails: string | null;
  triggeredByUserId: string;
  acknowledgedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PrintJobAttempt {
  id: string;
  restaurantId: string;
  printJobId: string;
  printerId: string | null;
  attemptNumber: number;
  status: string;
  adapter: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export type PrinterConnectionStatus =
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'ERROR'
  | 'REQUIRES_SETUP';

export interface PrinterCapabilitiesConfig {
  characterEncoding: string;
  supportsAlignment: boolean;
  supportsBold: boolean;
  supportsFontSize: boolean;
  supportsImage: boolean;
  supportsQrCode: boolean;
  supportsBarcode: boolean;
  supportsCut: boolean;
  supportsCashDrawer: boolean;
  supportsDensity: boolean;
  supportsSpeed: boolean;
}

export interface PrinterConnectionConfig {
  ipAddress?: string;
  port?: number;
  usbVendorId?: string;
  usbProductId?: string;
  usbDeviceName?: string;
  bluetoothAddress?: string;
  bluetoothDeviceName?: string;
  serialPort?: string;
  baudRate?: number;
  windowsPrinterName?: string;
  bridgeId?: string;
  stationTag?: string;
  printDensity?: number;
  printSpeed?: number;
  timeoutMs?: number;
  retryLimit?: number;
}

export interface RestaurantPrinter {
  id: string;
  restaurantId: string;
  name: string;
  manufacturer: string;
  model: string;
  modelMatchType: 'LISTED' | 'UNLISTED' | 'UNKNOWN';
  connectionType: 'USB' | 'BLUETOOTH' | 'LAN' | 'WIFI' | 'SERIAL' | 'WINDOWS_DRIVER' | 'BROWSER';
  protocol: 'ESC_POS' | 'STAR_PRNT' | 'WINDOWS_DRIVER' | 'BROWSER';
  paperWidth: PaperWidth;
  location?: string;
  assignedRole: 'RECEIPT' | 'KITCHEN' | 'BAR' | 'COUNTER' | 'PACKING' | 'BACKUP';
  assignedPurposes?: Array<'RECEIPT' | 'KITCHEN' | 'BAR' | 'COUNTER' | 'PACKING' | 'BACKUP'>;
  isDefault: boolean;
  backupPrinterId: string | null;
  connectionConfig: PrinterConnectionConfig;
  capabilities: PrinterCapabilitiesConfig;
  connectionStatus: PrinterConnectionStatus;
  lastError: string | null;
  lastConnectedAt: string | null;
  lastTestPrintAt: string | null;
  hasSecretCredential?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PrintBridge {
  id: string;
  restaurantId: string;
  name: string;
  platform: 'WINDOWS' | 'MACOS' | 'LINUX';
  localEndpoint: string;
  status: 'ONLINE' | 'OFFLINE' | 'PENDING_PAIRING' | 'REVOKED';
  appVersion: string | null;
  lastSeenAt: string | null;
  isPaired: boolean;
  hasActivePairingCode: boolean;
  pairingCodeExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowRouteRuleClient {
  enabled: boolean;
  primaryPrinterId: string | null;
  backupPrinterId: string | null;
  extraPrinterIds: string[];
  allowBrowserFallback?: boolean;
}

export interface PrintRoutingConfigClient {
  receipt: WorkflowRouteRuleClient;
  kot: WorkflowRouteRuleClient;
  bar: WorkflowRouteRuleClient;
  packing: WorkflowRouteRuleClient;
}

export interface KotTemplateConfigClient {
  paperWidth: PaperWidth;
  headerTitle: string;
  stationLabel: string;
  showKotNumber: boolean;
  showOrderType: boolean;
  showTableNumber: boolean;
  showTimestamp: boolean;
  showModifiers: boolean;
  showSpecialInstructions: boolean;
  showStationName: boolean;
  enableCutCommand: boolean;
  fontSize: 'NORMAL' | 'LARGE';
  footerText: string;
}

export interface PrinterAttentionItem {
  id: string;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  category:
    | 'PRINTER_DISCONNECTED'
    | 'BRIDGE_UNAVAILABLE'
    | 'FAILED_PRINT_JOB'
    | 'UNASSIGNED_WORKFLOW'
    | 'CONFIG_ERROR';
  title: string;
  detail: string;
  targetPath: string;
  targetLabel: string;
}

export interface PrinterRecentActivityItem {
  id: string;
  kind: 'PRINT_JOB' | 'FAILED_PRINT' | 'REPRINT' | 'CONFIG';
  title: string;
  subtitle: string;
  status: string;
  timestamp: string;
}

export interface PrinterOverviewResponse {
  overview: {
    totalPrinters: number;
    connectedPrinters: number;
    offlinePrinters?: number;
    attentionPrinters?: number;
    disconnectedPrinters: number;
    jobsTodayCount?: number;
    failedJobsCount?: number;
    pendingJobsCount?: number;
    defaultReceiptPrinter: RestaurantPrinter | null;
    defaultKitchenPrinter: RestaurantPrinter | null;
    lastSuccessfulPrint: PrintJob | null;
    connectionStatus: 'CONNECTED' | 'DISCONNECTED' | 'REQUIRES_SETUP';
    onlineBridgeCount: number;
    lastBridgeHeartbeat?: string | null;
  };
  printers: RestaurantPrinter[];
  bridges: PrintBridge[];
  categories?: Category[];
  routingConfig?: PrintRoutingConfigClient;
  kotTemplateConfig?: KotTemplateConfigClient;
  attentionItems?: PrinterAttentionItem[];
  recentActivity?: PrinterRecentActivityItem[];
  restaurant: Restaurant | null;
}

export interface PrinterDetailResponse {
  printer: RestaurantPrinter;
  assignedCategories: Category[];
  recentJobs: PrintJob[];
  attempts: PrintJobAttempt[];
  bridge: PrintBridge | null;
  routingConfig: PrintRoutingConfigClient;
}

export interface PrintJobDetailResponse {
  printJob: PrintJob & {
    billStatus?: BillStatus | null;
    billTotalPaise?: number | null;
    billOrderType?: OrderType | null;
    billTableName?: string | null;
  };
  attempts: PrintJobAttempt[];
  printer: {
    id: string;
    name: string;
    manufacturer: string;
    model: string;
    connectionType: string;
    protocol: string;
    connectionStatus: PrinterConnectionStatus;
  } | null;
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
  receiptPaperWidth: ReceiptPaperWidth;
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

export type VirtualPrinterProfileType = 'GENERIC_58MM' | 'GENERIC_80MM' | 'GENERIC_3INCH';
export type VirtualConnectionType = 'USB' | 'BLUETOOTH' | 'NETWORK' | 'SERIAL' | 'BROWSER';
export type VirtualPrintJobStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'PRINTED_SIMULATED'
  | 'FAILED'
  | 'CANCELLED';

export interface VirtualPrinterRecord {
  id: string;
  restaurantId: string;
  name: string;
  profile: VirtualPrinterProfileType;
  paperWidth: PaperWidth;
  printableWidthMm: number;
  columnsPerLine: number;
  connectionType: VirtualConnectionType;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VirtualPrinterSettingsRecord {
  id: string;
  restaurantId: string;
  paperWidth: PaperWidth;
  printLogo: boolean;
  printGst: boolean;
  printQrCode: boolean;
  printBarcode: boolean;
  footerText: string;
  characterSpacing: number;
  lineSpacing: number;
  updatedAt: string;
}

export interface VirtualPrinterJobRecord {
  id: string;
  restaurantId: string;
  printerId: string | null;
  billId: string | null;
  isSimulated: boolean;
  sourceType: 'EXISTING_BILL' | 'SAMPLE_BILL' | 'CUSTOM_BILL';
  billRefLabel: string;
  printerNameSnapshot: string;
  paperWidth: PaperWidth;
  connectionType: VirtualConnectionType;
  status: VirtualPrintJobStatus;
  jobPayload: Record<string, unknown>;
  errorMessage: string | null;
  retryCount: number;
  idempotencyKey: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface VirtualPrinterWorkspaceResponse {
  printers: VirtualPrinterRecord[];
  settings: VirtualPrinterSettingsRecord;
  jobs: VirtualPrinterJobRecord[];
  recentBills: Array<{
    id: string;
    billNumber: string | null;
    status: BillStatus;
    totalPaise: number;
    currency: string;
    customerName: string | null;
    orderType: OrderType;
    tableNameSnapshot: string | null;
    createdAt: string;
    finalizedAt: string | null;
  }>;
}
