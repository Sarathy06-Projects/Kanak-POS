import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  CheckCircle2,
  Save,
  RotateCcw,
  MessageCircle,
  Download,
  ArrowRightLeft,
  Clock,
  Tag,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import {
  bpsToPercentString,
  computeCartPreview,
  formatDateTimeInTz,
  formatMoney,
  paiseToInputString,
  parseDecimalToPaiseClient,
} from '../lib/currency';
import { downloadReceiptPdf } from '../lib/pdf-invoice';
import type {
  Bill,
  Category,
  GstType,
  MenuItem,
  OrderType,
  PaymentMethod,
  PaymentSplit,
  ReceiptDocument,
  RestaurantPrinter,
  RestaurantTable,
  SplitPaymentMethod,
  TaxMode,
} from '../lib/types';
import type { PrintExecutionResult } from '../lib/print-engine';
import { Modal } from '../components/Modal';
import { ReceiptTemplate } from '../components/ReceiptTemplate';
import { AppleSegmented } from '../components/AppleControls';
import { WhatsappReceiptSender } from '../components/WhatsappReceiptSender';

interface CartRow {
  menuItemId: string;
  name: string;
  unitPricePaise: number;
  quantity: number;
  discountMode?: 'NONE' | 'PERCENT' | 'FLAT';
  discountInput?: string;
}

interface PersistedDraftCart {
  cart: CartRow[];
  discountMode: 'NONE' | 'PERCENT' | 'FLAT';
  discountInput: string;
  paymentMethod: PaymentMethod;
  customerName: string;
  billNote: string;
}

function getCartStorageKey(tenantId: string | undefined): string | null {
  return tenantId ? `kanak.activeCart.${tenantId}` : null;
}

function loadSavedCart(tenantId: string | undefined): PersistedDraftCart | null {
  const key = getCartStorageKey(tenantId);
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedDraftCart;
    if (!Array.isArray(parsed.cart)) return null;
    return parsed;
  } catch {
    return null;
  }
}

