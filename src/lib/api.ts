import { getActiveSessionToken } from './auth';
import type {
  Bill,
  BillItem,
  BillingPeriod,
  Category,
  DashboardData,
  MeResponse,
  MenuItem,
  PaperWidth,
  PaymentMethod,
  PlanCode,
  PrinterRoute,
  PrintJob,
  PublicDigitalReceipt,
  ReceiptAlignment,
  Restaurant,
  TaxMode,
  TenantMember,
  TenantSubscription,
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

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getActiveSessionToken();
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

  getProfile: () =>
    apiRequest<{ restaurant: Restaurant; members: TenantMember[]; role: 'OWNER' | 'CASHIER' }>(
      '/restaurant/profile'
    ),

  updateProfile: (data: {
    name: string;
    address?: string;
    phone?: string;
    logoUrl?: string | null;
    gstin?: string;
    currency: string;
    timezone: string;
    taxMode: TaxMode;
    taxLabel: string;
    taxRatePercent: string;
    splitGst: boolean;
    maxDiscountPercent: string;
    roundToNearestRupee: boolean;
    receiptFooter: string;
    billPrefix: string;
  }) =>
    apiRequest<{ restaurant: Restaurant }>('/restaurant/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  updateCashierCode: (data: { enabled?: boolean; regenerate?: boolean }) =>
    apiRequest<{ restaurant: Restaurant }>('/restaurant/cashier-code', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  revokeMember: (membershipId: string) =>
    apiRequest<{ member: TenantMember }>(`/restaurant/members/${membershipId}`, {
      method: 'DELETE',
    }),

  updatePrinterSettings: (data: {
    receiptPaperWidth: PaperWidth;
    receiptMarginMm: number;
    receiptAlignment: ReceiptAlignment;
    printerRoute: PrinterRoute;
    printerName: string;
    receiptFooter: string;
  }) =>
    apiRequest<{ restaurant: Restaurant }>('/restaurant/printer', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  uploadLogo: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiRequest<{ logoUrl: string; restaurant: Restaurant }>('/assets/logo', {
      method: 'POST',
      body: form,
    });
  },

  getDashboard: () => apiRequest<DashboardData>('/dashboard'),

  getMenu: () => apiRequest<{ categories: Category[]; items: MenuItem[] }>('/menu'),

  createCategory: (data: { name: string; isActive?: boolean }) =>
    apiRequest<{ category: Category }>('/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCategory: (id: string, data: { name: string; isActive: boolean }) =>
    apiRequest<{ category: Category }>(`/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  reorderCategories: (orderedIds: string[]) =>
    apiRequest<{ categories: Category[] }>('/categories/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    }),

  deleteCategory: (id: string) =>
    apiRequest<{ deleted: Category }>(`/categories/${id}`, {
      method: 'DELETE',
    }),

  createMenuItem: (data: {
    categoryId: string;
    name: string;
    price: string;
    isAvailable: boolean;
    description?: string;
    imageUrl?: string;
  }) =>
    apiRequest<{ item: MenuItem }>('/menu-items', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateMenuItem: (
    id: string,
    data: {
      categoryId: string;
      name: string;
      price: string;
      isAvailable: boolean;
      description?: string;
      imageUrl?: string;
    }
  ) =>
    apiRequest<{ item: MenuItem }>(`/menu-items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  toggleMenuItemAvailability: (id: string, isAvailable: boolean) =>
    apiRequest<{ item: MenuItem }>(`/menu-items/${id}/availability`, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable }),
    }),

  deleteMenuItem: (id: string) =>
    apiRequest<{ deleted: MenuItem }>(`/menu-items/${id}`, {
      method: 'DELETE',
    }),

  saveOrFinalizeBill: (data: {
    action: 'DRAFT' | 'FINALIZE';
    billId?: string;
    idempotencyKey?: string;
    items: Array<{ menuItemId: string; quantity: number }>;
    discount:
      | { type: 'NONE' }
      | { type: 'PERCENT'; percent: string }
      | { type: 'FLAT'; amount: string };
    paymentMethod: PaymentMethod;
    customerName?: string;
    billNote?: string;
  }) =>
    apiRequest<{
      bill: Bill;
      items: BillItem[];
      restaurant: Restaurant;
      idempotentReplay: boolean;
    }>('/bills', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listBills: (params?: { search?: string; status?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const query = qs.toString();
    return apiRequest<{ bills: Bill[] }>(`/bills${query ? `?${query}` : ''}`);
  },

  getBill: (id: string) =>
    apiRequest<{
      bill: Bill;
      items: BillItem[];
      printJobs: PrintJob[];
      whatsappMessages?: WhatsappMessageRecord[];
      restaurant: Restaurant;
    }>(`/bills/${id}`),

  cancelBill: (id: string, reason: string) =>
    apiRequest<{ bill: Bill }>(`/bills/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  deleteDraftBill: (id: string) =>
    apiRequest<{ deletedId: string }>(`/bills/${id}`, {
      method: 'DELETE',
    }),

  listPrintJobs: () => apiRequest<{ printJobs: PrintJob[] }>('/prints'),

  recordPrintJob: (data: {
    billId?: string | null;
    jobType: 'INITIAL' | 'REPRINT' | 'TEST';
    printerRoute: PrinterRoute;
    paperWidth: PaperWidth;
    status: 'QUEUED' | 'SENT' | 'PRINTED' | 'FAILED';
    errorDetails?: string | null;
  }) =>
    apiRequest<{ printJob: PrintJob }>('/prints', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updatePrintJobStatus: (
    id: string,
    status: 'SENT' | 'PRINTED' | 'FAILED',
    errorDetails?: string
  ) =>
    apiRequest<{ printJob: PrintJob }>(`/prints/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, errorDetails }),
    }),

  getCurrentSubscription: () =>
    apiRequest<{
      activeSubscription: TenantSubscription | null;
      history: TenantSubscription[];
    }>('/subscriptions/current'),

  checkoutSubscription: (data: {
    planCode: PlanCode;
    billingPeriod: BillingPeriod;
    idempotencyKey: string;
  }) =>
    apiRequest<{ subscription: TenantSubscription; idempotentReplay: boolean }>(
      '/subscriptions',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  createRazorpayOrder: (data: {
    amount: number;
    currency: string;
    receipt?: string;
    planCode?: PlanCode;
    billingPeriod?: BillingPeriod;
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

  verifyRazorpayPayment: (data: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    planCode?: PlanCode;
    billingPeriod?: BillingPeriod;
    idempotencyKey?: string;
  }) =>
    apiRequest<{
      verified: boolean;
      order_id: string;
      payment_id: string;
      subscription?: TenantSubscription;
      idempotentReplay?: boolean;
    }>('/verify-payment', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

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

  completeWhatsappCallback: (data: {
    state: string;
    mode: 'META_EMBEDDED' | 'SANDBOX';
    code?: string;
    wabaId?: string;
    phoneNumberId?: string;
    displayNumber?: string;
    businessDisplayName?: string;
  }) =>
    apiRequest<{
      connected: boolean;
      account: WhatsappAccountSummary;
      activeNumber: WhatsappActiveNumber;
      templates: WhatsappTemplate[];
    }>('/whatsapp/callback', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getWhatsappStatus: () => apiRequest<WhatsappStatusResponse>('/whatsapp/status'),

  updateWhatsappPreferences: (data: {
    autoSendOnFinalize: boolean;
    defaultTemplateName?: string;
  }) =>
    apiRequest<{ account: { autoSendOnFinalize: boolean; defaultTemplateName: string } }>(
      '/whatsapp/preferences',
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    ),

  syncWhatsappTemplates: () =>
    apiRequest<{ templates: WhatsappTemplate[] }>('/whatsapp/templates/sync', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  disconnectWhatsapp: () =>
    apiRequest<{ disconnected: boolean }>('/whatsapp/connection', {
      method: 'DELETE',
    }),

  sendBillWhatsappReceipt: (
    billId: string,
    data: {
      phone: string;
      consent: boolean;
      idempotencyKey?: string;
      templateName?: string;
    }
  ) =>
    apiRequest<{ message: WhatsappMessageRecord; idempotentReplay: boolean }>(
      `/bills/${billId}/whatsapp-receipt`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  retryWhatsappMessage: (messageId: string) =>
    apiRequest<{ message: WhatsappMessageRecord }>(`/whatsapp/messages/${messageId}/retry`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getBillWhatsappStatus: (billId: string) =>
    apiRequest<{
      messages: WhatsappMessageRecord[];
      latestStatus: WhatsappMessageStatus | null;
      receiptUrl: string | null;
    }>(`/bills/${billId}/message-status`),
};

export async function fetchPublicDigitalReceipt(token: string): Promise<PublicDigitalReceipt> {
  const res = await fetch(`/api/public/receipts/${encodeURIComponent(token)}`);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.receipt) {
    throw new ApiError(payload?.error || 'Receipt link is invalid or expired', res.status);
  }
  return payload.receipt as PublicDigitalReceipt;
}
