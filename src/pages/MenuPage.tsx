import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  ArrowUp,
  ArrowDown,
  Pencil,
  Trash2,
  FolderPlus,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { bpsToPercentString, formatMoney, paiseToInputString } from '../lib/currency';
import type { Category, MenuItem, TaxMode } from '../lib/types';
import { Modal } from '../components/Modal';
import { AppleSegmented, AppleSwitch } from '../components/AppleControls';

const MenuItemRow = memo(function MenuItemRow({
  item,
  categoryName,
  currency,
  onToggleAvailability,
  onEdit,
  onDelete,
}: {
  item: MenuItem;
  categoryName: string;
  currency: string;
  onToggleAvailability: (item: MenuItem, nextState: boolean) => void;
  onEdit: (item: MenuItem) => void;
  onDelete: (item: MenuItem) => void;
}) {
  return (
    <div className="menu-tile-card flex flex-col justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#F5F5F7]/65 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-[14.5px] font-semibold tracking-[-0.01em] ${
              item.isAvailable ? 'text-[#1D1D1F]' : 'text-[#86868B] line-through'
            }`}
          >
            {item.name}
          </span>
          <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73]">
            {categoryName}
          </span>
          {!item.isAvailable && (
            <span className="rounded-full bg-[#FF3B30]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#C41E15]">
              Out of Stock
            </span>
          )}
        </div>
        {item.description && (
          <p className="mt-0.5 truncate text-xs text-[#6E6E73]">{item.description}</p>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 sm:justify-end">
        <span className="font-mono-receipt text-[14.5px] font-semibold tabular-nums text-[#1D1D1F]">
          {formatMoney(item.pricePaise, currency)}
        </span>

        <div className="flex items-center gap-2">
          <AppleSwitch
            checked={item.isAvailable}
            onChange={(next) => onToggleAvailability(item, next)}
            label={`Toggle availability for ${item.name}`}
          />
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(item)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6E6E73] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F]"
            aria-label={`Edit ${item.name}`}
          >
            <Pencil className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(item)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#FF3B30] transition-colors hover:bg-[#FF3B30]/10"
            aria-label={`Delete ${item.name}`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
});

export function MenuPage() {
  const { restaurant, adjustPlanUsage } = useAuth();
  const { showToast } = useToast();
  const currency = restaurant?.currency || 'INR';

  const initialMenuCache = api.peekMenu();
  const [categories, setCategories] = useState<Category[]>(
    () => initialMenuCache?.value.categories ?? []
  );
  const [items, setItems] = useState<MenuItem[]>(() => initialMenuCache?.value.items ?? []);
  const [loading, setLoading] = useState(!initialMenuCache);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<'ALL' | 'AVAILABLE' | 'UNAVAILABLE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [displayLimit, setDisplayLimit] = useState(60);

  // Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catActive, setCatActive] = useState(true);
  const [catTaxMode, setCatTaxMode] = useState<TaxMode | 'INHERIT'>('INHERIT');
  const [catTaxRate, setCatTaxRate] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemAvailable, setItemAvailable] = useState(true);
  const [itemTaxMode, setItemTaxMode] = useState<TaxMode | 'INHERIT'>('INHERIT');
  const [itemTaxRate, setItemTaxRate] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  const loadMenu = async (force = false) => {
    try {
      const res = await api.getMenu(force);
      setCategories(res.categories);
      setItems(res.items);
    } catch (err) {
      if (!items.length) {
        showToast(err instanceof Error ? err.message : 'Failed to load menu', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMenu(Boolean(initialMenuCache?.isStale));
  }, []);

  useEffect(() => {
    setDisplayLimit(60);
  }, [selectedCategoryId, availabilityFilter, deferredSearchQuery]);

  const categoryNameMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const categoryItemCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.categoryId, (counts.get(item.categoryId) || 0) + 1);
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategoryId !== 'ALL' && item.categoryId !== selectedCategoryId) return false;
      if (availabilityFilter === 'AVAILABLE' && !item.isAvailable) return false;
      if (availabilityFilter === 'UNAVAILABLE' && item.isAvailable) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, selectedCategoryId, availabilityFilter, deferredSearchQuery]);

  const renderedItems = useMemo(
    () =>
      deferredSearchQuery.trim()
        ? filteredItems
        : filteredItems.slice(0, displayLimit),
    [filteredItems, deferredSearchQuery, displayLimit]
  );

  const openNewCategoryModal = () => {
    setEditingCat(null);
    setCatName('');
    setCatActive(true);
    setCatTaxMode('INHERIT');
    setCatTaxRate('');
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: Category) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatActive(cat.isActive);
    setCatTaxMode(cat.taxMode ?? 'INHERIT');
    setCatTaxRate(
      cat.taxRateBps !== null && cat.taxRateBps !== undefined
        ? bpsToPercentString(cat.taxRateBps)
        : ''
    );
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCat(true);
    try {
      const catPayload = {
        name: catName,
        isActive: catActive,
        taxMode: catTaxMode === 'INHERIT' ? null : catTaxMode,
        taxRateBps: catTaxMode === 'INHERIT' || catTaxMode === 'NONE' ? null : catTaxRate.trim() || null,
      };
      if (editingCat) {
        await api.updateCategory(editingCat.id, catPayload);
        showToast('Category updated', 'success');
      } else {
        await api.createCategory(catPayload);
        showToast('Category added', 'success');
      }
      setCatModalOpen(false);
      await loadMenu();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save category', 'error');
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!window.confirm(`Delete category "${cat.name}"?`)) return;
    try {
      await api.deleteCategory(cat.id);
      if (selectedCategoryId === cat.id) setSelectedCategoryId('ALL');
      showToast('Category deleted', 'success');
      await loadMenu();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete category', 'error');
    }
  };

  const handleMoveCategory = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setCategories(reordered);
    try {
      await api.reorderCategories(reordered.map((c) => c.id));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reorder categories', 'error');
      await loadMenu();
    }
  };

  const openNewItemModal = () => {
    if (!categories.length) {
      showToast('Create at least one category before adding menu items', 'info');
      openNewCategoryModal();
      return;
    }
    setEditingItem(null);
    setItemCategoryId(selectedCategoryId !== 'ALL' ? selectedCategoryId : categories[0].id);
    setItemName('');
    setItemPrice('');
    setItemAvailable(true);
    setItemTaxMode('INHERIT');
    setItemTaxRate('');
    setItemDescription('');
    setItemImageUrl('');
    setItemModalOpen(true);
  };

  const openEditItemModal = useCallback((item: MenuItem) => {
    setEditingItem(item);
    setItemCategoryId(item.categoryId);
    setItemName(item.name);
    setItemPrice(paiseToInputString(item.pricePaise));
    setItemAvailable(item.isAvailable);
    setItemTaxMode(item.taxMode ?? 'INHERIT');
    setItemTaxRate(
      item.taxRateBps !== null && item.taxRateBps !== undefined
        ? bpsToPercentString(item.taxRateBps)
        : ''
    );
    setItemDescription(item.description || '');
    setItemImageUrl(item.imageUrl || '');
    setItemModalOpen(true);
  }, []);

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingItem(true);
    try {
      const payload = {
        categoryId: itemCategoryId,
        name: itemName,
        price: itemPrice,
        isAvailable: itemAvailable,
        taxMode: itemTaxMode === 'INHERIT' ? null : itemTaxMode,
        taxRateBps:
          itemTaxMode === 'INHERIT' || itemTaxMode === 'NONE' ? null : itemTaxRate.trim() || null,
        description: itemDescription,
        imageUrl: itemImageUrl,
      };
      if (editingItem) {
        const res = await api.updateMenuItem(editingItem.id, payload);
        setItems((prev) => prev.map((it) => (it.id === res.item.id ? res.item : it)));
        showToast('Menu item updated', 'success');
      } else {
        const res = await api.createMenuItem(payload);
        setItems((prev) =>
          [...prev, res.item].sort((a, b) => a.name.localeCompare(b.name))
        );
        adjustPlanUsage((prev) => ({
          ...prev,
          menuItemsUsed: prev.menuItemsUsed + 1,
        }));
        showToast('Menu item added', 'success');
      }
      setItemModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save menu item', 'error');
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleAvailability = useCallback(
    async (item: MenuItem, nextState: boolean) => {
      try {
        const res = await api.toggleMenuItemAvailability(item.id, nextState);
        setItems((prev) => prev.map((it) => (it.id === item.id ? res.item : it)));
        showToast(
          `${res.item.name} marked ${res.item.isAvailable ? 'Available' : 'Unavailable'}`,
          'success'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to update availability', 'error');
      }
    },
    [showToast]
  );

  const handleDeleteItem = useCallback(
    async (item: MenuItem) => {
      if (
        !window.confirm(
          `Delete "${item.name}"? Any existing finalized bills will keep their historical snapshot.`
        )
      ) {
        return;
      }
      try {
        await api.deleteMenuItem(item.id);
        setItems((prev) => prev.filter((it) => it.id !== item.id));
        adjustPlanUsage((prev) => ({
          ...prev,
          menuItemsUsed: Math.max(0, prev.menuItemsUsed - 1),
        }));
        showToast('Menu item deleted', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to delete item', 'error');
      }
    },
    [showToast]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
            Catalog &amp; Pricing
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
            Menu Management
          </h1>
          <p className="mt-1 text-[13.5px] text-[#6E6E73]">
            Organize categories, update prices, and toggle availability. Historical bills keep
            their original snapshots.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button type="button" onClick={openNewCategoryModal} className="apple-btn-secondary">
            <FolderPlus className="h-4 w-4 text-[#6E6E73]" />
            Add Category
          </button>
          <button type="button" onClick={openNewItemModal} className="apple-btn-primary">
            <Plus className="h-4 w-4" />
            Add Food Item
          </button>
        </div>
      </div>

      {/* Mobile Quick Category Filter Strip */}
      {categories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('ALL')}
            className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors ${
              selectedCategoryId === 'ALL'
                ? 'bg-[#1D1D1F] text-white'
                : 'border border-black/[0.08] bg-white text-[#3A3A3C]'
            }`}
          >
            All ({items.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                selectedCategoryId === cat.id
                  ? 'bg-[#1D1D1F] text-white'
                  : 'border border-black/[0.08] bg-white text-[#3A3A3C]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* Master-Detail Split Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Master Categories List */}
        <section className="apple-card h-fit min-w-0 p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
              Categories ({categories.length})
            </span>
            <button
              type="button"
              onClick={() => setSelectedCategoryId('ALL')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                selectedCategoryId === 'ALL'
                  ? 'bg-[#0071E3] text-white'
                  : 'bg-black/[0.05] text-[#3A3A3C] hover:bg-black/[0.09]'
              }`}
            >
              All ({items.length})
            </button>
          </div>

          {loading ? (
            <div className="py-8 text-center text-sm text-[#86868B]">Loading...</div>
          ) : !categories.length ? (
            <div className="rounded-2xl border border-dashed border-black/15 p-6 text-center text-xs text-[#6E6E73]">
              No categories yet. Add Breakfast, Main Course, Snacks, or Beverages.
            </div>
          ) : (
            <div className="space-y-1.5">
              {categories.map((cat, idx) => {
                const countInCat = categoryItemCounts.get(cat.id) || 0;
                const selected = selectedCategoryId === cat.id;
                return (
                  <div
                    key={cat.id}
                    className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-all ${
                      selected
                        ? 'border-[#0071E3]/40 bg-[#0071E3]/[0.08]'
                        : 'border-transparent bg-transparent hover:bg-black/[0.035]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`truncate text-[13.5px] font-semibold tracking-[-0.01em] ${
                            selected ? 'text-[#0071E3]' : 'text-[#1D1D1F]'
                          }`}
                        >
                          {cat.name}
                        </span>
                        {!cat.isActive && (
                          <span className="rounded-full bg-black/[0.07] px-2 py-0.5 text-[10px] font-semibold text-[#6E6E73]">
                            Hidden
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] text-[#86868B]">{countInCat} items</div>
                    </button>

                    <div className="flex items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveCategory(idx, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/[0.07] disabled:opacity-25"
                        title="Move up"
                        aria-label={`Move ${cat.name} up`}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === categories.length - 1}
                        onClick={() => handleMoveCategory(idx, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/[0.07] disabled:opacity-25"
                        title="Move down"
                        aria-label={`Move ${cat.name} down`}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditCategoryModal(cat)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/[0.07]"
                        title="Edit category"
                        aria-label={`Edit ${cat.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#FF3B30] hover:bg-[#FF3B30]/10"
                        title="Delete category"
                        aria-label={`Delete ${cat.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Detail Menu Items */}
        <section className="apple-card min-w-0 overflow-hidden lg:col-span-8">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-black/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#86868B]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search food items..."
                className="h-10 w-full rounded-full border border-black/[0.08] bg-[#F5F5F7] pr-4 pl-10 text-[13.5px] text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:ring-4 focus:ring-[#0071E3]/15 focus:outline-none"
              />
            </div>

            <AppleSegmented
              size="sm"
              value={availabilityFilter}
              onChange={setAvailabilityFilter}
              options={[
                { value: 'ALL', label: 'All' },
                { value: 'AVAILABLE', label: 'Available' },
                { value: 'UNAVAILABLE', label: 'Unavailable' },
              ]}
            />
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-[#86868B]">Loading menu items...</div>
          ) : !filteredItems.length ? (
            <div className="p-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5F5F7] text-[#86868B]">
                <UtensilsCrossed className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[#1D1D1F]">No matching food items</p>
              <p className="mt-1 text-xs text-[#6E6E73]">
                Add items or adjust your category and availability filters.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-black/[0.05]">
                {renderedItems.map((item) => (
                  <MenuItemRow
                    key={item.id}
                    item={item}
                    categoryName={categoryNameMap.get(item.categoryId) || 'Uncategorized'}
                    currency={currency}
                    onToggleAvailability={handleToggleAvailability}
                    onEdit={openEditItemModal}
                    onDelete={handleDeleteItem}
                  />
                ))}
              </div>
              {renderedItems.length < filteredItems.length && (
                <div className="border-t border-black/[0.05] px-5 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setDisplayLimit((prev) => prev + 100)}
                    className="apple-btn-secondary min-h-9 rounded-full px-5 text-xs"
                  >
                    Show more ({filteredItems.length - renderedItems.length} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Edit Category' : 'Add Category'}
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
              Category Name
            </label>
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Breakfast"
              className="apple-input"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-black/[0.07] bg-[#F5F5F7]/70 px-4 py-3">
            <div>
              <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                Visible on billing screen
              </div>
              <div className="text-xs text-[#6E6E73]">
                Hide seasonal categories without deleting items
              </div>
            </div>
            <AppleSwitch
              checked={catActive}
              onChange={setCatActive}
              label="Category active visibility"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Category GST Override
              </label>
              <select
                value={catTaxMode}
                onChange={(e) => setCatTaxMode(e.target.value as TaxMode | 'INHERIT')}
                className="apple-input"
              >
                <option value="INHERIT">Inherit Restaurant Default</option>
                <option value="EXCLUSIVE">Exclusive (+GST)</option>
                <option value="INCLUSIVE">Inclusive (Incl. GST)</option>
                <option value="NONE">No Tax (0%)</option>
              </select>
            </div>
            {catTaxMode !== 'INHERIT' && catTaxMode !== 'NONE' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  GST Rate (%)
                </label>
                <input
                  type="text"
                  value={catTaxRate}
                  onChange={(e) => setCatTaxRate(e.target.value)}
                  placeholder="e.g. 5, 12, 18"
                  className="apple-input font-mono-receipt"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="apple-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingCat} className="apple-btn-primary">
              {savingCat ? 'Saving...' : 'Save Category'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Food Item Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? 'Edit Food Item' : 'Add Food Item'}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
              Item Name <span className="text-[#FF3B30]">*</span>
            </label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Masala Dosa"
              className="apple-input"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Category <span className="text-[#FF3B30]">*</span>
              </label>
              <select
                required
                value={itemCategoryId}
                onChange={(e) => setItemCategoryId(e.target.value)}
                className="apple-input"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Selling Price ({currency}) <span className="text-[#FF3B30]">*</span>
              </label>
              <input
                type="text"
                required
                value={itemPrice}
                onChange={(e) => setItemPrice(e.target.value)}
                placeholder="e.g. 90 or 149.50"
                className="apple-input font-mono-receipt"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
              Description (Optional)
            </label>
            <input
              type="text"
              value={itemDescription}
              onChange={(e) => setItemDescription(e.target.value)}
              placeholder="Short note for counter staff"
              className="apple-input"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Item GST Override
              </label>
              <select
                value={itemTaxMode}
                onChange={(e) => setItemTaxMode(e.target.value as TaxMode | 'INHERIT')}
                className="apple-input"
              >
                <option value="INHERIT">Inherit Category / Restaurant</option>
                <option value="EXCLUSIVE">Exclusive (+GST)</option>
                <option value="INCLUSIVE">Inclusive (Incl. GST)</option>
                <option value="NONE">No Tax (0%)</option>
              </select>
            </div>
            {itemTaxMode !== 'INHERIT' && itemTaxMode !== 'NONE' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  GST Rate (%)
                </label>
                <input
                  type="text"
                  value={itemTaxRate}
                  onChange={(e) => setItemTaxRate(e.target.value)}
                  placeholder="e.g. 5, 12, 18"
                  className="apple-input font-mono-receipt"
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-black/[0.07] bg-[#F5F5F7]/70 px-4 py-3">
            <div>
              <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                Available for billing
              </div>
              <div className="text-xs text-[#6E6E73]">
                Unavailable items cannot be added to new bills
              </div>
            </div>
            <AppleSwitch
              checked={itemAvailable}
              onChange={setItemAvailable}
              label="Item available for billing"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="apple-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingItem} className="apple-btn-primary">
              {savingItem ? 'Saving...' : 'Save Item'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
