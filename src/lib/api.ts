import { getActiveSessionToken, setFallbackSessionToken } from './auth';
import {
  fetchWithTenantCache,
  invalidateTenantCache,
  peekTenantCache,
} from './tenant-cache';
import type {
  Bill,
  BillItem,
  BillingPeriod,
  Category,
  DashboardData,
  GstType,
  KotTemplateConfigClient,
  MeResponse,
  MenuItem,
  OrderType,
  PaperWidth,
  PaymentMethod,
  PaymentSplit,
  PlanCode,
  PrintBridge,
  PrinterCapabilitiesConfig,
  PrinterConnectionConfig,
  PrinterConnectionStatus,
  PrinterDetailResponse,
  PrinterOverviewResponse,
  PrinterRoute,
  PrintJob,
  PrintJobDetailResponse,
  PrintRoutingConfigClient,
  PublicDigitalReceipt,
  ReceiptAlignment,
  ReceiptPaperWidth,
  ReportsSummaryResponse,
  Restaurant,
  RestaurantPrinter,
  RestaurantTable,
  TaxMode,
  TenantMember,
  TenantSubscription,
  VirtualConnectionType,
  VirtualPrinterJobRecord,
  VirtualPrinterProfileType,
  VirtualPrinterRecord,
  VirtualPrinterSettingsRecord,
  VirtualPrinterWorkspaceResponse,
  VirtualPrintJobStatus,
  WhatsappAccountSummary,
  WhatsappActiveNumber,
  WhatsappMessageRecord,
  WhatsappMessageStatus,
  WhatsappStatusResponse,
  WhatsappTemplate,
} from './types';

const TENANT_STORAGE_KEY = 'restaurantos.activeTenantId';

