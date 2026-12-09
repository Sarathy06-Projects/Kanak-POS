import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Save,
  Upload,
  RefreshCw,
  Copy,
  Trash2,
  Building2,
  ShieldCheck,
  ReceiptText,
  SlidersHorizontal,
  Users,
  Printer,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { bpsToPercentString } from '../lib/currency';
import type { GstType, Restaurant, TaxMode, TenantMember } from '../lib/types';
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
  const [fssaiNumber, setFssaiNumber] = useState(
    initialCached?.value.restaurant.fssaiNumber || ''
  );
  const [showPhoneOnReceipt, setShowPhoneOnReceipt] = useState(
    initialCached?.value.restaurant.showPhoneOnReceipt ?? true
  );
  const [showGstinOnReceipt, setShowGstinOnReceipt] = useState(
    initialCached?.value.restaurant.showGstinOnReceipt ?? true
  );
  const [showFssaiOnReceipt, setShowFssaiOnReceipt] = useState(
    initialCached?.value.restaurant.showFssaiOnReceipt ?? true
  );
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
  const [gstType, setGstType] = useState<GstType>(
    initialCached?.value.restaurant.gstType ?? 'INTRA'
  );
  const [serviceChargeEnabled, setServiceChargeEnabled] = useState(
    initialCached?.value.restaurant.serviceChargeEnabled ?? false
  );
  const [serviceChargeRatePercent, setServiceChargeRatePercent] = useState(
    initialCached?.value.restaurant.serviceChargeRateBps
      ? bpsToPercentString(initialCached.value.restaurant.serviceChargeRateBps)
      : '5'
  );
  const [enableTableManagement, setEnableTableManagement] = useState(
    initialCached?.value.restaurant.enableTableManagement ?? false
  );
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
    setFssaiNumber(r.fssaiNumber || '');
    setShowPhoneOnReceipt(r.showPhoneOnReceipt ?? true);
    setShowGstinOnReceipt(r.showGstinOnReceipt ?? true);
    setShowFssaiOnReceipt(r.showFssaiOnReceipt ?? true);
    setCurrency(r.currency);
    setTimezone(r.timezone);
    setTaxMode(r.taxMode);
    setTaxLabel(r.taxLabel);
    setTaxRatePercent(bpsToPercentString(r.taxRateBps));
    setSplitGst(r.splitGst);
    setGstType(r.gstType ?? 'INTRA');
    setServiceChargeEnabled(r.serviceChargeEnabled ?? false);
    setServiceChargeRatePercent(
      r.serviceChargeRateBps ? bpsToPercentString(r.serviceChargeRateBps) : '5'
    );
    setEnableTableManagement(r.enableTableManagement ?? false);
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
        fssaiNumber,
        showPhoneOnReceipt,
        showGstinOnReceipt,
        showFssaiOnReceipt,
        currency,
        timezone,
        taxMode,
        taxLabel,
        taxRatePercent: taxMode === 'NONE' ? '0' : taxRatePercent,
        splitGst,
        gstType,
        serviceChargeEnabled,
        serviceChargeRatePercent: serviceChargeEnabled ? serviceChargeRatePercent : '0',
        enableTableManagement,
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

  const activeMembers = members.filter((m) => m.status === 'ACTIVE');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
            Identity, Licences &amp; Staff Access
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
            Restaurant Profile
          </h1>
          <p className="mt-1 text-[13.5px] text-[#6E6E73]">
            Configure your brand details, receipt visibility toggles, tax rules, and cashier access.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-medium text-[#3A3A3C]">
          <span>{currency}</span>
          <span className="text-black/20">·</span>
          <span>{timezone}</span>
          <span className="text-black/20">·</span>
          <span className="font-semibold text-[#0071E3]">
            {taxMode === 'NONE' ? 'No Tax' : `${taxLabel} ${taxRatePercent}%`}
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleSave} className="min-w-0 space-y-5 lg:col-span-8">
          {/* Section 1: Business Identity */}
          <section className="rounded-2xl border border-black/[0.08] bg-white p-6">
            <div className="mb-5 flex items-center gap-2.5 border-b border-black/[0.06] pb-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0071E3]/10 text-[#0071E3]">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-[#1D1D1F]">Business Identity</h2>
                <p className="text-xs text-[#6E6E73]">Name, logo, address, and regional defaults</p>
              </div>
            </div>

            {/* Logo Upload */}
            <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-black/[0.06] bg-[#F9FAFB] p-4">
              {restaurant?.logoUrl ? (
                <img
                  src={restaurant.logoUrl}
                  alt={restaurant.name}
                  className="h-14 w-14 rounded-xl border border-black/[0.08] bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-base font-bold text-[#6E6E73]">
                  {name.slice(0, 2).toUpperCase() || 'RS'}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-[#1D1D1F]">
                  Restaurant Logo (Optional)
                </div>
                <div className="text-xs text-[#6E6E73]">
                  PNG, JPEG, or WebP up to 1 MB · Printed on thermal &amp; digital receipts
                </div>
              </div>
              <label className="apple-btn-secondary min-h-[34px] cursor-pointer rounded-full px-3.5 text-xs">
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

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">Address</label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="12 MG Road, Indiranagar, Bengaluru 560038"
                  className="w-full rounded-[11px] border border-black/[0.12] bg-white px-3.5 py-2.5 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:ring-4 focus:ring-[#0071E3]/18 focus:outline-none"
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
          </section>

          {/* Section 2: Contact & Statutory Licences + Receipt Visibility */}
          <section className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
            <div className="flex items-center gap-2.5 border-b border-black/[0.06] px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#34C759]/12 text-[#17722F]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-[#1D1D1F]">
                  Contact &amp; Statutory Licences
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  Toggle which details appear on printed and digital customer receipts
                </p>
              </div>
            </div>

            <div className="divide-y divide-black/[0.06]">
              {/* Phone */}
              <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="profile-phone"
                    className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
                  >
                    Phone Number
                  </label>
                  <input
                    id="profile-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="apple-input"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 sm:w-48 sm:justify-end sm:pt-5">
                  <span className="text-xs font-medium text-[#6E6E73]">Show on receipt</span>
                  <AppleSwitch
                    checked={showPhoneOnReceipt}
                    onChange={setShowPhoneOnReceipt}
                    label="Show phone number on receipt"
                  />
                </div>
              </div>

              {/* GSTIN */}
              <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="profile-gstin"
                    className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
                  >
                    GSTIN (15 characters)
                  </label>
                  <input
                    id="profile-gstin"
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder="29ABCDE1234F1Z5"
                    className="apple-input font-mono-receipt uppercase"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 sm:w-48 sm:justify-end sm:pt-5">
                  <span className="text-xs font-medium text-[#6E6E73]">Show on receipt</span>
                  <AppleSwitch
                    checked={showGstinOnReceipt}
                    onChange={setShowGstinOnReceipt}
                    label="Show GSTIN on receipt"
                  />
                </div>
              </div>

              {/* FSSAI */}
              <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="profile-fssai"
                    className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
                  >
                    FSSAI Licence Number (14 digits)
                  </label>
                  <input
                    id="profile-fssai"
                    type="text"
                    inputMode="numeric"
                    maxLength={14}
                    value={fssaiNumber}
                    onChange={(e) => setFssaiNumber(e.target.value.replace(/\D/g, '').slice(0, 14))}
                    placeholder="11223344556677"
                    className="apple-input font-mono-receipt"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 sm:w-48 sm:justify-end sm:pt-5">
                  <span className="text-xs font-medium text-[#6E6E73]">Show on receipt</span>
                  <AppleSwitch
                    checked={showFssaiOnReceipt}
                    onChange={setShowFssaiOnReceipt}
                    label="Show FSSAI licence number on receipt"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Tax & Billing Rules */}
          <section className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
            <div className="flex items-center gap-2.5 border-b border-black/[0.06] px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF9500]/12 text-[#B25E00]">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-[#1D1D1F]">
                  Tax &amp; Billing Rules
                </h2>
                <p className="text-xs text-[#6E6E73]">Server-enforced on every finalized bill</p>
              </div>
            </div>

            <div className="divide-y divide-black/[0.06]">
              <div className="space-y-3 p-6">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                  Tax Calculation Mode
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

              <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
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
                <>
                  <div className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="text-[13.5px] font-medium text-[#1D1D1F]">GST Supply Type</div>
                      <div className="text-xs text-[#6E6E73]">
                        Intra-state (CGST + SGST) or Inter-state (IGST)
                      </div>
                    </div>
                    <AppleSegmented
                      value={gstType}
                      onChange={(v) => setGstType(v as GstType)}
                      options={[
                        { value: 'INTRA', label: 'CGST + SGST' },
                        { value: 'INTER', label: 'IGST' },
                      ]}
                    />
                  </div>

                  {gstType === 'INTRA' && (
                    <div className="flex items-center justify-between gap-4 px-6 py-4">
                      <div>
                        <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                          Split into CGST + SGST
                        </div>
                        <div className="text-xs text-[#6E6E73]">Equal split on receipts</div>
                      </div>
                      <AppleSwitch checked={splitGst} onChange={setSplitGst} label="Split GST" />
                    </div>
                  )}
                </>
              )}

              <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                    Optional Service Charge
                  </div>
                  <div className="text-xs text-[#6E6E73]">
                    Apply default service charge % on dine-in / counter bills
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {serviceChargeEnabled && (
                    <input
                      type="text"
                      value={serviceChargeRatePercent}
                      onChange={(e) => setServiceChargeRatePercent(e.target.value)}
                      placeholder="5"
                      aria-label="Service charge percentage"
                      className="apple-input h-9 w-20 text-right font-mono-receipt text-xs"
                    />
                  )}
                  <AppleSwitch
                    checked={serviceChargeEnabled}
                    onChange={setServiceChargeEnabled}
                    label="Service Charge"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 px-6 py-4">
                <div>
                  <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                    Dine-in Table Management
                  </div>
                  <div className="text-xs text-[#6E6E73]">
                    {enableTableManagement ? 'Currently enabled' : 'Currently disabled'} · Manage
                    tables &amp; toggle in the Tables menu
                  </div>
                </div>
                <Link to="/tables" className="apple-btn-secondary min-h-9 shrink-0 px-3.5 text-xs">
                  Open Tables →
                </Link>
              </div>

              <div className="flex items-center justify-between gap-4 px-6 py-4">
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
          </section>

          {/* Section 4: Receipt Footer & Save */}
          <section className="rounded-2xl border border-black/[0.08] bg-white p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Receipt Footer Message
                </label>
                <input
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  placeholder="Thank you for dining with us!"
                  className="apple-input"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="apple-btn-primary shrink-0 px-5"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </section>
        </form>

        {/* Right Column: Live Receipt Header Preview + Cashier Counter Access */}
        <div className="min-w-0 space-y-5 lg:col-span-4">
          {/* Live Receipt Header Preview */}
          <section className="rounded-2xl border border-black/[0.08] bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <ReceiptText className="h-4 w-4 text-[#0071E3]" />
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
                Receipt Header Preview
              </h2>
            </div>
            <div className="font-mono-receipt rounded-xl border border-dashed border-black/15 bg-[#FAFAFA] p-4 text-center text-[11px] text-[#1D1D1F]">
              <div className="text-sm font-bold uppercase tracking-wide">
                {name.trim() || 'YOUR RESTAURANT'}
              </div>
              {address.trim() && (
                <div className="mt-1 whitespace-pre-wrap text-[10.5px] leading-tight text-[#6E6E73]">
                  {address}
                </div>
              )}
              {phone.trim() && showPhoneOnReceipt && (
                <div className="mt-1">Tel: {phone}</div>
              )}
              {gstin.trim() && showGstinOnReceipt && (
                <div className="mt-0.5 font-semibold">GSTIN: {gstin}</div>
              )}
              {fssaiNumber.trim() && showFssaiOnReceipt && (
                <div className="mt-0.5 font-medium">FSSAI: {fssaiNumber}</div>
              )}
              <div className="my-2.5 border-t border-dashed border-black/20" />
              <div className="text-[10.5px] text-[#86868B]">
                {receiptFooter.trim() || 'Thank you for dining with us!'}
              </div>
            </div>
          </section>

          {/* Cashier Counter Access */}
          <section className="rounded-2xl border border-black/[0.08] bg-white p-5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#0071E3]" />
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
                Cashier Counter Access
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#6E6E73]">
              Let cashiers join to create bills and print receipts without menu or cancellation
              access.
            </p>

            <div className="mt-4 rounded-xl border border-black/[0.06] bg-[#F5F5F7] p-4">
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
                Active Members ({activeMembers.length})
              </div>
              <div className="divide-y divide-black/[0.05] rounded-xl border border-black/[0.07] bg-white">
                {activeMembers.map((m) => (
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
          </section>

          <section className="rounded-2xl border border-black/[0.08] bg-white p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0071E3]/10 text-[#0071E3]">
                <Printer className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-[#1D1D1F]">
                  Hardware &amp; Printers
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  Configure receipt printers, print routing, and kitchen order tickets
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link to="/printer" className="apple-btn-primary text-xs">
                Manage Printers
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