const MenuTile = memo(function MenuTile({
  item,
  categoryName,
  qty,
  currency,
  onAdd,
  onAdjust,
}: {
  item: MenuItem;
  categoryName: string;
  qty: number;
  currency: string;
  onAdd: (item: MenuItem) => void;
  onAdjust: (menuItemId: string, delta: number) => void;
}) {
  return (
    <div
      onClick={() => {
        if (item.isAvailable) onAdd(item);
      }}
      className={`menu-tile-card relative flex min-h-[112px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors duration-150 ${
        !item.isAvailable
          ? 'cursor-not-allowed border-black/[0.05] bg-[#F5F5F7] opacity-55'
          : qty > 0
            ? 'cursor-pointer border-[#0071E3] bg-[#0071E3]/[0.035]'
            : 'cursor-pointer border-black/[0.08] bg-white hover:border-[#0071E3]/45'
      }`}
    >
      <div>
        {categoryName && (
          <div className="truncate text-[11px] font-medium text-[#86868B]">{categoryName}</div>
        )}
        <div className="mt-0.5 text-[14px] font-semibold leading-snug tracking-[-0.01em] text-[#1D1D1F]">
          {item.name}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="font-mono-receipt text-[13.5px] font-semibold tabular-nums text-[#0071E3]">
          {formatMoney(item.pricePaise, currency)}
        </span>

        {!item.isAvailable ? (
          <span className="rounded-full bg-[#FF3B30]/12 px-2 py-0.5 text-[10px] font-semibold text-[#C41E15]">
            Out
          </span>
        ) : qty > 0 ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={`Decrease ${item.name} quantity`}
              onClick={(e) => {
                e.stopPropagation();
                onAdjust(item.id, -1);
              }}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/[0.06] text-[#1D1D1F] transition-colors hover:bg-black/[0.12] active:scale-95"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[18px] text-center text-[13px] font-semibold tabular-nums text-[#1D1D1F]">
              {qty}
            </span>
            <button
              type="button"
              aria-label={`Increase ${item.name} quantity`}
              onClick={(e) => {
                e.stopPropagation();
                onAdd(item);
              }}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#0071E3] text-white transition-colors hover:bg-[#0066CC] active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-label={`Add ${item.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onAdd(item);
            }}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#0071E3] text-white transition-colors hover:bg-[#0066CC] active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
});

const CartLineRow = memo(function CartLineRow({
  row,
  currency,
  onAdjust,
  onRemove,
  onDiscountChange,
}: {
  row: CartRow;
  currency: string;
  onAdjust: (menuItemId: string, delta: number) => void;
  onRemove: (menuItemId: string) => void;
  onDiscountChange: (
    menuItemId: string,
    mode: 'NONE' | 'PERCENT' | 'FLAT',
    input: string
  ) => void;
}) {
  const [showDisc, setShowDisc] = useState(
    Boolean(row.discountMode && row.discountMode !== 'NONE')
  );
  const discMode = row.discountMode || 'NONE';

  return (
    <div className="rounded-xl border border-black/[0.05] bg-[#F5F5F7]/75 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap">
        <div className="min-w-0 flex-1 basis-[130px]">
          <div className="truncate text-[13.5px] font-semibold text-[#1D1D1F]">{row.name}</div>
          <div className="flex items-center gap-2 font-mono-receipt text-[11.5px] text-[#6E6E73]">
            <span>
              {formatMoney(row.unitPricePaise, currency)} × {row.quantity}
            </span>
            <button
              type="button"
              onClick={() => setShowDisc((p) => !p)}
              className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-sans text-[10px] font-semibold ${
                discMode !== 'NONE'
                  ? 'bg-[#34C759]/15 text-[#17722F]'
                  : 'bg-black/[0.05] text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
              title="Item discount"
            >
              <Tag className="h-2.5 w-2.5" />
              {discMode === 'PERCENT' && row.discountInput
                ? `-${row.discountInput}%`
                : discMode === 'FLAT' && row.discountInput
                  ? `-₹${row.discountInput}`
                  : 'Disc'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-full border border-black/[0.07] bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => onAdjust(row.menuItemId, -1)}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#3A3A3C] hover:bg-black/[0.06]"
              aria-label={`Decrease ${row.name}`}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-6 text-center font-mono-receipt text-xs font-bold tabular-nums text-[#1D1D1F]">
              {row.quantity}
            </span>
            <button
              type="button"
              onClick={() => onAdjust(row.menuItemId, 1)}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#3A3A3C] hover:bg-black/[0.06]"
              aria-label={`Increase ${row.name}`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="w-[72px] text-right font-mono-receipt text-[13px] font-semibold tabular-nums text-[#1D1D1F]">
            {formatMoney(row.unitPricePaise * row.quantity, currency)}
          </div>

          <button
            type="button"
            onClick={() => onRemove(row.menuItemId)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#86868B] hover:bg-[#FF3B30]/10 hover:text-[#FF3B30]"
            aria-label={`Remove ${row.name}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showDisc && (
        <div className="mt-2 flex items-center gap-2 border-t border-black/[0.05] pt-2 text-[11px]">
          <select
            value={discMode}
            onChange={(e) =>
              onDiscountChange(
                row.menuItemId,
                e.target.value as 'NONE' | 'PERCENT' | 'FLAT',
                e.target.value === 'NONE' ? '' : row.discountInput || ''
              )
            }
            className="h-7 rounded-lg border border-black/[0.1] bg-white px-2 text-[11px] font-medium"
          >
            <option value="NONE">No Disc</option>
            <option value="PERCENT">% Off</option>
            <option value="FLAT">₹ Off</option>
          </select>
          {discMode !== 'NONE' && (
            <input
              type="text"
              value={row.discountInput || ''}
              onChange={(e) => onDiscountChange(row.menuItemId, discMode, e.target.value)}
              placeholder={discMode === 'PERCENT' ? '10' : '20'}
              className="h-7 w-20 rounded-lg border border-black/[0.1] bg-white px-2 text-right font-mono-receipt text-[11px]"
            />
          )}
        </div>
      )}
    </div>
  );
});

export function BillingPage() {
  const { restaurant, effectiveRole, printReceipt, adjustPlanUsage } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const initialMenuCache = api.peekMenu();
  const initialWaCache = api.peekWhatsappStatus();
  const initialSavedCart = useMemo(
    () => (searchParams.get('draft') ? null : loadSavedCart(restaurant?.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [categories, setCategories] = useState<Category[]>(
    () => initialMenuCache?.value.categories.filter((c) => c.isActive) ?? []
  );
  const [items, setItems] = useState<MenuItem[]>(() => initialMenuCache?.value.items ?? []);
  const [loadingMenu, setLoadingMenu] = useState(!initialMenuCache);

  const [activeCategoryId, setActiveCategoryId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  // Cart state
  const [draftBillId, setDraftBillId] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
  const [cart, setCart] = useState<CartRow[]>(() => initialSavedCart?.cart ?? []);
  const [discountMode, setDiscountMode] = useState<'NONE' | 'PERCENT' | 'FLAT'>(
    () => initialSavedCart?.discountMode ?? 'NONE'
  );
  const [discountInput, setDiscountInput] = useState(() => initialSavedCart?.discountInput ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    () => initialSavedCart?.paymentMethod ?? 'CASH'
  );
  const [customerName, setCustomerName] = useState(() => initialSavedCart?.customerName ?? '');
  const [billNote, setBillNote] = useState(() => initialSavedCart?.billNote ?? '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [waConnected, setWaConnected] = useState(Boolean(initialWaCache?.value.connected));
  const [waMaskedNumber, setWaMaskedNumber] = useState<string | null>(
    initialWaCache?.value.activeNumber?.maskedNumber || null
  );
  const [waAutoSend, setWaAutoSend] = useState(
    Boolean(initialWaCache?.value.account?.autoSendOnFinalize)
  );

  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [finalizedReceipt, setFinalizedReceipt] = useState<ReceiptDocument | null>(null);
  const [availablePrinters, setAvailablePrinters] = useState<RestaurantPrinter[]>([]);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>('');
  const [lastPrintResult, setLastPrintResult] = useState<PrintExecutionResult | null>(null);

  // Enhanced billing state: tables, held bills, split payments, cash change, GST type, service charge
  const [orderType, setOrderType] = useState<OrderType>('TAKEAWAY');
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [heldBills, setHeldBills] = useState<Bill[]>([]);
  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferToTableId, setTransferToTableId] = useState<string>('');
  const [transferring, setTransferring] = useState(false);

  const [gstType, setGstType] = useState<GstType>(() => restaurant?.gstType ?? 'INTRA');
  const [applyServiceCharge, setApplyServiceCharge] = useState<boolean>(
    () => Boolean(restaurant?.serviceChargeEnabled)
  );
  const [paymentSplits, setPaymentSplits] = useState<
    Array<{ method: SplitPaymentMethod; amountInput: string }>
  >([
    { method: 'CASH', amountInput: '' },
    { method: 'UPI', amountInput: '' },
  ]);
  const [cashTenderedInput, setCashTenderedInput] = useState('');

  const currency = restaurant?.currency || 'INR';
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  useEffect(() => {
    const key = getCartStorageKey(restaurant?.id);
    if (!key || draftBillId || finalizedReceipt) return;
    try {
      if (cart.length === 0 && !customerName && !billNote && discountMode === 'NONE') {
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(
          key,
          JSON.stringify({ cart, discountMode, discountInput, paymentMethod, customerName, billNote })
        );
      }
    } catch {
      // ignore storage errors
    }
  }, [restaurant?.id, draftBillId, finalizedReceipt, cart, discountMode, discountInput, paymentMethod, customerName, billNote]);

  useEffect(() => {
    let cancelled = false;
    const draftId = searchParams.get('draft');
    const tableParam = searchParams.get('table');

    if (tableParam && !draftId) {
      setSelectedTableId(tableParam);
      setOrderType('DINE_IN');
    }

    const load = async () => {
      try {
        const [menuRes, billRes] = await Promise.all([
          api.getMenu(Boolean(initialMenuCache?.isStale)),
          draftId ? api.getBill(draftId) : Promise.resolve(null),
        ]);
        if (cancelled) return;

        setCategories(menuRes.categories.filter((c) => c.isActive));
        setItems(menuRes.items);

        if (billRes && billRes.bill.status === 'DRAFT') {
          setDraftBillId(billRes.bill.id);
          setCart(
            billRes.items
              .filter((bi) => bi.menuItemId)
              .map((bi) => ({
                menuItemId: bi.menuItemId!,
                name: bi.itemNameSnapshot,
                unitPricePaise: bi.unitPricePaiseSnapshot,
                quantity: bi.quantity,
                discountMode: bi.discountType || 'NONE',
                discountInput:
                  bi.discountType === 'PERCENT' && bi.discountValueBps
                    ? bpsToPercentString(bi.discountValueBps)
                    : bi.discountType === 'FLAT' && bi.discountPaise
                      ? paiseToInputString(bi.discountPaise)
                      : '',
              }))
          );
          setPaymentMethod(billRes.bill.paymentMethod);
          if (billRes.bill.paymentSplits && billRes.bill.paymentSplits.length >= 2) {
            setPaymentSplits(
              billRes.bill.paymentSplits.map((s) => ({
                method: s.method,
                amountInput: paiseToInputString(s.amountPaise),
              }))
            );
          }
          setOrderType(billRes.bill.orderType || 'TAKEAWAY');
          setSelectedTableId(billRes.bill.tableId || null);
          if (billRes.bill.gstTypeSnapshot) setGstType(billRes.bill.gstTypeSnapshot);
          setApplyServiceCharge((billRes.bill.serviceChargeRateBpsSnapshot ?? 0) > 0);
          setCustomerName(billRes.bill.customerName || '');
          setBillNote(billRes.bill.billNote || '');
          if (billRes.bill.discountType === 'PERCENT') {
            setDiscountMode('PERCENT');
            setDiscountInput(bpsToPercentString(billRes.bill.discountValueBps));
          } else if (billRes.bill.discountType === 'FLAT') {
            setDiscountMode('FLAT');
            setDiscountInput(paiseToInputString(billRes.bill.discountPaise));
          }
        }
      } catch (err) {
        if (!cancelled && !items.length) {
          showToast(err instanceof Error ? err.message : 'Failed to load menu', 'error');
        }
      } finally {
        if (!cancelled) setLoadingMenu(false);
      }

      api
        .getPrintersOverview()
        .then((ov) => {
          if (cancelled) return;
          setAvailablePrinters(ov.printers);
          const defId =
            ov.overview.defaultReceiptPrinter?.id ||
            ov.printers.find((p) => p.isDefault && p.assignedRole === 'RECEIPT')?.id ||
            'BROWSER';
          setSelectedPrinterId(defId);
        })
        .catch(() => {
          // Optional hardware printer list; browser print fallback remains available
        });

      api
        .getWhatsappStatus(Boolean(initialWaCache?.isStale))
        .then((wa) => {
          if (cancelled) return;
          setWaConnected(wa.connected);
          setWaMaskedNumber(wa.activeNumber?.maskedNumber || null);
          setWaAutoSend(Boolean(wa.account?.autoSendOnFinalize));
        })
        .catch(() => {
          // Optional feature; ignore if WhatsApp status unavailable
        });
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeCategoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);
  const categoryNameMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const visibleItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (!activeCategoryIds.has(item.categoryId)) return false;
      if (activeCategoryId !== 'ALL' && item.categoryId !== activeCategoryId) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, activeCategoryIds, activeCategoryId, deferredSearch]);

  const cartQtyMap = useMemo(() => new Map(cart.map((c) => [c.menuItemId, c.quantity])), [cart]);
  const totalCartItems = useMemo(() => cart.reduce((s, r) => s + r.quantity, 0), [cart]);

  const addItemToCart = useCallback(
    (item: MenuItem) => {
      if (!item.isAvailable) {
        showToast(`"${item.name}" is marked unavailable`, 'error');
        return;
      }
      setCart((prev) => {
        const idx = prev.findIndex((row) => row.menuItemId === item.id);
        if (idx >= 0) {
          return prev.map((row, i) => (i === idx ? { ...row, quantity: row.quantity + 1 } : row));
        }
        return [
          ...prev,
          {
            menuItemId: item.id,
            name: item.name,
            unitPricePaise: item.pricePaise,
            quantity: 1,
          },
        ];
      });
    },
    [showToast]
  );

  const adjustQuantity = useCallback((menuItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((row) =>
          row.menuItemId === menuItemId ? { ...row, quantity: row.quantity + delta } : row
        )
        .filter((row) => row.quantity > 0)
    );
  }, []);

  const removeLine = useCallback((menuItemId: string) => {
    setCart((prev) => prev.filter((row) => row.menuItemId !== menuItemId));
  }, []);

  const updateLineDiscount = useCallback(
    (menuItemId: string, mode: 'NONE' | 'PERCENT' | 'FLAT', input: string) => {
      setCart((prev) =>
        prev.map((row) =>
          row.menuItemId === menuItemId
            ? { ...row, discountMode: mode, discountInput: input }
            : row
        )
      );
    },
    []
  );

  const loadWorkspaceExtras = useCallback(async () => {
    try {
      const [draftsRes, tablesRes] = await Promise.all([
        api.listBills({ status: 'DRAFT', limit: 30 }),
        restaurant?.enableTableManagement ? api.listTables() : Promise.resolve({ tables: [] }),
      ]);
      setHeldBills(draftsRes.bills);
      setTables(tablesRes.tables);
    } catch {
      // Non-blocking
    }
  }, [restaurant?.enableTableManagement]);

  useEffect(() => {
    loadWorkspaceExtras();
  }, [loadWorkspaceExtras]);

  const loadDraftById = useCallback(
    async (billId: string) => {
      try {
        const res = await api.getBill(billId);
        if (res.bill.status !== 'DRAFT') {
          showToast('This bill is no longer a draft', 'info');
          return;
        }
        setDraftBillId(res.bill.id);
        setCart(
          res.items
            .filter((bi) => bi.menuItemId)
            .map((bi) => ({
              menuItemId: bi.menuItemId!,
              name: bi.itemNameSnapshot,
              unitPricePaise: bi.unitPricePaiseSnapshot,
              quantity: bi.quantity,
              discountMode: bi.discountType || 'NONE',
              discountInput:
                bi.discountType === 'PERCENT' && bi.discountValueBps
                  ? bpsToPercentString(bi.discountValueBps)
                  : bi.discountType === 'FLAT' && bi.discountPaise
                    ? paiseToInputString(bi.discountPaise)
                    : '',
            }))
        );
        setPaymentMethod(res.bill.paymentMethod);
        if (res.bill.paymentSplits && res.bill.paymentSplits.length >= 2) {
          setPaymentSplits(
            res.bill.paymentSplits.map((s) => ({
              method: s.method,
              amountInput: paiseToInputString(s.amountPaise),
            }))
          );
        }
        setOrderType(res.bill.orderType || 'TAKEAWAY');
        setSelectedTableId(res.bill.tableId || null);
        if (res.bill.gstTypeSnapshot) setGstType(res.bill.gstTypeSnapshot);
        setApplyServiceCharge((res.bill.serviceChargeRateBpsSnapshot ?? 0) > 0);
        setCustomerName(res.bill.customerName || '');
        setBillNote(res.bill.billNote || '');
        if (res.bill.discountType === 'PERCENT') {
          setDiscountMode('PERCENT');
          setDiscountInput(bpsToPercentString(res.bill.discountValueBps));
        } else if (res.bill.discountType === 'FLAT') {
          setDiscountMode('FLAT');
          setDiscountInput(paiseToInputString(res.bill.discountPaise));
        } else {
          setDiscountMode('NONE');
          setDiscountInput('');
        }
        setHeldModalOpen(false);
        showToast('Draft bill loaded into counter', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load draft bill', 'error');
      }
    },
    [showToast]
  );

  const resetCartForNextBill = () => {
    const key = getCartStorageKey(restaurant?.id);
    if (key) {
      try {
        sessionStorage.removeItem(key);
      } catch {
        // ignore
      }
    }
    setDraftBillId(null);
    setIdempotencyKey(crypto.randomUUID());
    setCart([]);
    setDiscountMode('NONE');
    setDiscountInput('');
    setPaymentMethod('CASH');
    setPaymentSplits([
      { method: 'CASH', amountInput: '' },
      { method: 'UPI', amountInput: '' },
    ]);
    setCashTenderedInput('');
    setOrderType('TAKEAWAY');
    setSelectedTableId(null);
    setShowTablePicker(false);
    setGstType(restaurant?.gstType ?? 'INTRA');
    setApplyServiceCharge(Boolean(restaurant?.serviceChargeEnabled));
    setCustomerName('');
    setBillNote('');
    setCustomerPhone('');
    setWhatsappConsent(false);
    setFinalizedReceipt(null);
    if (searchParams.has('draft')) {
      searchParams.delete('draft');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const categoryTaxMap = useMemo(() => {
    const map = new Map<string, { taxMode: TaxMode | null; taxRateBps: number | null }>();
    for (const c of categories) {
      map.set(c.id, { taxMode: c.taxMode ?? null, taxRateBps: c.taxRateBps ?? null });
    }
    return map;
  }, [categories]);

  const itemByIdMap = useMemo(() => {
    const map = new Map<string, MenuItem>();
    for (const it of items) {
      map.set(it.id, it);
    }
    return map;
  }, [items]);

  const preview = useMemo(() => {
    return computeCartPreview(
      cart.map((c) => {
        const mi = itemByIdMap.get(c.menuItemId);
        const catTax = mi ? categoryTaxMap.get(mi.categoryId) : undefined;
        return {
          ...c,
          lineTotalPaise: c.unitPricePaise * c.quantity,
          taxModeOverride: mi?.taxMode ?? catTax?.taxMode ?? null,
          taxRateBpsOverride: mi?.taxRateBps ?? catTax?.taxRateBps ?? null,
        };
      }),
      discountMode,
      discountInput,
      {
        taxMode: restaurant?.taxMode || 'EXCLUSIVE',
        taxRateBps: restaurant?.taxRateBps ?? 500,
        splitGst: restaurant?.splitGst ?? true,
        gstType,
        serviceChargeRateBps: applyServiceCharge ? (restaurant?.serviceChargeRateBps ?? 0) : 0,
        maxDiscountPercentBps: restaurant?.maxDiscountPercentBps ?? 2500,
        roundToNearestRupee: restaurant?.roundToNearestRupee ?? false,
      }
    );
  }, [cart, discountMode, discountInput, restaurant, gstType, applyServiceCharge, itemByIdMap, categoryTaxMap]);

  const cashTenderedPaise = useMemo(() => {
    if (!cashTenderedInput.trim()) return null;
    return parseDecimalToPaiseClient(cashTenderedInput);
  }, [cashTenderedInput]);

  const cashPortionPaise = useMemo(() => {
    if (paymentMethod === 'CASH') return preview.totalPaise;
    if (paymentMethod === 'SPLIT') {
      return paymentSplits.reduce((sum, s) => {
        if (s.method !== 'CASH') return sum;
        const p = parseDecimalToPaiseClient(s.amountInput || '0');
        return sum + (p ?? 0);
      }, 0);
    }
    return 0;
  }, [paymentMethod, paymentSplits, preview.totalPaise]);

  const changeDuePaise = useMemo(() => {
    if (cashTenderedPaise === null || cashPortionPaise <= 0) return 0;
    return Math.max(0, cashTenderedPaise - cashPortionPaise);
  }, [cashTenderedPaise, cashPortionPaise]);

  const buildDiscountPayload = (mode = discountMode, val = discountInput) => {
    if (mode === 'PERCENT' && val.trim()) {
      return { type: 'PERCENT' as const, percent: val.trim() };
    }
    if (mode === 'FLAT' && val.trim()) {
      return { type: 'FLAT' as const, amount: val.trim() };
    }
    return { type: 'NONE' as const };
  };

  const handleSubmitBill = async (action: 'DRAFT' | 'FINALIZE', andPrint = false) => {
    if (!cart.length) {
      showToast('Add at least one item to the cart', 'error');
      return;
    }
    if (preview.discountError) {
      showToast(preview.discountError, 'error');
      return;
    }

    let resolvedSplits: PaymentSplit[] = [];
    if (paymentMethod === 'SPLIT') {
      for (const s of paymentSplits) {
        const paise = parseDecimalToPaiseClient(s.amountInput || '0');
        if (paise === null || paise <= 0) {
          showToast('Enter valid positive amounts for all split payments', 'error');
          return;
        }
        resolvedSplits.push({ method: s.method, amountPaise: paise });
      }
      const splitSum = resolvedSplits.reduce((acc, s) => acc + s.amountPaise, 0);
      if (action === 'FINALIZE' && splitSum !== preview.totalPaise) {
        showToast(
          `Split amounts (${formatMoney(splitSum, currency)}) must equal Grand Total (${formatMoney(preview.totalPaise, currency)})`,
          'error'
        );
        return;
      }
    }

    if (
      action === 'FINALIZE' &&
      cashTenderedPaise !== null &&
      cashPortionPaise > 0 &&
      cashTenderedPaise < cashPortionPaise
    ) {
      showToast('Cash tendered cannot be less than cash payable amount', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.saveOrFinalizeBill({
        action,
        billId: draftBillId ?? undefined,
        idempotencyKey: action === 'FINALIZE' ? idempotencyKey : undefined,
        items: cart.map((c) => ({
          menuItemId: c.menuItemId,
          quantity: c.quantity,
          discount: buildDiscountPayload(c.discountMode || 'NONE', c.discountInput || ''),
        })),
        discount: buildDiscountPayload(),
        paymentMethod,
        paymentSplits: paymentMethod === 'SPLIT' ? resolvedSplits : [],
        cashTenderedPaise,
        orderType: selectedTableId ? 'DINE_IN' : orderType,
        tableId: selectedTableId,
        gstType,
        applyServiceCharge,
        customerName: customerName.trim() || undefined,
        billNote: billNote.trim() || undefined,
      });

      await loadWorkspaceExtras();

      if (action === 'DRAFT') {
        setDraftBillId(res.bill.id);
        showToast(
          selectedTableId
            ? `Draft held for ${res.bill.tableNameSnapshot || 'table'}`
            : 'Draft bill saved',
          'success'
        );
      } else {
        const key = getCartStorageKey(restaurant?.id);
        if (key) {
          try {
            sessionStorage.removeItem(key);
          } catch {
            // ignore
          }
        }
        const doc: ReceiptDocument = {
          restaurant: res.restaurant,
          bill: res.bill,
          items: res.items,
        };
        setFinalizedReceipt(doc);
        setLastPrintResult(null);
        if (!res.idempotentReplay) {
          adjustPlanUsage((prev) => ({
            ...prev,
            monthlyBillsUsed: prev.monthlyBillsUsed + 1,
          }));
        }
        showToast(
          res.idempotentReplay
            ? `Returned finalized bill ${res.bill.billNumber}`
            : `Bill ${res.bill.billNumber} finalized!`,
          'success'
        );
        const shouldAutoPrint =
          andPrint || (Boolean(restaurant?.autoPrintAfterBilling) && !res.idempotentReplay);
        if (shouldAutoPrint) {
          const chosenPrinter =
            selectedPrinterId && selectedPrinterId !== 'BROWSER'
              ? availablePrinters.find((p) => p.id === selectedPrinterId) || null
              : null;
          printReceipt(doc, 'INITIAL', {
            printer: chosenPrinter,
            forceBrowserFallback: selectedPrinterId === 'BROWSER',
          }).then((pRes) => {
            setLastPrintResult(pRes);
          });
        }
        // WA-09 & WA-10: optional non-blocking background auto-send when enabled & consented
        if (waConnected && waAutoSend && customerPhone.trim() && whatsappConsent) {
          api
            .sendBillWhatsappReceipt(res.bill.id, {
              phone: customerPhone.trim(),
              consent: true,
              idempotencyKey: `auto_${res.bill.id}`,
            })
            .then((waRes) => {
              if (waRes.message.status === 'FAILED') {
                showToast(
                  waRes.message.errorMessage || 'WhatsApp receipt send failed (bill saved safely)',
                  'info'
                );
              } else {
                showToast(`WhatsApp receipt queued from ${waMaskedNumber || 'connected number'}`, 'info');
              }
            })
            .catch(() => {
              // Finalized bill and printing are unaffected
            });
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to process bill', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const scrollToCart = () => {
    document.getElementById('billing-cart-panel')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className={`grid gap-5 lg:grid-cols-12 ${cart.length > 0 ? 'pb-20 lg:pb-0' : ''}`}>
      {/* Left: Menu Selection Canvas */}
      <section className="apple-card flex min-w-0 flex-col p-4 sm:p-5 lg:col-span-7">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#86868B]" />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && visibleItems.length > 0) {
                  e.preventDefault();
                  const firstAvailable = visibleItems.find((i) => i.isAvailable);
                  if (firstAvailable) addItemToCart(firstAvailable);
                }
              }}
              placeholder="Search menu items (Enter to add)..."
              className="h-11 w-full rounded-full border border-black/[0.08] bg-[#F5F5F7] pr-12 pl-10 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:ring-4 focus:ring-[#0071E3]/15 focus:outline-none"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-3.5 hidden -translate-y-1/2 rounded-md border border-black/10 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#86868B] sm:inline">
              /
            </kbd>
          </div>
          <button
            type="button"
            onClick={() => setHeldModalOpen(true)}
            className="apple-btn-secondary min-h-11 rounded-full px-4 text-xs"
          >
            <Clock className="h-4 w-4 text-[#0071E3]" />
            Held ({heldBills.length})
          </button>
          {restaurant?.enableTableManagement && tables.length > 0 && (
            <button
              type="button"
              onClick={() => setShowTablePicker((prev) => !prev)}
              className={`min-h-11 rounded-full px-4 text-xs font-semibold transition-all ${
                selectedTableId || showTablePicker
                  ? 'border border-[#0071E3]/35 bg-[#0071E3]/10 text-[#0071E3]'
                  : 'apple-btn-secondary'
              }`}
            >
              {selectedTableId
                ? `Table: ${tables.find((t) => t.id === selectedTableId)?.name || 'Selected'}`
                : 'Table (Optional)'}
            </button>
          )}
          {effectiveRole === 'OWNER' && (
            <Link to="/menu" className="apple-btn-secondary min-h-11 rounded-full">
              Edit Menu
            </Link>
          )}
        </div>

        {/* Optional Collapsible Dine-in Table Selector */}
        {restaurant?.enableTableManagement && tables.length > 0 && showTablePicker && (
          <div className="mb-4 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/70 p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1D1D1F]">
                Select Table (Optional · {tables.filter((t) => t.status === 'AVAILABLE').length}{' '}
                available)
              </span>
              <div className="flex items-center gap-3">
                {selectedTableId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTableId(null);
                      setOrderType('TAKEAWAY');
                      setShowTablePicker(false);
                    }}
                    className="font-semibold text-[#0071E3] hover:underline"
                  >
                    Clear Table
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowTablePicker(false)}
                  className="font-semibold text-[#6E6E73] hover:text-[#1D1D1F]"
                >
                  Hide
                </button>
              </div>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {tables
                .filter((t) => t.isActive)
                .map((t) => {
                  const isSelected = selectedTableId === t.id;
                  const isOccupied = t.status === 'OCCUPIED';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        if (isOccupied && t.currentBillId && t.currentBillId !== draftBillId) {
                          loadDraftById(t.currentBillId);
                        } else if (isSelected) {
                          setSelectedTableId(null);
                          setOrderType('TAKEAWAY');
                        } else {
                          setSelectedTableId(t.id);
                          setOrderType('DINE_IN');
                        }
                        setShowTablePicker(false);
                      }}
                      className={`shrink-0 rounded-xl border px-3 py-2 text-left text-xs transition-all ${
                        isSelected
                          ? 'border-[#0071E3] bg-[#0071E3] text-white shadow-xs'
                          : isOccupied
                            ? 'border-[#FF9500]/40 bg-[#FF9500]/12 text-[#8F4A00]'
                            : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:border-[#0071E3]/50'
                      }`}
                    >
                      <div className="font-bold">{t.name}</div>
                      <div
                        className={`text-[10px] ${
                          isSelected
                            ? 'text-white/85'
                            : isOccupied
                              ? 'font-semibold text-[#B25E00]'
                              : 'text-[#17722F]'
                        }`}
                      >
                        {isOccupied && t.currentBill
                          ? formatMoney(t.currentBill.totalPaise, currency)
                          : 'Available'}
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* Category Pills */}
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveCategoryId('ALL')}
            className={`min-h-9 shrink-0 rounded-full px-4 text-xs font-semibold transition-all ${
              activeCategoryId === 'ALL'
                ? 'bg-[#1D1D1F] text-white shadow-xs'
                : 'bg-[#F5F5F7] text-[#3A3A3C] hover:bg-black/[0.08]'
            }`}
          >
            All Items
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategoryId(cat.id)}
              className={`min-h-9 shrink-0 rounded-full px-4 text-xs font-semibold transition-all ${
                activeCategoryId === cat.id
                  ? 'bg-[#1D1D1F] text-white shadow-xs'
                  : 'bg-[#F5F5F7] text-[#3A3A3C] hover:bg-black/[0.08]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Touch-Friendly POS Food Tiles */}
        {loadingMenu ? (
          <div className="py-16 text-center text-sm text-[#86868B]">Loading menu...</div>
        ) : !visibleItems.length ? (
          <div className="rounded-2xl border border-dashed border-black/15 p-12 text-center text-sm text-[#6E6E73]">
            No items match your selection.{' '}
            {effectiveRole === 'OWNER' && (
              <Link to="/menu" className="font-semibold text-[#0071E3] hover:underline">
                Add items in Menu Management
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {visibleItems.map((item) => (
              <MenuTile
                key={item.id}
                item={item}
                categoryName={categoryNameMap.get(item.categoryId) || ''}
                qty={cartQtyMap.get(item.id) || 0}
                currency={currency}
                onAdd={addItemToCart}
                onAdjust={adjustQuantity}
              />
            ))}
          </div>
        )}
      </section>

      {/* Right: Sticky Inspector Cart */}
      <section
        id="billing-cart-panel"
        className="apple-card flex h-fit min-w-0 flex-col p-4 sm:p-5 lg:sticky lg:top-20 lg:col-span-5"
      >
        <div className="mb-3.5 space-y-2.5 border-b border-black/[0.06] pb-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
                {draftBillId ? 'Editing Draft Bill' : 'Current Bill'}
              </h2>
              <p className="text-xs text-[#6E6E73]">
                {totalCartItems} items selected
                {selectedTableId && (
                  <>
                    {' · '}Table {tables.find((t) => t.id === selectedTableId)?.name || ''}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTableId(null);
                        setOrderType('TAKEAWAY');
                      }}
                      className="ml-2 font-semibold text-[#0071E3] hover:underline"
                    >
                      Clear Table
                    </button>
                  </>
                )}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {draftBillId &&
                selectedTableId &&
                restaurant?.enableTableManagement &&
                tables.some((t) => t.status === 'AVAILABLE' && t.id !== selectedTableId) && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstAvail = tables.find(
                        (t) => t.status === 'AVAILABLE' && t.isActive && t.id !== selectedTableId
                      );
                      setTransferToTableId(firstAvail?.id || '');
                      setTransferModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#0071E3]/10 px-3 py-1.5 text-xs font-semibold text-[#0071E3] hover:bg-[#0071E3]/18"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    Transfer
                  </button>
                )}
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setClearModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FF3B30]/10 px-3 py-1.5 text-xs font-semibold text-[#C41E15] transition-colors hover:bg-[#FF3B30]/18"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {!selectedTableId && (
            <AppleSegmented
              size="sm"
              fullWidth
              value={orderType}
              onChange={(v) => setOrderType(v as OrderType)}
              options={[
                { value: 'TAKEAWAY', label: 'Takeaway' },
                { value: 'DINE_IN', label: 'Dine-In' },
                { value: 'DELIVERY', label: 'Delivery' },
              ]}
            />
          )}
        </div>

        {/* Cart Lines */}
        <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
          {!cart.length ? (
            <div className="rounded-2xl border border-dashed border-black/12 bg-[#F5F5F7]/60 py-11 text-center text-xs text-[#86868B]">
              Select items from the menu to build a bill.
            </div>
          ) : (
            cart.map((row) => (
              <CartLineRow
                key={row.menuItemId}
                row={row}
                currency={currency}
                onAdjust={adjustQuantity}
                onRemove={removeLine}
                onDiscountChange={updateLineDiscount}
              />
            ))
          )}
        </div>

        {/* Discount, Customer & Payment */}
        <div className="mt-4 space-y-3.5 border-t border-black/[0.06] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#6E6E73]">Discount</span>
            <div className="flex items-center gap-2">
              <AppleSegmented
                size="sm"
                value={discountMode}
                onChange={(m) => {
                  setDiscountMode(m);
                  if (m === 'NONE') setDiscountInput('');
                }}
                options={[
                  { value: 'NONE', label: 'None' },
                  { value: 'PERCENT', label: '%' },
                  { value: 'FLAT', label: '₹ Flat' },
                ]}
              />
              {discountMode !== 'NONE' && (
                <input
                  type="text"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder={discountMode === 'PERCENT' ? '10' : '50'}
                  className="h-8 w-20 rounded-lg border border-black/[0.12] bg-white px-2.5 text-right font-mono-receipt text-xs font-semibold focus:border-[#0071E3] focus:outline-none"
                />
              )}
            </div>
          </div>
          {preview.discountError && (
            <div className="text-xs font-medium text-[#FF3B30]">{preview.discountError}</div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer name (optional)"
              className="h-9 rounded-xl border border-black/[0.09] bg-[#F5F5F7]/70 px-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={billNote}
              onChange={(e) => setBillNote(e.target.value)}
              placeholder="Bill note (optional)"
              className="h-9 rounded-xl border border-black/[0.09] bg-[#F5F5F7]/70 px-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Optional WhatsApp Phone + Consent (WA-03 / WA-09) */}
          <div className="rounded-xl border border-black/[0.06] bg-[#F5F5F7]/70 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#3A3A3C]">
                <MessageCircle className="h-3.5 w-3.5 text-[#17722F]" />
                <span>WhatsApp Phone (optional)</span>
              </div>
              <span className="text-[10.5px] font-medium text-[#86868B]">
                {waConnected && waMaskedNumber ? `Via ${waMaskedNumber}` : 'Not required to print'}
              </span>
            </div>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="e.g. 9876543210"
              className="mt-2 h-8.5 w-full rounded-lg border border-black/[0.09] bg-white px-2.5 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
            />
            {customerPhone.trim().length > 0 && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px] text-[#3A3A3C]">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-black/25 accent-[#0071E3]"
                />
                <span>
                  Customer agrees to receive receipt on WhatsApp
                  {waConnected && waAutoSend ? ' (auto-send on finalize)' : ''}
                </span>
              </label>
            )}
          </div>

          {restaurant && (restaurant.serviceChargeRateBps ?? 0) > 0 && (
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-black/[0.06] bg-[#F5F5F7]/70 px-3 py-2 text-xs">
              <span className="font-medium text-[#3A3A3C]">
                Apply Service Charge ({bpsToPercentString(restaurant.serviceChargeRateBps ?? 0)}%)
              </span>
              <input
                type="checkbox"
                checked={applyServiceCharge}
                onChange={(e) => setApplyServiceCharge(e.target.checked)}
                className="h-4 w-4 rounded border-black/25 accent-[#0071E3]"
              />
            </label>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#6E6E73]">
              <span>Payment Method</span>
              {restaurant && restaurant.taxMode !== 'NONE' && (
                <button
                  type="button"
                  onClick={() => setGstType((g) => (g === 'INTRA' ? 'INTER' : 'INTRA'))}
                  className="text-[11px] font-semibold text-[#0071E3] hover:underline"
                >
                  {gstType === 'INTRA' ? 'CGST+SGST' : 'IGST (Inter-state)'}
                </button>
              )}
            </div>
            <AppleSegmented
              value={paymentMethod}
              onChange={(m) => setPaymentMethod(m)}
              fullWidth
              options={[
                { value: 'CASH', label: 'Cash' },
                { value: 'UPI', label: 'UPI' },
                { value: 'CARD', label: 'Card' },
                { value: 'SPLIT', label: 'Split' },
              ]}
            />
          </div>

          {paymentMethod === 'SPLIT' && (
            <div className="space-y-2 rounded-xl border border-black/[0.07] bg-[#F5F5F7]/70 p-3 text-xs">
              <div className="flex items-center justify-between font-semibold text-[#3A3A3C]">
                <span>Split Payment Breakdown</span>
                <button
                  type="button"
                  onClick={() => {
                    const first = parseDecimalToPaiseClient(paymentSplits[0]?.amountInput || '0') || 0;
                    const rem = Math.max(0, preview.totalPaise - first);
                    setPaymentSplits((prev) =>
                      prev.map((s, idx) =>
                        idx === 1 ? { ...s, amountInput: paiseToInputString(rem) } : s
                      )
                    );
                  }}
                  className="text-[11px] font-semibold text-[#0071E3] hover:underline"
                >
                  Auto-balance
                </button>
              </div>
              {paymentSplits.map((split, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={split.method}
                    onChange={(e) =>
                      setPaymentSplits((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, method: e.target.value as SplitPaymentMethod } : s
                        )
                      )
                    }
                    className="h-8 rounded-lg border border-black/[0.1] bg-white px-2 text-xs font-medium"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                  </select>
                  <input
                    type="text"
                    value={split.amountInput}
                    onChange={(e) =>
                      setPaymentSplits((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, amountInput: e.target.value } : s))
                      )
                    }
                    placeholder="Amount"
                    className="h-8 flex-1 rounded-lg border border-black/[0.1] bg-white px-2.5 text-right font-mono-receipt text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          {(paymentMethod === 'CASH' ||
            (paymentMethod === 'SPLIT' && paymentSplits.some((s) => s.method === 'CASH'))) &&
            preview.totalPaise > 0 && (
              <div className="space-y-2 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/70 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#3A3A3C]">Cash Tendered</span>
                  <input
                    type="text"
                    value={cashTenderedInput}
                    onChange={(e) => setCashTenderedInput(e.target.value)}
                    placeholder={paiseToInputString(cashPortionPaise)}
                    className="h-8 w-28 rounded-lg border border-black/[0.12] bg-white px-2.5 text-right font-mono-receipt text-xs font-semibold"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCashTenderedInput(paiseToInputString(cashPortionPaise))}
                    className="rounded-lg border border-black/[0.08] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#1D1D1F] hover:border-[#0071E3]"
                  >
                    Exact
                  </button>
                  {[100, 200, 500, 2000].map((note) => (
                    <button
                      key={note}
                      type="button"
                      onClick={() => setCashTenderedInput(String(note))}
                      className="rounded-lg border border-black/[0.08] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#1D1D1F] hover:border-[#0071E3]"
                    >
                      ₹{note}
                    </button>
                  ))}
                </div>
                {cashTenderedPaise !== null && (
                  <div className="flex items-center justify-between border-t border-black/[0.06] pt-1.5 font-semibold">
                    <span className="text-[#6E6E73]">Change Due</span>
                    <span
                      className={`font-mono-receipt ${
                        cashTenderedPaise < cashPortionPaise ? 'text-[#C41E15]' : 'text-[#17722F]'
                      }`}
                    >
                      {cashTenderedPaise < cashPortionPaise
                        ? `Short ${formatMoney(cashPortionPaise - cashTenderedPaise, currency)}`
                        : formatMoney(changeDuePaise, currency)}
                    </span>
                  </div>
                )}
              </div>
            )}

          {/* Ledger Breakdown */}
          <div className="space-y-1.5 rounded-2xl border border-black/[0.05] bg-[#F5F5F7] p-4 text-xs tabular-nums">
            <div className="flex justify-between text-[#6E6E73]">
              <span>Subtotal</span>
              <span className="font-mono-receipt font-medium text-[#1D1D1F]">
                {formatMoney(preview.subtotalPaise, currency)}
              </span>
            </div>
            {preview.itemDiscountPaise > 0 && (
              <div className="flex justify-between text-[#1E8E3E]">
                <span>Item Discounts</span>
                <span className="font-mono-receipt font-medium">
                  -{formatMoney(preview.itemDiscountPaise, currency)}
                </span>
              </div>
            )}
            {preview.discountPaise > 0 && (
              <div className="flex justify-between text-[#1E8E3E]">
                <span>Bill Discount</span>
                <span className="font-mono-receipt font-medium">
                  -{formatMoney(preview.discountPaise, currency)}
                </span>
              </div>
            )}
            {preview.serviceChargePaise > 0 && (
              <div className="flex justify-between text-[#6E6E73]">
                <span>Service Charge</span>
                <span className="font-mono-receipt font-medium text-[#1D1D1F]">
                  {formatMoney(preview.serviceChargePaise, currency)}
                </span>
              </div>
            )}
            {preview.taxPaise > 0 && (
              <>
                <div className="flex justify-between text-[#86868B]">
                  <span>Taxable Value</span>
                  <span className="font-mono-receipt">
                    {formatMoney(preview.taxablePaise, currency)}
                  </span>
                </div>
                {preview.igstPaise > 0 ? (
                  <div className="flex justify-between text-[#6E6E73]">
                    <span>IGST</span>
                    <span className="font-mono-receipt">
                      {formatMoney(preview.igstPaise, currency)}
                    </span>
                  </div>
                ) : restaurant?.splitGst ? (
                  <>
                    <div className="flex justify-between text-[#6E6E73]">
                      <span>CGST</span>
                      <span className="font-mono-receipt">
                        {formatMoney(preview.cgstPaise, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#6E6E73]">
                      <span>SGST</span>
                      <span className="font-mono-receipt">
                        {formatMoney(preview.sgstPaise, currency)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-[#6E6E73]">
                    <span>{restaurant?.taxLabel || 'GST'}</span>
                    <span className="font-mono-receipt">
                      {formatMoney(preview.taxPaise, currency)}
                    </span>
                  </div>
                )}
              </>
            )}
            {preview.roundOffPaise !== 0 && (
              <div className="flex justify-between text-[#86868B]">
                <span>Round Off</span>
                <span className="font-mono-receipt">
                  {formatMoney(preview.roundOffPaise, currency)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-black/[0.08] pt-2.5 text-[15px] font-bold text-[#1D1D1F]">
              <span>Grand Total</span>
              <span className="font-mono-receipt text-[19px] tracking-[-0.02em] text-[#0071E3]">
                {formatMoney(preview.totalPaise, currency)}
              </span>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              disabled={submitting || !cart.length}
              onClick={() => handleSubmitBill('DRAFT', false)}
              className="apple-btn-secondary px-3 text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              Save Draft
            </button>
            <button
              type="button"
              disabled={submitting || !cart.length || Boolean(preview.discountError)}
              onClick={() => handleSubmitBill('FINALIZE', false)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[11px] bg-[#0071E3]/10 px-3 text-xs font-semibold text-[#0071E3] transition-colors hover:bg-[#0071E3]/18 disabled:opacity-45"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Generate Bill
            </button>
            <button
              type="button"
              disabled={submitting || !cart.length || Boolean(preview.discountError)}
              onClick={() => handleSubmitBill('FINALIZE', true)}
              className="apple-btn-primary px-3 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              Generate &amp; Print
            </button>
          </div>
        </div>
      </section>

      {/* Mobile Sticky Bottom Checkout Summary Bar */}
      {cart.length > 0 && !finalizedReceipt && (
        <div className="no-print fixed inset-x-3 bottom-3 z-30 flex items-center justify-between gap-3 rounded-2xl border border-black/[0.09] bg-white/92 px-4 py-3 shadow-[0_8px_30px_rgba(0,0,0,0.14)] backdrop-blur-xl lg:hidden">
          <div>
            <div className="text-[11px] font-semibold text-[#6E6E73]">
              {cart.reduce((s, r) => s + r.quantity, 0)} items in cart
            </div>
            <div className="font-mono-receipt text-base font-bold tabular-nums text-[#1D1D1F]">
              {formatMoney(preview.totalPaise, currency)}
            </div>
          </div>
          <button
            type="button"
            onClick={scrollToCart}
            className="apple-btn-primary min-h-10 rounded-full px-4 text-xs"
          >
            Review Bill ↓
          </button>
        </div>
      )}

      {/* Clear Bill Confirmation Modal */}
      <Modal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        title="Clear current cart?"
      >
        <p className="text-[13.5px] leading-relaxed text-[#6E6E73]">
          This removes all items from the current cart. Saved drafts and finalized bills are
          unaffected.
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setClearModalOpen(false)}
            className="apple-btn-secondary"
          >
            Keep Cart
          </button>
          <button
            type="button"
            onClick={() => {
              resetCartForNextBill();
              setClearModalOpen(false);
            }}
            className="inline-flex min-h-[42px] items-center justify-center rounded-[11px] bg-[#FF3B30] px-4 text-xs font-semibold text-white hover:bg-[#E0352B]"
          >
            Yes, Clear Cart
          </button>
        </div>
      </Modal>

      {/* Finalized Receipt Confirmation Modal */}
      <Modal
        open={Boolean(finalizedReceipt)}
        onClose={resetCartForNextBill}
        title={`Bill Finalized · ${finalizedReceipt?.bill.billNumber || ''}`}
      >
        {finalizedReceipt && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#34C759]/12 px-4 py-2.5 text-xs font-semibold text-[#17722F]">
              Bill {finalizedReceipt.bill.billNumber} saved immutably on Neon PostgreSQL.
            </div>
            <div className="overflow-x-auto rounded-2xl bg-[#E8E8ED] p-3.5 sm:p-5">
              <ReceiptTemplate
                restaurant={finalizedReceipt.restaurant}
                bill={finalizedReceipt.bill}
                items={finalizedReceipt.items}
              />
            </div>

            <WhatsappReceiptSender
              billId={finalizedReceipt.bill.id}
              receiptDoc={finalizedReceipt}
              initialPhone={customerPhone}
              initialConsent={whatsappConsent}
              connected={waConnected}
              senderMaskedNumber={waMaskedNumber}
            />

            {lastPrintResult && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  lastPrintResult.outcome === 'PRINTED'
                    ? 'border-[#34C759]/30 bg-[#34C759]/10 text-[#17722F]'
                    : lastPrintResult.outcome === 'QUEUED_FOR_BRIDGE' ||
                        lastPrintResult.outcome === 'DUPLICATE_SKIPPED'
                      ? 'border-[#0071E3]/25 bg-[#0071E3]/[0.06] text-[#0A4DA2]'
                      : 'border-[#FF3B30]/25 bg-[#FF3B30]/[0.07] text-[#C41E15]'
                }`}
              >
                <span className="font-semibold">Print Status:</span> {lastPrintResult.message}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-black/[0.06] pt-3">
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-semibold text-[#6E6E73]">Printer:</label>
                <select
                  value={selectedPrinterId}
                  onChange={(e) => setSelectedPrinterId(e.target.value)}
                  className="apple-input h-9 text-xs"
                >
                  <option value="BROWSER">Browser Print Dialog (window.print)</option>
                  {availablePrinters.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.connectionType} · {p.paperWidth})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(lastPrintResult?.outcome === 'FAILED' ||
                  lastPrintResult?.outcome === 'UNKNOWN') &&
                  lastPrintResult.printJobId && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (lastPrintResult.outcome === 'UNKNOWN') {
                          const ok = window.confirm(
                            'The previous print timed out with an unknown result. Confirm the receipt did not already print before retrying.'
                          );
                          if (!ok) return;
                        }
                        try {
                          await api.retryPrintJob(lastPrintResult.printJobId!);
                          const chosenPrinter =
                            selectedPrinterId && selectedPrinterId !== 'BROWSER'
                              ? availablePrinters.find((p) => p.id === selectedPrinterId) || null
                              : null;
                          const retryRes = await printReceipt(finalizedReceipt, 'REPRINT', {
                            printer: chosenPrinter,
                            forceBrowserFallback: selectedPrinterId === 'BROWSER',
                          });
                          setLastPrintResult(retryRes);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Retry failed', 'error');
                        }
                      }}
                      className="apple-btn-secondary border-[#FF3B30]/30 text-[#C41E15]"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Retry Print
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => downloadReceiptPdf(finalizedReceipt)}
                  className="apple-btn-secondary"
                >
                  <Download className="h-4 w-4" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const chosenPrinter =
                      selectedPrinterId && selectedPrinterId !== 'BROWSER'
                        ? availablePrinters.find((p) => p.id === selectedPrinterId) || null
                        : null;
                    const latestDoc = restaurant
                      ? { ...finalizedReceipt, restaurant: { ...finalizedReceipt.restaurant, ...restaurant } }
                      : finalizedReceipt;
                    const res = await printReceipt(latestDoc, 'REPRINT', {
                      printer: chosenPrinter,
                      forceBrowserFallback: selectedPrinterId === 'BROWSER',
                    });
                    setLastPrintResult(res);
                  }}
                  className="apple-btn-secondary"
                >
                  <Printer className="h-4 w-4" />
                  Print / Reprint
                </button>
                <button
                  type="button"
                  onClick={resetCartForNextBill}
                  className="apple-btn-primary"
                >
                  Start Next Bill
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Held / Draft Bills Quick Resume Modal */}
      <Modal
        open={heldModalOpen}
        onClose={() => setHeldModalOpen(false)}
        title={`Held / Draft Bills (${heldBills.length})`}
      >
        {heldBills.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#6E6E73]">
            No held bills right now. Use &ldquo;Save Draft&rdquo; to hold any bill for later.
          </p>
        ) : (
          <div className="space-y-2.5">
            {heldBills.map((hb) => (
              <div
                key={hb.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-black/[0.08] bg-[#F5F5F7]/70 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#1D1D1F]">
                    {hb.tableNameSnapshot
                      ? `Table ${hb.tableNameSnapshot}`
                      : hb.customerName || 'Walk-in Draft'}
                  </div>
                  <div className="text-[11px] text-[#6E6E73]">
                    {formatDateTimeInTz(hb.updatedAt, tz)} ·{' '}
                    <span className="font-mono-receipt font-semibold text-[#1D1D1F]">
                      {formatMoney(hb.totalPaise, hb.currency)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => loadDraftById(hb.id)}
                  className="apple-btn-primary min-h-9 shrink-0 px-3.5 text-xs"
                >
                  Resume
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Transfer Table Modal */}
      <Modal
        open={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        title="Transfer Bill to Another Table"
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
              Select Available Destination Table
            </label>
            <select
              value={transferToTableId}
              onChange={(e) => setTransferToTableId(e.target.value)}
              className="apple-input"
            >
              {tables
                .filter((t) => t.status === 'AVAILABLE' && t.isActive && t.id !== selectedTableId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.section} · {t.capacity} seats)
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setTransferModalOpen(false)}
              className="apple-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={transferring || !transferToTableId || !selectedTableId}
              onClick={async () => {
                if (!selectedTableId || !transferToTableId) return;
                setTransferring(true);
                try {
                  await api.transferTable(selectedTableId, transferToTableId);
                  setSelectedTableId(transferToTableId);
                  await loadWorkspaceExtras();
                  setTransferModalOpen(false);
                  showToast('Bill transferred to new table', 'success');
                } catch (err) {
                  showToast(
                    err instanceof Error ? err.message : 'Failed to transfer table',
                    'error'
                  );
                } finally {
                  setTransferring(false);
                }
              }}
              className="apple-btn-primary"
            >
              {transferring ? 'Transferring...' : 'Confirm Transfer'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
