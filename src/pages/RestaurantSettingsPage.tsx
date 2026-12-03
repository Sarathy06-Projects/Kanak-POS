import { useEffect, useState } from 'react';
import { Save, Upload, RefreshCw, Copy, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { bpsToPercentString } from '../lib/currency';
import type { Restaurant, TaxMode, TenantMember } from '../lib/types';
import { AppleSegmented, AppleSwitch } from '../components/AppleControls';

export function RestaurantSettingsPage() {
  const { updateRestaurantState } = useAuth();
  const { showToast } = useToast();

  const initialCached = api.peekProfile();
  const [loading, setLoading] = useState(!initialCached);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [members, setMembers] = useState<TenantMember[]>(initialCached?.value.members ?? []);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(
    initialCached?.value.restaurant ?? null
  );

  // Form fields
  const [name, setName] = useState(initialCached?.value.restaurant.name ?? '');
  const [address, setAddress] = useState(initialCached?.value.restaurant.address || '');
  const [phone, setPhone] = useState(initialCached?.value.restaurant.phone || '');
  const [gstin, setGstin] = useState(initialCached?.value.restaurant.gstin || '');
  const [currency, setCurrency] = useState(initialCached?.value.restaurant.currency ?? 'INR');
  const [timezone, setTimezone] = useState(
    initialCached?.value.restaurant.timezone ?? 'Asia/Kolkata'
  );
  const [taxMode, setTaxMode] = useState<TaxMode>(
    initialCached?.value.restaurant.taxMode ?? 'EXCLUSIVE'
  );
  const [taxLabel, setTaxLabel] = useState(initialCached?.value.restaurant.taxLabel ?? 'GST');
  const [taxRatePercent, setTaxRatePercent] = useState(
    initialCached ? bpsToPercentString(initialCached.value.restaurant.taxRateBps) : '5'
  );
  const [splitGst, setSplitGst] = useState(initialCached?.value.restaurant.splitGst ?? true);
  const [maxDiscountPercent, setMaxDiscountPercent] = useState(
    initialCached ? bpsToPercentString(initialCached.value.restaurant.maxDiscountPercentBps) : '25'
  );
  const [roundToNearestRupee, setRoundToNearestRupee] = useState(
    initialCached?.value.restaurant.roundToNearestRupee ?? false
  );
  const [receiptFooter, setReceiptFooter] = useState(
    initialCached?.value.restaurant.receiptFooter ?? ''
  );
  const [billPrefix, setBillPrefix] = useState(
    initialCached?.value.restaurant.billPrefix ?? 'INV'
  );

  const syncForm = (r: Restaurant) => {
    setRestaurant(r);
    setName(r.name);
    setAddress(r.address || '');
    setPhone(r.phone || '');
    setGstin(r.gstin || '');
    setCurrency(r.currency);
    setTimezone(r.timezone);
    setTaxMode(r.taxMode);
    setTaxLabel(r.taxLabel);
    setTaxRatePercent(bpsToPercentString(r.taxRateBps));
    setSplitGst(r.splitGst);
    setMaxDiscountPercent(bpsToPercentString(r.maxDiscountPercentBps));
    setRoundToNearestRupee(r.roundToNearestRupee);
    setReceiptFooter(r.receiptFooter);
    setBillPrefix(r.billPrefix);
  };

  const load = async (force = false) => {
    try {
      const res = await api.getProfile(force);
      syncForm(res.restaurant);
      setMembers(res.members);
    } catch (err) {
      if (!restaurant) {
        showToast(err instanceof Error ? err.message : 'Failed to load profile', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(Boolean(initialCached?.isStale));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateProfile({
        name,
        address,
        phone,
        gstin,
        currency,
        timezone,
        taxMode,
        taxLabel,
        taxRatePercent: taxMode === 'NONE' ? '0' : taxRatePercent,
        splitGst,
        maxDiscountPercent,
        roundToNearestRupee,
        receiptFooter,
        billPrefix,
      });
      syncForm(res.restaurant);
      updateRestaurantState(res.restaurant);
      showToast('Restaurant profile & tax configuration saved', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const res = await api.uploadLogo(file);
      syncForm(res.restaurant);
      updateRestaurantState(res.restaurant);
      showToast('Logo uploaded to Neon Object Storage', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Logo upload failed', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleToggleJoinCode = async (enabled: boolean, regenerate = false) => {
    try {
      const res = await api.updateCashierCode({ enabled, regenerate });
      syncForm(res.restaurant);
      updateRestaurantState(res.restaurant);
      showToast(enabled ? 'Cashier join code active' : 'Cashier join code disabled', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update join code', 'error');
    }
  };

  const handleRevokeMember = async (memberId: string) => {
    if (!window.confirm('Revoke cashier access for this user?')) return;
    try {
      await api.revokeMember(memberId);
      await load(true);
      showToast('Cashier access revoked', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not revoke access', 'error');
    }
  };

  if (loading) {
    return <div className="p-12 text-center text-sm text-[#86868B]">Loading settings...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
          Identity, GST &amp; Staff Access
        </p>
        <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
          Restaurant Profile
        </h1>
        <p className="mt-1 text-[13.5px] text-[#6E6E73]">
          Receipt headers reflect your latest profile details, while finalized bills preserve
          historical item and tax snapshots.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleSave} className="min-w-0 space-y-5 lg:col-span-8">
          <div className="apple-card p-6 space-y-5">
            {/* Logo Upload */}
            <div className="flex items-center gap-4 border-b border-black/[0.06] pb-5">
              {restaurant?.logoUrl ? (
                <img
                  src={restaurant.logoUrl}
                  alt={restaurant.name}
                  className="h-16 w-16 rounded-2xl border border-black/[0.08] object-contain p-1"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F5F5F7] text-lg font-bold text-[#6E6E73]">
                  {name.slice(0, 2).toUpperCase() || 'RS'}
                </div>
              )}
              <div>
                <div className="text-[14px] font-semibold text-[#1D1D1F]">
                  Restaurant Logo (Optional)
                </div>
                <div className="text-xs text-[#6E6E73]">
                  PNG, JPEG, or WebP up to 1 MB · Stored in Neon Object Storage
                </div>
                <label className="apple-btn-secondary mt-2.5 min-h-[34px] cursor-pointer rounded-full px-3.5 text-xs">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Restaurant Name <span className="text-[#FF3B30]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="apple-input"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="apple-input"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">GSTIN</label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="29ABCDE1234F1Z5"
                  className="apple-input font-mono-receipt uppercase"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">Address</label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-[11px] border border-black/[0.12] bg-white px-3.5 py-2.5 text-sm text-[#1D1D1F] focus:border-[#0071E3] focus:ring-4 focus:ring-[#0071E3]/18 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">Currency</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="apple-input"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">Timezone</label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="apple-input"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
            </div>
          </div>

          {/* Apple System-Settings Grouped Tax & Billing Rules */}
          <div className="apple-inset-group divide-y divide-black/[0.06]">
            <div className="space-y-3 p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                Tax &amp; Billing Rules (Server-Enforced)
              </div>
              <AppleSegmented
                value={taxMode}
                onChange={setTaxMode}
                fullWidth
                options={[
                  { value: 'EXCLUSIVE', label: 'Exclusive' },
                  { value: 'INCLUSIVE', label: 'Inclusive' },
                  { value: 'NONE', label: 'No Tax' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Tax Label
                </label>
                <input
                  type="text"
                  value={taxLabel}
                  onChange={(e) => setTaxLabel(e.target.value)}
                  className="apple-input"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Tax Rate (%)
                </label>
                <input
                  type="text"
                  disabled={taxMode === 'NONE'}
                  value={taxMode === 'NONE' ? '0' : taxRatePercent}
                  onChange={(e) => setTaxRatePercent(e.target.value)}
                  className="apple-input font-mono-receipt disabled:opacity-45"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Max Discount (%)
                </label>
                <input
                  type="text"
                  value={maxDiscountPercent}
                  onChange={(e) => setMaxDiscountPercent(e.target.value)}
                  className="apple-input font-mono-receipt"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Bill Prefix
                </label>
                <input
                  type="text"
                  value={billPrefix}
                  onChange={(e) => setBillPrefix(e.target.value.toUpperCase())}
                  className="apple-input font-mono-receipt uppercase"
                />
              </div>
            </div>

            {taxMode !== 'NONE' && (
              <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                <div>
                  <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                    Split into CGST + SGST
                  </div>
                  <div className="text-xs text-[#6E6E73]">Equal split on receipts</div>
                </div>
                <AppleSwitch checked={splitGst} onChange={setSplitGst} label="Split GST" />
              </div>
            )}

            <div className="flex items-center justify-between gap-4 px-5 py-3.5">
              <div>
                <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                  Round grand total to nearest ₹1
                </div>
                <div className="text-xs text-[#6E6E73]">Records explicit round-off adjustment</div>
              </div>
              <AppleSwitch
                checked={roundToNearestRupee}
                onChange={setRoundToNearestRupee}
                label="Round grand total to nearest rupee"
              />
            </div>
          </div>

          <div className="apple-card p-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Receipt Footer Message
              </label>
              <input
                type="text"
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="apple-input"
              />
            </div>

            <button type="submit" disabled={saving} className="apple-btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Restaurant Settings'}
            </button>
          </div>
        </form>

        {/* Cashier Counter Access Card */}
        <div className="min-w-0 space-y-4 lg:col-span-4">
          <div className="apple-card p-5">
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
              Cashier Counter Access
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6E6E73]">
              Let cashiers join to create bills and print receipts without menu or cancellation
              access.
            </p>

            <div className="mt-4 rounded-2xl border border-black/[0.06] bg-[#F5F5F7] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1D1D1F]">Join Code Enabled</span>
                <AppleSwitch
                  checked={Boolean(restaurant?.cashierJoinEnabled)}
                  onChange={(next) => handleToggleJoinCode(next)}
                  label="Enable cashier join code"
                />
              </div>

              <div className="mt-3 flex items-center gap-2">
                <code className="flex-1 rounded-xl border border-black/[0.08] bg-white px-3 py-2 font-mono-receipt text-sm font-bold text-[#1D1D1F]">
                  {restaurant?.cashierJoinCode || '—'}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    if (restaurant?.cashierJoinCode) {
                      navigator.clipboard?.writeText(restaurant.cashierJoinCode);
                      showToast('Join code copied', 'info');
                    }
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#3A3A3C] hover:bg-black/[0.04]"
                  title="Copy join code"
                >
                  <Copy className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleToggleJoinCode(Boolean(restaurant?.cashierJoinEnabled), true)
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#3A3A3C] hover:bg-black/[0.04]"
                  title="Rotate join code"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                Active Members ({members.filter((m) => m.status === 'ACTIVE').length})
              </div>
              <div className="apple-inset-group divide-y divide-black/[0.05]">
                {members
                  .filter((m) => m.status === 'ACTIVE')
                  .map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#1D1D1F]">{m.displayName}</div>
                        <div className="text-[11px] text-[#86868B]">{m.role}</div>
                      </div>
                      {m.role === 'CASHIER' && (
                        <button
                          type="button"
                          onClick={() => handleRevokeMember(m.id)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#FF3B30] hover:bg-[#FF3B30]/10"
                          title="Revoke cashier access"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
