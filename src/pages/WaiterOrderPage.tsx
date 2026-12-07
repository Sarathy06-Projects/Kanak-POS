import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  Receipt,
  RefreshCw,
  Armchair,
  Pencil,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { formatMoney } from '../lib/currency';
import type { Bill, BillItem, Category, MenuItem, RestaurantTable } from '../lib/types';

interface QueuedItem {
  menuItemId: string;
  name: string;
  unitPricePaise: number;
  quantity: number;
}

export function WaiterOrderPage() {
  const { restaurant } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { tableId: routeTableId } = useParams<{ tableId?: string }>();
  const [searchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const currency = restaurant?.currency || 'INR';
  const tablesEnabled = Boolean(restaurant?.enableTableManagement);

  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedTableId, setSelectedTableId] = useState<string | null>(
    () => routeTableId || searchParams.get('table') || null
  );
  const [activeCategoryId, setActiveCategoryId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  // Existing draft bill on the selected table
  const [tableBill, setTableBill] = useState<Bill | null>(null);
  const [existingItems, setExistingItems] = useState<BillItem[]>([]);
  const [loadingTableOrder, setLoadingTableOrder] = useState(false);

  // Editable existing items mode (when waiter wants to adjust/remove already-added items)
  const [editingExisting, setEditingExisting] = useState(false);
  const [editedExistingRows, setEditedExistingRows] = useState<QueuedItem[]>([]);

  // Newly selected items to append to the selected table
  const [newQueue, setNewQueue] = useState<QueuedItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [billNote, setBillNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [menuRes, tablesRes] = await Promise.all([api.getMenu(), api.listTables()]);
      setCategories(menuRes.categories.filter((c) => c.isActive));
      setItems(menuRes.items);
      const activeList = tablesRes.tables.filter((t) => t.isActive);
      setTables(activeList);

      const paramTable = routeTableId || searchParams.get('table');
      setSelectedTableId((prev) => {
        if (paramTable && activeList.some((t) => t.id === paramTable)) return paramTable;
        if (prev && activeList.some((t) => t.id === prev)) return prev;
        return activeList[0]?.id ?? null;
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load waiter workspace', 'error');
    } finally {
      setLoading(false);
    }
  }, [routeTableId, searchParams, showToast]);

  useEffect(() => {
    loadAll();
  }, []);

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) ?? null,
    [tables, selectedTableId]
  );

  // Load current draft order whenever selected table changes
  const loadSelectedTableOrder = useCallback(
    async (table: RestaurantTable | null) => {
      setEditingExisting(false);
      setEditedExistingRows([]);
      if (!table || !table.currentBillId) {
        setTableBill(null);
        setExistingItems([]);
        setCustomerName('');
        setBillNote('');
        return;
      }
      setLoadingTableOrder(true);
      try {
        const res = await api.getBill(table.currentBillId);
        if (res.bill.status === 'DRAFT') {
          setTableBill(res.bill);
          setExistingItems(res.items);
          setCustomerName(res.bill.customerName || '');
          setBillNote(res.bill.billNote || '');
        } else {
          setTableBill(null);
          setExistingItems([]);
        }
      } catch {
        setTableBill(null);
        setExistingItems([]);
      } finally {
        setLoadingTableOrder(false);
      }
    },
    []
  );

  useEffect(() => {
    loadSelectedTableOrder(selectedTable);
  }, [selectedTable?.id, selectedTable?.currentBillId, loadSelectedTableOrder]);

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

  const selectTable = (tableId: string) => {
    setSelectedTableId(tableId);
    setNewQueue([]);
    navigate(`/tables/${tableId}/order`, { replace: true });
  };

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const visibleItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return items.filter((it) => {
      if (activeCategoryId !== 'ALL' && it.categoryId !== activeCategoryId) return false;
      if (q && !it.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, activeCategoryId, deferredSearch]);

  const newQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of newQueue) map.set(row.menuItemId, row.quantity);
    return map;
  }, [newQueue]);

  const existingQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of existingItems) {
      if (row.menuItemId) {
        map.set(row.menuItemId, (map.get(row.menuItemId) || 0) + row.quantity);
      }
    }
    return map;
  }, [existingItems]);

  const addItemToQueue = (item: MenuItem) => {
    if (!item.isAvailable) return;
    if (!selectedTable) {
      showToast('Select a table first', 'info');
      return;
    }
    setNewQueue((prev) => {
      const idx = prev.findIndex((r) => r.menuItemId === item.id);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, quantity: r.quantity + 1 } : r));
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
  };

  const adjustNewQty = (menuItemId: string, delta: number) => {
    setNewQueue((prev) =>
      prev
        .map((r) => (r.menuItemId === menuItemId ? { ...r, quantity: r.quantity + delta } : r))
        .filter((r) => r.quantity > 0)
    );
  };

  const startEditingExisting = () => {
    setEditedExistingRows(
      existingItems
        .filter((it) => it.menuItemId)
        .map((it) => ({
          menuItemId: it.menuItemId!,
          name: it.itemNameSnapshot,
          unitPricePaise: it.unitPricePaiseSnapshot,
          quantity: it.quantity,
        }))
    );
    setEditingExisting(true);
  };

  const adjustExistingEditQty = (menuItemId: string, delta: number) => {
    setEditedExistingRows((prev) =>
      prev
        .map((r) => (r.menuItemId === menuItemId ? { ...r, quantity: r.quantity + delta } : r))
        .filter((r) => r.quantity > 0)
    );
  };

  const saveOrderToTable = async (andProceedToBill = false) => {
    if (!selectedTable) {
      showToast('Select a table first', 'error');
      return;
    }

    // If no new items and not editing existing items:
    if (newQueue.length === 0 && !editingExisting) {
      if (andProceedToBill && tableBill) {
        navigate(`/billing?draft=${tableBill.id}`);
        return;
      }
      showToast('Select menu items to add to the table order', 'info');
      return;
    }

    setSaving(true);
    try {
      let payloadItems: Array<{ menuItemId: string; quantity: number }>;
      let mode: 'APPEND' | 'REPLACE';

      if (editingExisting) {
        // Merge edited existing rows + any newQueue items and send REPLACE
        const merged = new Map<string, number>();
        for (const r of editedExistingRows) {
          merged.set(r.menuItemId, (merged.get(r.menuItemId) || 0) + r.quantity);
        }
        for (const r of newQueue) {
          merged.set(r.menuItemId, (merged.get(r.menuItemId) || 0) + r.quantity);
        }
        payloadItems = Array.from(merged.entries()).map(([menuItemId, quantity]) => ({
          menuItemId,
          quantity,
        }));
        if (payloadItems.length === 0) {
          showToast('Order must have at least 1 item (or delete draft in History)', 'error');
          setSaving(false);
          return;
        }
        mode = 'REPLACE';
      } else {
        payloadItems = newQueue.map((r) => ({ menuItemId: r.menuItemId, quantity: r.quantity }));
        mode = 'APPEND';
      }

      const res = await api.saveTableOrder(selectedTable.id, {
        mode,
        items: payloadItems,
        customerName: customerName.trim(),
        billNote: billNote.trim(),
      });

      setNewQueue([]);
      setEditingExisting(false);
      setTableBill(res.bill);
      setExistingItems(res.items);

      // Update table summary in local list
      const totalQty = res.items.reduce((s, it) => s + it.quantity, 0);
      setTables((prev) =>
        prev.map((t) =>
          t.id === selectedTable.id
            ? {
                ...t,
                status: 'OCCUPIED',
                currentBillId: res.bill.id,
                currentBill: {
                  id: res.bill.id,
                  tableId: selectedTable.id,
                  totalPaise: res.bill.totalPaise,
                  itemCount: totalQty,
                  customerName: res.bill.customerName,
                  billNote: res.bill.billNote,
                  createdAt: res.bill.createdAt,
                  updatedAt: res.bill.updatedAt,
                },
              }
            : t
        )
      );

      if (andProceedToBill) {
        navigate(`/billing?draft=${res.bill.id}`);
        return;
      }

      showToast(
        `Order saved for Table ${selectedTable.name} (${formatMoney(res.bill.totalPaise, currency)})`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save table order', 'error');
    } finally {
      setSaving(false);
    }
  };

  const newQueueSubtotal = newQueue.reduce(
    (sum, r) => sum + r.unitPricePaise * r.quantity,
    0
  );
  const newQueueCount = newQueue.reduce((sum, r) => sum + r.quantity, 0);

  if (!tablesEnabled) {
    return (
      <div className="apple-card mx-auto max-w-xl p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0071E3]/10 text-[#0071E3]">
          <Armchair className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#1D1D1F]">
          Enable Table Management for Waiter Orders
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[#6E6E73]">
          Waiter order taking assigns menu items directly to restaurant tables so they can be
          billed straight away at the counter. Turn on Table Management in the Tables menu first.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <Link to="/tables" className="apple-btn-primary">
            Go to Tables
          </Link>
          <Link to="/billing" className="apple-btn-secondary">
            Open Billing Counter
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Bar: Table Picker Strip */}
      <div className="apple-card p-3.5 sm:p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#1D1D1F]">
              Waiter Order Taking
            </h1>
            <p className="text-xs text-[#6E6E73]">
              Pick any table, add menu items, and bill straight away when ready
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="apple-btn-secondary min-h-9 px-3 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link to="/tables" className="apple-btn-secondary min-h-9 px-3 text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Tables
            </Link>
          </div>
        </div>

        {tables.length === 0 ? (
          <div className="rounded-xl border border-dashed border-black/15 p-4 text-center text-xs text-[#6E6E73]">
            No active tables configured.{' '}
            <Link to="/tables" className="font-semibold text-[#0071E3] hover:underline">
              Add tables in Tables →
            </Link>
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {tables.map((t) => {
              const isSelected = selectedTable?.id === t.id;
              const isOccupied = t.status === 'OCCUPIED' && Boolean(t.currentBillId);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTable(t.id)}
                  className={`min-w-[112px] shrink-0 rounded-xl border px-3 py-2 text-left text-xs transition-all ${
                    isSelected
                      ? 'border-[#0071E3] bg-[#0071E3] text-white shadow-xs'
                      : isOccupied
                        ? 'border-[#FF9500]/40 bg-[#FF9500]/12 text-[#8F4A00]'
                        : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] hover:border-[#0071E3]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-bold">
                    <span className="truncate">{t.name}</span>
                    <span
                      className={`text-[10px] font-medium ${
                        isSelected ? 'text-white/80' : 'text-[#6E6E73]'
                      }`}
                    >
                      {t.section}
                    </span>
                  </div>
                  <div
                    className={`mt-0.5 text-[10.5px] ${
                      isSelected
                        ? 'text-white/90'
                        : isOccupied
                          ? 'font-semibold text-[#B25E00]'
                          : 'text-[#17722F]'
                    }`}
                  >
                    {isOccupied && t.currentBill
                      ? `${t.currentBill.itemCount ?? 0} items · ${formatMoney(t.currentBill.totalPaise, currency)}`
                      : 'Available'}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Split View: Menu on Left, Table Order on Right */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Menu Selection */}
        <section className="apple-card flex min-w-0 flex-col p-4 sm:p-5 lg:col-span-7">
          <div className="relative mb-3.5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#86868B]" />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && visibleItems.length > 0) {
                  e.preventDefault();
                  const first = visibleItems.find((i) => i.isAvailable);
                  if (first) addItemToQueue(first);
                }
              }}
              placeholder="Search dishes to add to table..."
              className="h-11 w-full rounded-full border border-black/[0.08] bg-[#F5F5F7] pr-10 pl-10 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCategoryId('ALL')}
              className={`min-h-9 shrink-0 rounded-full px-4 text-xs font-semibold transition-all ${
                activeCategoryId === 'ALL'
                  ? 'bg-[#1D1D1F] text-white'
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
                    ? 'bg-[#1D1D1F] text-white'
                    : 'bg-[#F5F5F7] text-[#3A3A3C] hover:bg-black/[0.08]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-[#86868B]">Loading menu...</div>
          ) : !visibleItems.length ? (
            <div className="rounded-2xl border border-dashed border-black/15 p-10 text-center text-xs text-[#6E6E73]">
              No matching menu items found.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {visibleItems.map((item) => {
                const newQty = newQtyMap.get(item.id) || 0;
                const onTableQty = existingQtyMap.get(item.id) || 0;
                return (
                  <div
                    key={item.id}
                    onClick={() => addItemToQueue(item)}
                    className={`flex min-h-[108px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                      !item.isAvailable
                        ? 'cursor-not-allowed border-black/[0.05] bg-[#F5F5F7] opacity-50'
                        : newQty > 0
                          ? 'cursor-pointer border-[#0071E3] bg-[#0071E3]/[0.04]'
                          : 'cursor-pointer border-black/[0.08] bg-white hover:border-[#0071E3]/45'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[11px] font-medium text-[#86868B]">
                          {categoryNameMap.get(item.categoryId) || ''}
                        </span>
                        {onTableQty > 0 && (
                          <span className="shrink-0 rounded-full bg-[#FF9500]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#B25E00]">
                            On table: {onTableQty}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[14px] font-semibold leading-snug text-[#1D1D1F]">
                        {item.name}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-mono-receipt text-[13px] font-semibold text-[#0071E3]">
                        {formatMoney(item.pricePaise, currency)}
                      </span>

                      {!item.isAvailable ? (
                        <span className="rounded-full bg-[#FF3B30]/12 px-2 py-0.5 text-[10px] font-semibold text-[#C41E15]">
                          Out
                        </span>
                      ) : newQty > 0 ? (
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => adjustNewQty(item.id, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-full border border-black/[0.1] bg-white text-[#1D1D1F]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-5 text-center font-mono-receipt text-xs font-bold">
                            {newQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustNewQty(item.id, 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0071E3] text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F5F5F7] text-[#1D1D1F]">
                          <Plus className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Table Order Panel */}
        <section className="apple-card flex h-fit min-w-0 flex-col p-4 sm:p-5 lg:sticky lg:top-20 lg:col-span-5">
          <div className="mb-3.5 flex items-center justify-between border-b border-black/[0.06] pb-3.5">
            <div>
              <h2 className="text-[17px] font-semibold text-[#1D1D1F]">
                {selectedTable ? `Table ${selectedTable.name}` : 'Select a Table'}
              </h2>
              <p className="text-xs text-[#6E6E73]">
                {selectedTable
                  ? tableBill
                    ? `Occupied · Running total ${formatMoney(tableBill.totalPaise, currency)}`
                    : 'Available · New table order'
                  : 'Pick a table above'}
              </p>
            </div>
            {tableBill && (
              <button
                type="button"
                onClick={() => saveOrderToTable(true)}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#34C759]/15 px-3 py-1.5 text-xs font-semibold text-[#17722F] hover:bg-[#34C759]/25"
              >
                <Receipt className="h-3.5 w-3.5" />
                Bill Now →
              </button>
            )}
          </div>

          {/* Already Added Items on Table */}
          {loadingTableOrder ? (
            <div className="py-6 text-center text-xs text-[#86868B]">
              Loading existing table order...
            </div>
          ) : existingItems.length > 0 ? (
            <div className="mb-4 rounded-2xl border border-[#FF9500]/30 bg-[#FF9500]/[0.05] p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#8F4A00]">
                  Already Added on Table ({existingItems.reduce((s, i) => s + i.quantity, 0)} items)
                </span>
                {!editingExisting ? (
                  <button
                    type="button"
                    onClick={startEditingExisting}
                    className="inline-flex items-center gap-1 font-semibold text-[#0071E3] hover:underline"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit Qty
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingExisting(false)}
                    className="font-semibold text-[#6E6E73] hover:underline"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              {!editingExisting ? (
                <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                  {existingItems.map((it) => (
                    <div key={it.id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-[#1D1D1F]">
                        <strong className="font-mono-receipt">{it.quantity}×</strong>{' '}
                        {it.itemNameSnapshot}
                      </span>
                      <span className="shrink-0 font-mono-receipt font-semibold text-[#3A3A3C]">
                        {formatMoney(it.lineTotalPaise, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto text-xs">
                  {editedExistingRows.map((row) => (
                    <div
                      key={row.menuItemId}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium text-[#1D1D1F]">
                        {row.name}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => adjustExistingEditQty(row.menuItemId, -1)}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-[#F5F5F7]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center font-mono-receipt font-bold">
                          {row.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustExistingEditQty(row.menuItemId, 1)}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-[#F5F5F7]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* New Items Queue */}
          <div className="mb-3">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#6E6E73]">
              <span>New Items to Add ({newQueueCount})</span>
              {newQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setNewQueue([])}
                  className="text-[#C41E15] hover:underline"
                >
                  Clear New
                </button>
              )}
            </div>

            {newQueue.length === 0 ? (
              <div className="rounded-xl border border-dashed border-black/12 bg-[#F5F5F7]/60 py-7 text-center text-xs text-[#86868B]">
                Tap dishes on the left to add them to this table&apos;s order.
              </div>
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {newQueue.map((row) => (
                  <div
                    key={row.menuItemId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/75 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-[#1D1D1F]">
                        {row.name}
                      </div>
                      <div className="font-mono-receipt text-[11px] text-[#6E6E73]">
                        {formatMoney(row.unitPricePaise, currency)} × {row.quantity}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => adjustNewQty(row.menuItemId, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white border border-black/[0.08]"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-mono-receipt text-xs font-bold">
                        {row.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustNewQty(row.menuItemId, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white border border-black/[0.08]"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setNewQueue((prev) =>
                            prev.filter((r) => r.menuItemId !== row.menuItemId)
                          )
                        }
                        className="ml-1 rounded-lg p-1 text-[#86868B] hover:text-[#C41E15]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Guest Name & Note */}
          <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Guest name (optional)"
              className="h-9 rounded-xl border border-black/[0.09] bg-[#F5F5F7]/70 px-3 text-xs text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={billNote}
              onChange={(e) => setBillNote(e.target.value)}
              placeholder="Order note (optional)"
              className="h-9 rounded-xl border border-black/[0.09] bg-[#F5F5F7]/70 px-3 text-xs text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
            />
          </div>

          {newQueue.length > 0 && (
            <div className="mb-3 flex items-center justify-between rounded-xl bg-[#F5F5F7] px-3.5 py-2 text-xs">
              <span className="font-medium text-[#6E6E73]">New Items Subtotal</span>
              <span className="font-mono-receipt font-bold text-[#1D1D1F]">
                +{formatMoney(newQueueSubtotal, currency)}
              </span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={saving || !selectedTable || (newQueue.length === 0 && !editingExisting)}
              onClick={() => saveOrderToTable(false)}
              className="apple-btn-primary text-xs"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving
                ? 'Saving...'
                : editingExisting
                  ? 'Update Table Order'
                  : tableBill
                    ? `Add to Table ${selectedTable?.name || ''}`
                    : `Save Order to ${selectedTable?.name || 'Table'}`}
            </button>

            <button
              type="button"
              disabled={
                saving ||
                !selectedTable ||
                (!tableBill && newQueue.length === 0)
              }
              onClick={() => saveOrderToTable(true)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[11px] bg-[#1D1D1F] px-3 text-xs font-semibold text-white transition-colors hover:bg-black disabled:opacity-40"
            >
              <Receipt className="h-4 w-4" />
              Bill Straight Away →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