export function getStoredTenantId(): string | null {
  try {
    return localStorage.getItem(TENANT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredTenantId(tenantId: string | null) {
  try {
    if (tenantId) {
      localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
    } else {
      localStorage.removeItem(TENANT_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}, retried401 = false): Promise<T> {
  const token = await getActiveSessionToken(retried401);
  if (!token) {
    throw new ApiError('Not authenticated', 401);
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const tenantId = getStoredTenantId();
  if (tenantId && !headers.has('X-Tenant-Id')) {
    headers.set('X-Tenant-Id', tenantId);
  }

  const res = await fetch(`/api${path}`, {
    ...init,
    headers,
  });

  if (res.status === 401 && !retried401) {
    setFallbackSessionToken(null);
    return apiRequest<T>(path, init, true);
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(payload?.error || `Request failed (${res.status})`, res.status);
  }

  return payload as T;
}

export const api = {
  getMe: () => apiRequest<MeResponse>('/me'),

  createRestaurant: (data: {
    name: string;
    address?: string;
    phone?: string;
    gstin?: string;
    fssaiNumber?: string;
    showPhoneOnReceipt?: boolean;
    showGstinOnReceipt?: boolean;
    showFssaiOnReceipt?: boolean;
    currency?: string;
    timezone?: string;
    taxMode?: TaxMode;
    taxLabel?: string;
    taxRatePercent?: string;
    splitGst?: boolean;
    maxDiscountPercent?: string;
    roundToNearestRupee?: boolean;
    receiptFooter?: string;
    billPrefix?: string;
    seedStarterMenu?: boolean;
  }) =>
    apiRequest<{ restaurant: Restaurant }>('/restaurants', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  joinRestaurant: (data: { joinCode: string; displayName?: string }) =>
    apiRequest<{ restaurant: Restaurant }>('/restaurants/join', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  peekProfile: () =>
    peekTenantCache<{ restaurant: Restaurant; members: TenantMember[]; role: 'OWNER' | 'CASHIER' }>(
      getStoredTenantId(),
      'profile'
    ),

  getProfile: (forceRefresh = false) =>
    fetchWithTenantCache(
      getStoredTenantId(),
      'profile',
      120_000,
      () =>
        apiRequest<{ restaurant: Restaurant; members: TenantMember[]; role: 'OWNER' | 'CASHIER' }>(
          '/restaurant/profile'
        ),
      forceRefresh
    ),

  updateProfile: async (data: {
    name: string;
    address?: string;
    phone?: string;
    logoUrl?: string | null;
    gstin?: string;
    fssaiNumber?: string;
    showPhoneOnReceipt?: boolean;
    showGstinOnReceipt?: boolean;
    showFssaiOnReceipt?: boolean;
    currency: string;
    timezone: string;
    taxMode: TaxMode;
    taxLabel: string;
    taxRatePercent: string;
    splitGst: boolean;
    gstType?: GstType;
    serviceChargeEnabled?: boolean;
    serviceChargeRatePercent?: string;
    enableTableManagement?: boolean;
    maxDiscountPercent: string;
    roundToNearestRupee: boolean;
    receiptFooter: string;
    billPrefix: string;
  }) => {
    const res = await apiRequest<{ restaurant: Restaurant }>('/restaurant/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  updateCashierCode: async (data: { enabled?: boolean; regenerate?: boolean }) => {
    const res = await apiRequest<{ restaurant: Restaurant }>('/restaurant/cashier-code', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile');
    return res;
  },

  revokeMember: async (membershipId: string) => {
    const res = await apiRequest<{ member: TenantMember }>(`/restaurant/members/${membershipId}`, {
      method: 'DELETE',
    });
    invalidateTenantCache(getStoredTenantId(), 'profile');
    return res;
  },

  updatePrinterSettings: async (data: {
    receiptPaperWidth: ReceiptPaperWidth;
    receiptCustomWidthMm?: number;
    receiptMarginMm: number;
    receiptAlignment: ReceiptAlignment;
    printerRoute: PrinterRoute;
    printerName: string;
    receiptHeaderText?: string;
    receiptFooter: string;
  }) => {
    const res = await apiRequest<{ restaurant: Restaurant }>('/restaurant/printer', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard', 'prints');
    return res;
  },

  uploadLogo: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await apiRequest<{ logoUrl: string; restaurant: Restaurant }>('/assets/logo', {
      method: 'POST',
      body: form,
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  peekDashboard: () => peekTenantCache<DashboardData>(getStoredTenantId(), 'dashboard'),

  getDashboard: (forceRefresh = false) =>
    fetchWithTenantCache(
      getStoredTenantId(),
      'dashboard',
      45_000,
      () => apiRequest<DashboardData>('/dashboard'),
      forceRefresh
    ),

  peekMenu: () =>
    peekTenantCache<{ categories: Category[]; items: MenuItem[] }>(getStoredTenantId(), 'menu'),

  getMenu: (forceRefresh = false) =>
    fetchWithTenantCache(
      getStoredTenantId(),
      'menu',
      300_000,
      () => apiRequest<{ categories: Category[]; items: MenuItem[] }>('/menu'),
      forceRefresh
    ),

  createCategory: async (data: {
    name: string;
    isActive?: boolean;
    taxMode?: TaxMode | null;
    taxRateBps?: string | number | null;
  }) => {
    const res = await apiRequest<{ category: Category }>('/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'menu');
    return res;
  },

  updateCategory: async (
    id: string,
    data: {
      name: string;
      isActive: boolean;
      taxMode?: TaxMode | null;
      taxRateBps?: string | number | null;
    }
  ) => {
    const res = await apiRequest<{ category: Category }>(`/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'menu');
    return res;
  },

  reorderCategories: async (orderedIds: string[]) => {
    const res = await apiRequest<{ categories: Category[] }>('/categories/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    });
    invalidateTenantCache(getStoredTenantId(), 'menu');
    return res;
  },

  deleteCategory: async (id: string) => {
    const res = await apiRequest<{ deleted: Category }>(`/categories/${id}`, {
      method: 'DELETE',
    });
    invalidateTenantCache(getStoredTenantId(), 'menu');
    return res;
  },

  createMenuItem: async (data: {
    categoryId: string;
    name: string;
    price: string;
    isAvailable: boolean;
    taxMode?: TaxMode | null;
    taxRateBps?: string | number | null;
    description?: string;
    imageUrl?: string;
  }) => {
    const res = await apiRequest<{ item: MenuItem }>('/menu-items', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'menu');
    return res;
  },

  updateMenuItem: async (
    id: string,
    data: {
      categoryId: string;
      name: string;
      price: string;
      isAvailable: boolean;
      taxMode?: TaxMode | null;
      taxRateBps?: string | number | null;
      description?: string;
      imageUrl?: string;
    }
  ) => {
    const res = await apiRequest<{ item: MenuItem }>(`/menu-items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'menu');
    return res;
  },

  toggleMenuItemAvailability: async (id: string, isAvailable: boolean) => {
    const res = await apiRequest<{ item: MenuItem }>(`/menu-items/${id}/availability`, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable }),
    });
    invalidateTenantCache(getStoredTenantId(), 'menu');
    return res;
  },

  deleteMenuItem: async (id: string) => {
    const res = await apiRequest<{ deleted: MenuItem }>(`/menu-items/${id}`, {
      method: 'DELETE',
    });
    invalidateTenantCache(getStoredTenantId(), 'menu');
    return res;
  },

  saveOrFinalizeBill: async (data: {
    action: 'DRAFT' | 'FINALIZE';
    billId?: string;
    idempotencyKey?: string;
    items: Array<{
      menuItemId: string;
      quantity: number;
      discount?:
        | { type: 'NONE' }
        | { type: 'PERCENT'; percent: string }
        | { type: 'FLAT'; amount: string };
    }>;
    discount:
      | { type: 'NONE' }
      | { type: 'PERCENT'; percent: string }
      | { type: 'FLAT'; amount: string };
    paymentMethod: PaymentMethod;
    paymentSplits?: PaymentSplit[];
    cashTenderedPaise?: number | null;
    orderType?: OrderType;
    tableId?: string | null;
    gstType?: GstType;
    applyServiceCharge?: boolean;
    customerName?: string;
    billNote?: string;
  }) => {
    const res = await apiRequest<{
      bill: Bill;
      items: BillItem[];
      restaurant: Restaurant;
      idempotentReplay: boolean;
    }>('/bills', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'dashboard');
    return res;
  },

  listTables: () => apiRequest<{ tables: RestaurantTable[] }>('/tables'),

  updateTableSettings: async (enableTableManagement: boolean) => {
    const res = await apiRequest<{ restaurant: Restaurant }>('/tables/settings', {
      method: 'PATCH',
      body: JSON.stringify({ enableTableManagement }),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  createTable: (data: { name: string; section?: string; capacity?: number }) =>
    apiRequest<{ table: RestaurantTable }>('/tables', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateTable: (
    id: string,
    data: { name?: string; section?: string; capacity?: number; isActive?: boolean }
  ) =>
    apiRequest<{ table: RestaurantTable }>(`/tables/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteTable: (id: string) =>
    apiRequest<{ ok: boolean }>(`/tables/${id}`, {
      method: 'DELETE',
    }),

  transferTable: (fromTableId: string, toTableId: string) =>
    apiRequest<{ bill: Bill; fromTableId: string; toTableId: string }>('/tables/transfer', {
      method: 'POST',
      body: JSON.stringify({ fromTableId, toTableId }),
    }),

  saveTableOrder: async (
    tableId: string,
    data: {
      mode?: 'APPEND' | 'REPLACE';
      items: Array<{ menuItemId: string; quantity: number }>;
      customerName?: string;
      billNote?: string;
    }
  ) => {
    const res = await apiRequest<{
      table: RestaurantTable;
      bill: Bill;
      items: BillItem[];
    }>(`/tables/${tableId}/order`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'dashboard');
    return res;
  },

  getReportsSummary: (params?: { from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const query = qs.toString();
    return apiRequest<ReportsSummaryResponse>(`/reports/summary${query ? `?${query}` : ''}`);
  },

  listBills: (params?: {
    search?: string;
    status?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return apiRequest<{
      bills: Bill[];
      page: number;
      limit: number;
      total: number;
      hasMore: boolean;
    }>(`/bills${query ? `?${query}` : ''}`);
  },

  getBill: (id: string) =>
    apiRequest<{
      bill: Bill;
      items: BillItem[];
      printJobs: PrintJob[];
      whatsappMessages?: WhatsappMessageRecord[];
      restaurant: Restaurant;
    }>(`/bills/${id}`),

  cancelBill: async (id: string, reason: string) => {
    const res = await apiRequest<{ bill: Bill }>(`/bills/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    invalidateTenantCache(getStoredTenantId(), 'dashboard');
    return res;
  },

  deleteDraftBill: async (id: string) => {
    const res = await apiRequest<{ deletedId: string }>(`/bills/${id}`, {
      method: 'DELETE',
    });
    invalidateTenantCache(getStoredTenantId(), 'dashboard');
    return res;
  },

  peekPrintJobs: () => peekTenantCache<{ printJobs: PrintJob[] }>(getStoredTenantId(), 'prints'),

  listPrintJobs: (
    forceRefresh = false,
    filters?: { status?: string; purpose?: string; printerId?: string; from?: string; to?: string }
  ) => {
    const hasFilters = Boolean(
      (filters?.status && filters.status !== 'ALL') ||
        (filters?.purpose && filters.purpose !== 'ALL') ||
        filters?.printerId ||
        filters?.from ||
        filters?.to
    );
    if (!hasFilters) {
      return fetchWithTenantCache(
        getStoredTenantId(),
        'prints',
        60_000,
        () => apiRequest<{ printJobs: PrintJob[] }>('/prints'),
        forceRefresh
      );
    }
    const qs = new URLSearchParams();
    if (filters?.status) qs.set('status', filters.status);
    if (filters?.purpose) qs.set('purpose', filters.purpose);
    if (filters?.printerId) qs.set('printerId', filters.printerId);
    if (filters?.from) qs.set('from', filters.from);
    if (filters?.to) qs.set('to', filters.to);
    return apiRequest<{ printJobs: PrintJob[] }>(`/prints?${qs.toString()}`);
  },

  getPrintJobDetail: (id: string) => apiRequest<PrintJobDetailResponse>(`/prints/${id}`),

  cancelPrintJob: async (id: string) => {
    const res = await apiRequest<{ printJob: PrintJob }>(`/prints/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    invalidateTenantCache(getStoredTenantId(), 'prints', 'dashboard');
    return res;
  },

  recordPrintJob: async (data: {
    billId?: string | null;
    printerId?: string | null;
    printPurpose?:
      | 'RECEIPT'
      | 'KITCHEN'
      | 'KOT'
      | 'BAR'
      | 'COUNTER'
      | 'PACKING'
      | 'BACKUP'
      | 'TEST';
    protocol?: 'ESC_POS' | 'STAR_PRNT' | 'WINDOWS_DRIVER' | 'BROWSER';
    jobType: 'INITIAL' | 'REPRINT' | 'TEST';
    printerRoute: PrinterRoute;
    paperWidth: PaperWidth;
    status: 'PENDING' | 'QUEUED' | 'SENT' | 'PRINTED' | 'FAILED' | 'UNKNOWN';
    idempotencyKey?: string | null;
    errorDetails?: string | null;
  }) => {
    const res = await apiRequest<{ printJob: PrintJob; idempotentReplay?: boolean }>('/prints', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'prints', 'dashboard');
    return res;
  },

  updatePrintJobStatus: async (
    id: string,
    status: 'PENDING' | 'QUEUED' | 'SENT' | 'PRINTED' | 'FAILED' | 'UNKNOWN',
    errorDetails?: string
  ) => {
    const res = await apiRequest<{ printJob: PrintJob }>(`/prints/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, errorDetails }),
    });
    invalidateTenantCache(getStoredTenantId(), 'prints', 'dashboard');
    return res;
  },

  retryPrintJob: async (id: string) => {
    const res = await apiRequest<{ printJob: PrintJob }>(`/prints/${id}/retry`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    invalidateTenantCache(getStoredTenantId(), 'prints', 'dashboard');
    return res;
  },

  getPrintersOverview: () => apiRequest<PrinterOverviewResponse>('/printers/overview'),

  getPrinterDetail: (id: string) => apiRequest<PrinterDetailResponse>(`/printers/${id}`),

  getPrintRouting: () =>
    apiRequest<{
      routingConfig: PrintRoutingConfigClient;
      categories: Category[];
      printers: RestaurantPrinter[];
    }>('/printers/routing'),

  savePrintRouting: async (data: {
    routingConfig: PrintRoutingConfigClient;
    categoryAssignments?: Array<{ categoryId: string; printerId: string | null }>;
  }) => {
    const res = await apiRequest<{
      routingConfig: PrintRoutingConfigClient;
      categories: Category[];
    }>('/printers/routing', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'menu', 'dashboard');
    return res;
  },

  saveKotTemplate: async (data: KotTemplateConfigClient) => {
    const res = await apiRequest<{ kotTemplateConfig: KotTemplateConfigClient; restaurant: Restaurant }>(
      '/printers/kot-template',
      {
        method: 'PUT',
        body: JSON.stringify(data),
      }
    );
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  createPrinter: async (data: {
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
    isDefault?: boolean;
    backupPrinterId?: string | null;
    connectionConfig: PrinterConnectionConfig;
    capabilities?: PrinterCapabilitiesConfig;
    secretCredential?: string;
  }) => {
    const res = await apiRequest<{ printer: RestaurantPrinter }>('/printers', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  updatePrinter: async (id: string, data: Record<string, unknown>) => {
    const res = await apiRequest<{ printer: RestaurantPrinter }>(`/printers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  setDefaultPrinter: async (id: string) => {
    const res = await apiRequest<{ printer: RestaurantPrinter }>(`/printers/${id}/set-default`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  updatePrinterConnectionStatus: async (
    id: string,
    data: {
      connectionStatus: PrinterConnectionStatus;
      lastError?: string | null;
      verifiedBy: 'BRIDGE_PROBE' | 'TEST_PRINT' | 'BROWSER_GRANT' | 'MANUAL_DISCONNECT';
    }
  ) => {
    return apiRequest<{ printer: RestaurantPrinter }>(`/printers/${id}/connection-status`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  runPrinterTestPrint: async (id: string) => {
    const res = await apiRequest<{
      job: PrintJob;
      printer: RestaurantPrinter;
      compiled: unknown;
    }>(`/printers/${id}/test-print`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    invalidateTenantCache(getStoredTenantId(), 'prints');
    return res;
  },

  deletePrinter: async (id: string) => {
    const res = await apiRequest<{ deleted: RestaurantPrinter }>(`/printers/${id}`, {
      method: 'DELETE',
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  updateFullPrinterSettings: async (data: {
    receiptPaperWidth: ReceiptPaperWidth;
    receiptCustomWidthMm?: number;
    receiptMarginMm: number;
    receiptAlignment: ReceiptAlignment;
    printerRoute: PrinterRoute;
    printerName: string;
    receiptHeaderText?: string;
    receiptFooter: string;
    defaultReceiptPrinterId?: string | null;
    defaultKitchenPrinterId?: string | null;
    autoPrintAfterBilling: boolean;
    printCopies: number;
    enableCutCommand: boolean;
    showReceiptLogo: boolean;
    showReceiptAddress: boolean;
    showReceiptInvoiceNumber: boolean;
    showReceiptPaymentDetails: boolean;
    showReceiptGstDetails?: boolean;
    showReceiptCustomerInfo?: boolean;
    showReceiptCashierInfo?: boolean;
    showReceiptQrCode: boolean;
  }) => {
    const res = await apiRequest<{ restaurant: Restaurant }>('/printers/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'profile', 'dashboard');
    return res;
  },

  listPrintBridges: () => apiRequest<{ bridges: PrintBridge[] }>('/print-bridges'),

  createPrintBridge: (data: { name: string; platform: 'WINDOWS' | 'MACOS' | 'LINUX'; localEndpoint?: string }) =>
    apiRequest<{ bridge: PrintBridge; pairingCode: string; expiresAt: string }>('/print-bridges', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  rotateBridgePairing: (id: string) =>
    apiRequest<{ bridge: PrintBridge; pairingCode: string; expiresAt: string }>(
      `/print-bridges/${id}/rotate-pairing`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  revokePrintBridge: (id: string) =>
    apiRequest<{ bridge: PrintBridge }>(`/print-bridges/${id}/revoke`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  deletePrintBridge: (id: string) =>
    apiRequest<{ deleted: PrintBridge }>(`/print-bridges/${id}`, {
      method: 'DELETE',
    }),

  peekSubscription: () =>
    peekTenantCache<{
      activeSubscription: TenantSubscription | null;
      history: TenantSubscription[];
    }>(getStoredTenantId(), 'subscription'),

  getCurrentSubscription: (forceRefresh = false) =>
    fetchWithTenantCache(
      getStoredTenantId(),
      'subscription',
      120_000,
      () =>
        apiRequest<{
          activeSubscription: TenantSubscription | null;
          history: TenantSubscription[];
        }>('/subscriptions/current'),
      forceRefresh
    ),

  createRazorpayOrder: (data: {
    amount?: number;
    currency: string;
    receipt?: string;
    planCode: PlanCode;
    billingPeriod: BillingPeriod;
    idempotencyKey?: string;
  }) =>
    apiRequest<{
      order_id: string;
      amount: number;
      currency: string;
      receipt?: string;
    }>('/create-order', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  verifyRazorpayPayment: async (data: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    planCode: PlanCode;
    billingPeriod: BillingPeriod;
    idempotencyKey?: string;
  }) => {
    const res = await apiRequest<{
      verified: boolean;
      order_id: string;
      payment_id: string;
      subscription?: TenantSubscription;
      idempotentReplay?: boolean;
    }>('/verify-payment', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'subscription', 'whatsappStatus');
    return res;
  },

  startWhatsappConnect: () =>
    apiRequest<{
      state: string;
      metaAppConfigured: boolean;
      appId: string | null;
      configId: string | null;
      graphApiVersion: string;
    }>('/whatsapp/connect/session', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  completeWhatsappCallback: async (data: {
    state: string;
    mode: 'META_EMBEDDED' | 'SANDBOX';
    code?: string;
    wabaId?: string;
    phoneNumberId?: string;
    displayNumber?: string;
    businessDisplayName?: string;
  }) => {
    const res = await apiRequest<{
      connected: boolean;
      account: WhatsappAccountSummary;
      activeNumber: WhatsappActiveNumber;
      templates: WhatsappTemplate[];
    }>('/whatsapp/callback', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateTenantCache(getStoredTenantId(), 'whatsappStatus');
    return res;
  },

  peekWhatsappStatus: () =>
    peekTenantCache<WhatsappStatusResponse>(getStoredTenantId(), 'whatsappStatus'),

  getWhatsappStatus: (forceRefresh = false) =>
    fetchWithTenantCache(
      getStoredTenantId(),
      'whatsappStatus',
      120_000,
      () => apiRequest<WhatsappStatusResponse>('/whatsapp/status'),
      forceRefresh
    ),

  updateWhatsappPreferences: async (data: {
    autoSendOnFinalize: boolean;
    defaultTemplateName?: string;
  }) => {
    const res = await apiRequest<{ account: { autoSendOnFinalize: boolean; defaultTemplateName: string } }>(
      '/whatsapp/preferences',
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
    invalidateTenantCache(getStoredTenantId(), 'whatsappStatus');
    return res;
  },

  syncWhatsappTemplates: async () => {
    const res = await apiRequest<{ templates: WhatsappTemplate[] }>('/whatsapp/templates/sync', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    invalidateTenantCache(getStoredTenantId(), 'whatsappStatus');
    return res;
  },

  disconnectWhatsapp: async () => {
    const res = await apiRequest<{ disconnected: boolean }>('/whatsapp/connection', {
      method: 'DELETE',
    });
    invalidateTenantCache(getStoredTenantId(), 'whatsappStatus');
    return res;
  },

  sendBillWhatsappReceipt: async (
    billId: string,
    data: {
      phone: string;
      consent: boolean;
      idempotencyKey?: string;
      templateName?: string;
    }
  ) => {
    const res = await apiRequest<{ message: WhatsappMessageRecord; idempotentReplay: boolean }>(
      `/bills/${billId}/whatsapp-receipt`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
    invalidateTenantCache(getStoredTenantId(), 'whatsappStatus');
    return res;
  },

  retryWhatsappMessage: async (messageId: string) => {
    const res = await apiRequest<{ message: WhatsappMessageRecord }>(
      `/whatsapp/messages/${messageId}/retry`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
    invalidateTenantCache(getStoredTenantId(), 'whatsappStatus');
    return res;
  },

  getBillWhatsappStatus: (billId: string) =>
    apiRequest<{
      messages: WhatsappMessageRecord[];
      latestStatus: WhatsappMessageStatus | null;
      receiptUrl: string | null;
    }>(`/bills/${billId}/message-status`),

  getVirtualPrinterWorkspace: () =>
    apiRequest<VirtualPrinterWorkspaceResponse>('/virtual-printers/workspace'),

  createVirtualPrinter: (data: {
    name: string;
    profile: VirtualPrinterProfileType;
    paperWidth: PaperWidth;
    printableWidthMm?: number;
    columnsPerLine?: number;
    connectionType: VirtualConnectionType;
    isEnabled?: boolean;
  }) =>
    apiRequest<{ printer: VirtualPrinterRecord }>('/virtual-printers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateVirtualPrinter: (
    id: string,
    data: {
      name?: string;
      profile?: VirtualPrinterProfileType;
      paperWidth?: PaperWidth;
      printableWidthMm?: number;
      columnsPerLine?: number;
      connectionType?: VirtualConnectionType;
      isEnabled?: boolean;
    }
  ) =>
    apiRequest<{ printer: VirtualPrinterRecord }>(`/virtual-printers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteVirtualPrinter: (id: string) =>
    apiRequest<{ deletedId: string }>(`/virtual-printers/${id}`, {
      method: 'DELETE',
    }),

  updateVirtualPrinterSettings: (data: {
    paperWidth: PaperWidth;
    printLogo: boolean;
    printGst: boolean;
    printQrCode: boolean;
    printBarcode: boolean;
    footerText: string;
    characterSpacing: number;
    lineSpacing: number;
  }) =>
    apiRequest<{ settings: VirtualPrinterSettingsRecord }>('/virtual-printers/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  createVirtualPrintJob: (data: {
    printerId?: string | null;
    billId?: string | null;
    sourceType: 'EXISTING_BILL' | 'SAMPLE_BILL' | 'CUSTOM_BILL';
    billRefLabel: string;
    printerNameSnapshot: string;
    paperWidth: PaperWidth;
    connectionType: VirtualConnectionType;
    status: VirtualPrintJobStatus;
    jobPayload: Record<string, unknown>;
    errorMessage?: string | null;
    idempotencyKey?: string | null;
  }) =>
    apiRequest<{ job: VirtualPrinterJobRecord; idempotentReplay: boolean }>(
      '/virtual-printers/jobs',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  updateVirtualPrintJob: (
    id: string,
    data: {
      status: VirtualPrintJobStatus;
      errorMessage?: string | null;
      incrementRetry?: boolean;
      jobPayload?: Record<string, unknown>;
    }
  ) =>
    apiRequest<{ job: VirtualPrinterJobRecord }>(`/virtual-printers/jobs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  clearVirtualPrintJobs: (scope: 'QUEUED' | 'ALL' = 'QUEUED') =>
    apiRequest<{ clearedCount: number }>('/virtual-printers/jobs/clear', {
      method: 'POST',
      body: JSON.stringify({ scope }),
    }),
};

export async function fetchPublicDigitalReceipt(token: string): Promise<PublicDigitalReceipt> {
  const res = await fetch(`/api/public/receipts/${encodeURIComponent(token)}`);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.receipt) {
    throw new ApiError(payload?.error || 'Receipt link is invalid or expired', res.status);
  }
  return payload.receipt as PublicDigitalReceipt;
}
