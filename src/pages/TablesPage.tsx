import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  ArrowRightLeft,
  Receipt,
  Users,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { formatDateTimeInTz, formatMoney } from '../lib/currency';
import type { RestaurantTable } from '../lib/types';
import { AppleSwitch } from '../components/AppleControls';
import { Modal } from '../components/Modal';

export function TablesPage() {
  const { restaurant, effectiveRole, updateRestaurantState } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isOwner = effectiveRole === 'OWNER';
  const enabled = Boolean(restaurant?.enableTableManagement);
  const currency = restaurant?.currency || 'INR';
  const tz = restaurant?.timezone || 'Asia/Kolkata';

  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');

  // Add / Edit Table modal
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [tableName, setTableName] = useState('');
  const [tableSection, setTableSection] = useState('Main Hall');
  const [tableCapacity, setTableCapacity] = useState('4');
  const [tableActive, setTableActive] = useState(true);
  const [savingTable, setSavingTable] = useState(false);

  // Transfer modal
  const [transferFromTable, setTransferFromTable] = useState<RestaurantTable | null>(null);
  const [transferToTableId, setTransferToTableId] = useState('');
  const [transferring, setTransferring] = useState(false);

  const loadTables = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listTables();
      setTables(res.tables);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load tables', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  const handleToggleEnabled = async (next: boolean) => {
    if (!isOwner) return;
    setToggling(true);
    try {
      const res = await api.updateTableSettings(next);
      updateRestaurantState(res.restaurant);
      showToast(
        next ? 'Table management enabled' : 'Table management disabled (Takeaway/Delivery mode)',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update table setting', 'error');
    } finally {
      setToggling(false);
    }
  };

  const openAddModal = () => {
    setEditingTable(null);
    setTableName('');
    setTableSection('Main Hall');
    setTableCapacity('4');
    setTableActive(true);
    setTableModalOpen(true);
  };

  const openEditModal = (t: RestaurantTable) => {
    setEditingTable(t);
    setTableName(t.name);
    setTableSection(t.section);
    setTableCapacity(String(t.capacity));
    setTableActive(t.isActive);
    setTableModalOpen(true);
  };

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableName.trim()) {
      showToast('Table name is required', 'error');
      return;
    }
    setSavingTable(true);
    try {
      const payload = {
        name: tableName.trim(),
        section: tableSection.trim() || 'Main Hall',
        capacity: Math.max(1, Math.min(50, Number(tableCapacity) || 4)),
        isActive: tableActive,
      };
      if (editingTable) {
        const res = await api.updateTable(editingTable.id, payload);
        setTables((prev) => prev.map((t) => (t.id === res.table.id ? { ...t, ...res.table } : t)));
        showToast(`Table "${res.table.name}" updated`, 'success');
      } else {
        const res = await api.createTable(payload);
        setTables((prev) => [...prev, res.table]);
        showToast(`Table "${res.table.name}" added`, 'success');
      }
      setTableModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save table', 'error');
    } finally {
      setSavingTable(false);
    }
  };

  const handleDeleteTable = async (t: RestaurantTable) => {
    if (t.status === 'OCCUPIED') {
      showToast('Cannot delete an occupied table. Finalize or clear its bill first.', 'error');
      return;
    }
    if (!window.confirm(`Delete table "${t.name}"?`)) return;
    try {
      await api.deleteTable(t.id);
      setTables((prev) => prev.filter((row) => row.id !== t.id));
      showToast(`Table "${t.name}" deleted`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete table', 'error');
    }
  };

  const openTransferModal = (fromTable: RestaurantTable) => {
    const firstAvail = tables.find(
      (t) => t.isActive && t.status === 'AVAILABLE' && t.id !== fromTable.id
    );
    if (!firstAvail) {
      showToast('No available destination tables to transfer to', 'info');
      return;
    }
    setTransferFromTable(fromTable);
    setTransferToTableId(firstAvail.id);
  };

  const handleConfirmTransfer = async () => {
    if (!transferFromTable || !transferToTableId) return;
    setTransferring(true);
    try {
      await api.transferTable(transferFromTable.id, transferToTableId);
      setTransferFromTable(null);
      await loadTables();
      showToast('Bill transferred to new table', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to transfer table', 'error');
    } finally {
      setTransferring(false);
    }
  };

  const sections = useMemo(() => {
    const set = new Set<string>();
    for (const t of tables) set.add(t.section || 'Main Hall');
    return Array.from(set);
  }, [tables]);

  const filteredTables = useMemo(() => {
    if (sectionFilter === 'ALL') return tables;
    return tables.filter((t) => (t.section || 'Main Hall') === sectionFilter);
  }, [tables, sectionFilter]);

  const activeTables = tables.filter((t) => t.isActive);
  const availableCount = activeTables.filter((t) => t.status === 'AVAILABLE').length;
  const occupiedTables = activeTables.filter((t) => t.status === 'OCCUPIED');
  const activeDineInTotalPaise = occupiedTables.reduce(
    (sum, t) => sum + (t.currentBill?.totalPaise ?? 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
            Dine-in Floor &amp; Seating
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
            Tables
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadTables}
            disabled={loading}
            className="apple-btn-secondary"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {isOwner && enabled && (
            <button type="button" onClick={openAddModal} className="apple-btn-primary">
              <Plus className="h-4 w-4" />
              Add Table
            </button>
          )}
        </div>
      </div>

      {/* Enable / Disable Table Management Control Card */}
      <div className="apple-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-[15px] font-semibold text-[#1D1D1F]">
              Dine-in Table Management
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide ${
                enabled
                  ? 'bg-[#34C759]/15 text-[#17722F]'
                  : 'bg-black/[0.06] text-[#6E6E73]'
              }`}
            >
              {enabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#6E6E73]">
            {enabled
              ? 'Assign dine-in bills to tables, track occupied tables, transfer bills, and auto-release after payment.'
              : 'Currently in Takeaway / Delivery mode. Enable table management anytime for dine-in service.'}
          </p>
        </div>

        {isOwner && (
          <div className="flex items-center gap-3 self-start sm:self-center">
            <span className="text-xs font-medium text-[#6E6E73]">
              {toggling ? 'Saving...' : enabled ? 'On' : 'Off'}
            </span>
            <AppleSwitch
              checked={enabled}
              onChange={(val) => {
                if (!toggling) handleToggleEnabled(val);
              }}
              label="Enable dine-in table management"
            />
          </div>
        )}
      </div>

      {!enabled ? (
        <div className="apple-card border border-dashed border-black/15 p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5F5F7] text-[#6E6E73]">
            <Users className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#1D1D1F]">
            Table Management is Off
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#6E6E73]">
            Your billing counter operates cleanly in Takeaway &amp; Delivery mode without table
            prompts. Turn on Table Management above if you offer dine-in seating.
          </p>
          {isOwner && (
            <button
              type="button"
              disabled={toggling}
              onClick={() => handleToggleEnabled(true)}
              className="apple-btn-primary mt-5"
            >
              Enable Table Management
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <div className="apple-card p-4 sm:p-5">
              <div className="text-xs font-semibold text-[#86868B]">Active Tables</div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#1D1D1F]">
                {activeTables.length}
              </div>
              <div className="mt-1 text-[11.5px] text-[#6E6E73]">
                {sections.length} {sections.length === 1 ? 'section' : 'sections'}
              </div>
            </div>

            <div className="apple-card p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#86868B]">
                <span>Available</span>
                <CheckCircle2 className="h-4 w-4 text-[#17722F]" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#17722F]">
                {availableCount}
              </div>
              <div className="mt-1 text-[11.5px] text-[#6E6E73]">Ready for seating</div>
            </div>

            <div className="apple-card p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#86868B]">
                <span>Occupied</span>
                <Clock className="h-4 w-4 text-[#B25E00]" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#B25E00]">
                {occupiedTables.length}
              </div>
              <div className="mt-1 text-[11.5px] text-[#6E6E73]">With active bills</div>
            </div>

            <div className="apple-card p-4 sm:p-5">
              <div className="text-xs font-semibold text-[#86868B]">Running Dine-in Total</div>
              <div className="mt-2 font-mono-receipt text-xl font-bold tabular-nums text-[#0071E3] sm:text-2xl">
                {formatMoney(activeDineInTotalPaise, currency)}
              </div>
              <div className="mt-1 text-[11.5px] text-[#6E6E73]">Unsettled table bills</div>
            </div>
          </div>

          {/* Section Filter Pills */}
          {sections.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSectionFilter('ALL')}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                  sectionFilter === 'ALL'
                    ? 'bg-[#1D1D1F] text-white'
                    : 'bg-white text-[#3A3A3C] border border-black/[0.08] hover:bg-[#F5F5F7]'
                }`}
              >
                All Sections ({tables.length})
              </button>
              {sections.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSectionFilter(sec)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                    sectionFilter === sec
                      ? 'bg-[#1D1D1F] text-white'
                      : 'bg-white text-[#3A3A3C] border border-black/[0.08] hover:bg-[#F5F5F7]'
                  }`}
                >
                  {sec} ({tables.filter((t) => (t.section || 'Main Hall') === sec).length})
                </button>
              ))}
            </div>
          )}

          {/* Table Floor Grid */}
          {loading ? (
            <div className="apple-card p-10 text-center text-sm text-[#86868B]">
              Loading tables...
            </div>
          ) : filteredTables.length === 0 ? (
            <div className="apple-card border border-dashed border-black/15 p-10 text-center">
              <p className="text-sm font-semibold text-[#1D1D1F]">No tables added yet</p>
              <p className="mt-1 text-xs text-[#6E6E73]">
                {isOwner
                  ? 'Add your first table (e.g. T1, T2, AC-1) to start assigning dine-in bills.'
                  : 'Ask your restaurant owner to add tables.'}
              </p>
              {isOwner && (
                <button type="button" onClick={openAddModal} className="apple-btn-primary mt-4">
                  <Plus className="h-4 w-4" />
                  Add First Table
                </button>
              )}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredTables.map((t) => {
                const isOccupied = t.status === 'OCCUPIED' && Boolean(t.currentBillId);
                return (
                  <div
                    key={t.id}
                    onClick={() => {
                      if (t.isActive) navigate(`/tables/${t.id}/order`);
                    }}
                    className={`apple-card flex flex-col justify-between p-4 transition-all ${
                      !t.isActive
                        ? 'opacity-55'
                        : isOccupied
                          ? 'cursor-pointer border-[#FF9500]/40 bg-[#FF9500]/[0.03] hover:border-[#FF9500]/70'
                          : 'cursor-pointer border-black/[0.08] hover:border-[#0071E3]/50'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-lg font-bold tracking-tight text-[#1D1D1F]">
                            {t.name}
                          </h3>
                          <p className="text-xs text-[#6E6E73]">
                            {t.section} · {t.capacity} {t.capacity === 1 ? 'seat' : 'seats'}
                          </p>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold uppercase ${
                            !t.isActive
                              ? 'bg-black/[0.07] text-[#6E6E73]'
                              : isOccupied
                                ? 'bg-[#FF9500]/15 text-[#B25E00]'
                                : 'bg-[#34C759]/15 text-[#17722F]'
                          }`}
                        >
                          {!t.isActive ? 'Inactive' : isOccupied ? 'Occupied' : 'Available'}
                        </span>
                      </div>

                      {isOccupied && t.currentBill && (
                        <div className="mt-3 rounded-xl border border-[#FF9500]/25 bg-white p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[#6E6E73]">
                              {t.currentBill.itemCount !== undefined
                                ? `${t.currentBill.itemCount} items`
                                : 'Current Bill'}
                            </span>
                            <span className="font-mono-receipt text-sm font-bold text-[#1D1D1F]">
                              {formatMoney(t.currentBill.totalPaise, currency)}
                            </span>
                          </div>
                          {t.currentBill.customerName && (
                            <div className="mt-1 truncate text-[11px] text-[#3A3A3C]">
                              Guest: {t.currentBill.customerName}
                            </div>
                          )}
                          <div className="mt-0.5 text-[10.5px] text-[#86868B]">
                            Updated {formatDateTimeInTz(t.currentBill.updatedAt, tz)}
                          </div>
                        </div>
                      )}
                    </div>

                    <div
                      className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {t.isActive && !isOccupied && (
                          <>
                            <button
                              type="button"
                              onClick={() => navigate(`/tables/${t.id}/order`)}
                              className="apple-btn-primary min-h-9 px-3 text-xs"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Take Order
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/billing?table=${t.id}`)}
                              className="apple-btn-secondary min-h-9 px-2.5 text-xs"
                            >
                              <Receipt className="h-3.5 w-3.5" />
                              Bill
                            </button>
                          </>
                        )}
                        {isOccupied && t.currentBillId && (
                          <>
                            <button
                              type="button"
                              onClick={() => navigate(`/tables/${t.id}/order`)}
                              className="apple-btn-secondary min-h-9 px-2.5 text-xs"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add Items
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/billing?draft=${t.currentBillId}`)}
                              className="apple-btn-primary min-h-9 px-3 text-xs"
                            >
                              <Receipt className="h-3.5 w-3.5" />
                              Bill Now
                            </button>
                            <button
                              type="button"
                              onClick={() => openTransferModal(t)}
                              className="apple-btn-secondary min-h-9 px-2.5 text-xs"
                              title="Transfer bill to another table"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                              Transfer
                            </button>
                          </>
                        )}
                      </div>

                      {isOwner && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(t)}
                            aria-label={`Edit ${t.name}`}
                            className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F]"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isOccupied}
                            onClick={() => handleDeleteTable(t)}
                            aria-label={`Delete ${t.name}`}
                            className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-[#FF3B30]/10 hover:text-[#C41E15] disabled:opacity-35"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Add / Edit Table Modal */}
      <Modal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
        title={editingTable ? `Edit Table · ${editingTable.name}` : 'Add Restaurant Table'}
      >
        <form onSubmit={handleSaveTable} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
              Table Name <span className="text-[#FF3B30]">*</span>
            </label>
            <input
              type="text"
              required
              value={tableName}
              onChange={(e) => setTableName(e.target.value)}
              placeholder="e.g. T1, Table 4, AC-2"
              className="apple-input"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Section / Area
              </label>
              <input
                type="text"
                value={tableSection}
                onChange={(e) => setTableSection(e.target.value)}
                placeholder="Main Hall"
                className="apple-input"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Seating Capacity
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={tableCapacity}
                onChange={(e) => setTableCapacity(e.target.value)}
                className="apple-input"
              />
            </div>
          </div>

          {editingTable && (
            <div className="flex items-center justify-between rounded-xl border border-black/[0.07] bg-[#F5F5F7]/70 px-4 py-3">
              <div>
                <div className="text-[13.5px] font-medium text-[#1D1D1F]">Table Active</div>
                <div className="text-xs text-[#6E6E73]">
                  Inactive tables are hidden from billing selection
                </div>
              </div>
              <AppleSwitch
                checked={tableActive}
                onChange={setTableActive}
                label="Table active status"
              />
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setTableModalOpen(false)}
              className="apple-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingTable} className="apple-btn-primary">
              {savingTable ? 'Saving...' : editingTable ? 'Update Table' : 'Add Table'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Table Modal */}
      <Modal
        open={Boolean(transferFromTable)}
        onClose={() => setTransferFromTable(null)}
        title={`Transfer Bill from ${transferFromTable?.name || ''}`}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
              Move active bill to available table
            </label>
            <select
              value={transferToTableId}
              onChange={(e) => setTransferToTableId(e.target.value)}
              className="apple-input"
            >
              {tables
                .filter(
                  (t) =>
                    t.isActive &&
                    t.status === 'AVAILABLE' &&
                    t.id !== transferFromTable?.id
                )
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
              onClick={() => setTransferFromTable(null)}
              className="apple-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={transferring || !transferToTableId}
              onClick={handleConfirmTransfer}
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
