import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Store,
  KeyRound,
  LogOut,
  Sparkles,
  Building2,
  ShieldCheck,
  SlidersHorizontal,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, setStoredTenantId } from '../lib/api';
import { getSafeNextPath } from '../lib/safe-redirect';
import type { TaxMode } from '../lib/types';
import { AppleSegmented, AppleSwitch } from '../components/AppleControls';
import { KanakLogo } from '../components/KanakLogo';

export function OnboardingPage() {
  const { user, refreshMe, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get('next'));
  const [tab, setTab] = useState<'owner' | 'cashier'>('owner');
  const [submitting, setSubmitting] = useState(false);

  // Owner setup form
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [showPhoneOnReceipt, setShowPhoneOnReceipt] = useState(true);
  const [showGstinOnReceipt, setShowGstinOnReceipt] = useState(true);
  const [showFssaiOnReceipt, setShowFssaiOnReceipt] = useState(true);
  const [taxMode, setTaxMode] = useState<TaxMode>('EXCLUSIVE');
  const [taxRatePercent, setTaxRatePercent] = useState('5');
  const [splitGst, setSplitGst] = useState(true);
  const [receiptFooter, setReceiptFooter] = useState('Thank you for dining with us!');
  const [seedStarterMenu, setSeedStarterMenu] = useState(true);

  // Cashier join form
  const [joinCode, setJoinCode] = useState('');
  const [displayName, setDisplayName] = useState(user?.name || '');

  const handleCreateRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.createRestaurant({
        name,
        address,
        phone,
        gstin,
        fssaiNumber,
        showPhoneOnReceipt,
        showGstinOnReceipt,
        showFssaiOnReceipt,
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        taxMode,
        taxLabel: 'GST',
        taxRatePercent: taxMode === 'NONE' ? '0' : taxRatePercent,
        splitGst,
        maxDiscountPercent: '25',
        receiptFooter,
        billPrefix: 'INV',
        seedStarterMenu,
      });
      setStoredTenantId(res.restaurant.id);
      await refreshMe();
      showToast(`"${res.restaurant.name}" is ready for billing!`, 'success');
      if (nextPath) {
        navigate(nextPath, { replace: true });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create restaurant', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinCashier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.joinRestaurant({
        joinCode: joinCode.trim().toUpperCase(),
        displayName: displayName.trim() || user?.name,
      });
      setStoredTenantId(res.restaurant.id);
      await refreshMe();
      showToast(`Joined "${res.restaurant.name}" as Cashier`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to join restaurant', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl">
        {/* Top Bar */}
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <KanakLogo className="mb-3 h-[22px] w-auto" />
            <h1 className="text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
              Set up your workspace
            </h1>
            <p className="mt-1 text-[13.5px] text-[#6E6E73]">
              Signed in as <span className="font-semibold text-[#1D1D1F]">{user?.email}</span>
            </p>
          </div>
          <button type="button" onClick={signOut} className="apple-btn-secondary">
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </header>

        {/* Role Selector */}
        <div className="mb-6 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setTab('owner')}
            className={`flex cursor-pointer items-center gap-3.5 rounded-2xl border p-4 text-left transition-colors ${
              tab === 'owner'
                ? 'border-[#0071E3] bg-white'
                : 'border-black/[0.08] bg-white/75 hover:bg-white'
            }`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                tab === 'owner'
                  ? 'bg-[#0071E3] text-white'
                  : 'bg-[#0071E3]/10 text-[#0071E3]'
              }`}
            >
              <Store className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[14px] font-semibold tracking-[-0.01em] text-[#1D1D1F]">
                I am a Restaurant Owner
              </div>
              <div className="text-xs text-[#6E6E73]">Create restaurant profile &amp; menu</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab('cashier')}
            className={`flex cursor-pointer items-center gap-3.5 rounded-2xl border p-4 text-left transition-colors ${
              tab === 'cashier'
                ? 'border-[#0071E3] bg-white'
                : 'border-black/[0.08] bg-white/75 hover:bg-white'
            }`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                tab === 'cashier'
                  ? 'bg-[#0071E3] text-white'
                  : 'bg-[#FF9500]/15 text-[#B25E00]'
              }`}
            >
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[14px] font-semibold tracking-[-0.01em] text-[#1D1D1F]">
                I am a Cashier
              </div>
              <div className="text-xs text-[#6E6E73]">Join with owner&apos;s counter code</div>
            </div>
          </button>
        </div>

        {tab === 'owner' ? (
          <form onSubmit={handleCreateRestaurant} className="space-y-5">
            {/* Section 1: Business Identity */}
            <section className="rounded-2xl border border-black/[0.08] bg-white p-6">
              <div className="mb-5 flex items-center gap-2.5 border-b border-black/[0.06] pb-4">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0071E3]/10 text-[#0071E3]">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold text-[#1D1D1F]">Business Identity</h2>
                  <p className="text-xs text-[#6E6E73]">
                    Only your restaurant name is required now. Everything stays editable later.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="rest-name" className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Restaurant Name <span className="text-[#FF3B30]">*</span>
                  </label>
                  <input
                    id="rest-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Kanak Spice Kitchen"
                    className="apple-input"
                  />
                </div>

                <div>
                  <label htmlFor="rest-addr" className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Address (Optional)
                  </label>
                  <textarea
                    id="rest-addr"
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="12 MG Road, Indiranagar, Bengaluru 560038"
                    className="w-full rounded-[11px] border border-black/[0.12] bg-white px-3.5 py-2.5 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:ring-4 focus:ring-[#0071E3]/18 focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Section 2: Contact & Statutory Licences */}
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
                    Choose which details appear on printed and digital customer receipts
                  </p>
                </div>
              </div>

              <div className="divide-y divide-black/[0.06]">
                <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="rest-phone" className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                      Phone Number (Optional)
                    </label>
                    <input
                      id="rest-phone"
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

                <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="rest-gstin" className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                      GSTIN (Optional)
                    </label>
                    <input
                      id="rest-gstin"
                      type="text"
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      placeholder="29ABCDE1234F1Z5"
                      maxLength={15}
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

                <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="rest-fssai" className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                      FSSAI Licence Number (Optional · 14 digits)
                    </label>
                    <input
                      id="rest-fssai"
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

            {/* Section 3: Tax & Starter Menu */}
            <section className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
              <div className="flex items-center gap-2.5 border-b border-black/[0.06] px-6 py-4">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF9500]/12 text-[#B25E00]">
                  <SlidersHorizontal className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold text-[#1D1D1F]">
                    Tax &amp; Starter Menu
                  </h2>
                  <p className="text-xs text-[#6E6E73]">INR &amp; Asia/Kolkata defaults</p>
                </div>
              </div>

              <div className="divide-y divide-black/[0.06]">
                <div className="space-y-3 p-6">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                    Tax Configuration
                  </div>
                  <AppleSegmented
                    value={taxMode}
                    onChange={setTaxMode}
                    fullWidth
                    options={[
                      { value: 'EXCLUSIVE', label: 'Exclusive GST' },
                      { value: 'INCLUSIVE', label: 'Inclusive GST' },
                      { value: 'NONE', label: 'No Tax (0%)' },
                    ]}
                  />
                </div>

                {taxMode !== 'NONE' && (
                  <>
                    <div className="flex items-center justify-between gap-4 px-6 py-4">
                      <div>
                        <div className="text-[13.5px] font-medium text-[#1D1D1F]">GST Rate (%)</div>
                        <div className="text-xs text-[#6E6E73]">Standard Indian restaurant GST is 5%</div>
                      </div>
                      <input
                        type="text"
                        value={taxRatePercent}
                        onChange={(e) => setTaxRatePercent(e.target.value)}
                        className="h-9 w-24 rounded-lg border border-black/[0.12] bg-[#F5F5F7] px-3 text-right font-mono-receipt text-sm font-semibold focus:border-[#0071E3] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4 px-6 py-4">
                      <div>
                        <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                          Split into CGST + SGST
                        </div>
                        <div className="text-xs text-[#6E6E73]">Show equal central &amp; state breakdown</div>
                      </div>
                      <AppleSwitch
                        checked={splitGst}
                        onChange={setSplitGst}
                        label="Split into CGST and SGST"
                      />
                    </div>
                  </>
                )}

                <div className="flex items-center justify-between gap-4 px-6 py-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0071E3]/10 text-[#0071E3]">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-[13.5px] font-medium text-[#1D1D1F]">
                        Include starter Indian menu
                      </div>
                      <div className="text-xs text-[#6E6E73]">
                        Pre-fills 5 categories &amp; 11 editable items to bill right away
                      </div>
                    </div>
                  </div>
                  <AppleSwitch
                    checked={seedStarterMenu}
                    onChange={setSeedStarterMenu}
                    label="Start with a sample Indian menu"
                  />
                </div>
              </div>
            </section>

            {/* Section 4: Receipt Footer & Launch */}
            <section className="rounded-2xl border border-black/[0.08] bg-white p-6">
              <div className="mb-4">
                <label htmlFor="rest-footer" className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Receipt Footer Message
                </label>
                <input
                  id="rest-footer"
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="apple-input"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="apple-btn-primary min-h-11 w-full text-[14px]"
              >
                <span>{submitting ? 'Setting up workspace...' : 'Complete Setup & Open Dashboard'}</span>
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </section>
          </form>
        ) : (
          <form
            onSubmit={handleJoinCashier}
            className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-6"
          >
            <div>
              <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
                Join Restaurant Counter
              </h2>
              <p className="text-xs text-[#6E6E73]">
                Ask the restaurant owner for the Cashier Join Code from Restaurant Profile.
              </p>
            </div>

            <div>
              <label htmlFor="join-code" className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Cashier Join Code
              </label>
              <input
                id="join-code"
                type="text"
                required
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. KNK-A1B2C3"
                className="apple-input font-mono-receipt uppercase"
              />
            </div>

            <div>
              <label htmlFor="cashier-name" className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                Cashier Display Name
              </label>
              <input
                id="cashier-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Counter Cashier"
                className="apple-input"
              />
            </div>

            <button type="submit" disabled={submitting} className="apple-btn-primary w-full">
              {submitting ? 'Joining...' : 'Join as Cashier'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
