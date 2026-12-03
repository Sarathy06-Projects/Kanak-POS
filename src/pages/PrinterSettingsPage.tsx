import { useEffect, useState } from 'react';
import { Printer, CheckCircle2, AlertTriangle, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import type {
  Bill,
  BillItem,
  PaperWidth,
  PrinterRoute,
  PrintJob,
  ReceiptAlignment,
} from '../lib/types';
import { ReceiptTemplate } from '../components/ReceiptTemplate';
import { formatDateTimeInTz } from '../lib/currency';
import { AppleSegmented } from '../components/AppleControls';

export function PrinterSettingsPage() {
  const { restaurant, updateRestaurantState, printReceipt } = useAuth();
  const { showToast } = useToast();

  const [paperWidth, setPaperWidth] = useState<PaperWidth>(restaurant?.receiptPaperWidth || '80mm');
  const [marginMm, setMarginMm] = useState<number>(restaurant?.receiptMarginMm ?? 2);
  const [alignment, setAlignment] = useState<ReceiptAlignment>(
    restaurant?.receiptAlignment || 'CENTER'
  );
  const [printerRoute, setPrinterRoute] = useState<PrinterRoute>(
    restaurant?.printerRoute || 'BROWSER'
  );
  const [printerName, setPrinterName] = useState<string>(
    restaurant?.printerName || 'OS Print Dialog'
  );
  const [receiptFooter, setReceiptFooter] = useState<string>(
    restaurant?.receiptFooter || 'Thank you for visiting!'
  );
  const [saving, setSaving] = useState(false);
  const [printJobs, setPrintJobs] = useState<PrintJob[]>(
    () => api.peekPrintJobs()?.value.printJobs ?? []
  );

  useEffect(() => {
    if (restaurant) {
      setPaperWidth(restaurant.receiptPaperWidth);
      setMarginMm(restaurant.receiptMarginMm);
      setAlignment(restaurant.receiptAlignment);
      setPrinterRoute(restaurant.printerRoute);
      setPrinterName(restaurant.printerName);
      setReceiptFooter(restaurant.receiptFooter);
    }
  }, [restaurant]);

  const loadPrintJobs = async (force = false) => {
    try {
      const res = await api.listPrintJobs(force);
      setPrintJobs(res.printJobs);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadPrintJobs(Boolean(api.peekPrintJobs()?.isStale));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updatePrinterSettings({
        receiptPaperWidth: paperWidth,
        receiptMarginMm: marginMm,
        receiptAlignment: alignment,
        printerRoute,
        printerName,
        receiptFooter,
      });
      updateRestaurantState(res.restaurant);
      showToast('Printer settings saved', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save printer settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const sampleBill: Bill | null = restaurant
    ? {
        id: 'test-bill',
        restaurantId: restaurant.id,
        billNumber: `${restaurant.billPrefix}-TEST`,
        status: 'FINALIZED',
        idempotencyKey: null,
        subtotalPaise: 33000,
        discountType: 'NONE',
        discountValueBps: 0,
        discountPaise: 0,
        taxablePaise: 33000,
        taxPaise: 1650,
        cgstPaise: 825,
        sgstPaise: 825,
        roundOffPaise: 0,
        totalPaise: 34650,
        taxModeSnapshot: restaurant.taxMode,
        taxLabelSnapshot: restaurant.taxLabel,
        taxRateBpsSnapshot: restaurant.taxRateBps,
        splitGstSnapshot: restaurant.splitGst,
        currency: restaurant.currency,
        paymentMethod: 'UPI',
        customerName: 'Test Print',
        billNote: null,
        createdByUserId: 'test',
        createdByName: 'Counter Staff',
        finalizedAt: new Date().toISOString(),
        cancelledAt: null,
        cancelledByUserId: null,
        cancelledByName: null,
        cancellationReason: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
    : null;

  const sampleItems: BillItem[] = restaurant
    ? [
        {
          id: 't1',
          restaurantId: restaurant.id,
          billId: 'test-bill',
          menuItemId: null,
          itemNameSnapshot: 'Masala Dosa',
          unitPricePaiseSnapshot: 9000,
          quantity: 1,
          taxTreatmentSnapshot: 'GST 5%',
          lineTotalPaise: 9000,
          createdAt: new Date().toISOString(),
        },
        {
          id: 't2',
          restaurantId: restaurant.id,
          billId: 'test-bill',
          menuItemId: null,
          itemNameSnapshot: 'Paneer Butter Masala',
          unitPricePaiseSnapshot: 24000,
          quantity: 1,
          taxTreatmentSnapshot: 'GST 5%',
          lineTotalPaise: 24000,
          createdAt: new Date().toISOString(),
        },
      ]
    : [];

  const handleTestPrint = async () => {
    if (!restaurant || !sampleBill) return;
    await printReceipt(
      {
        restaurant: {
          ...restaurant,
          receiptPaperWidth: paperWidth,
          receiptMarginMm: marginMm,
          receiptAlignment: alignment,
          printerRoute,
          printerName,
          receiptFooter,
        },
        bill: sampleBill,
        items: sampleItems,
        isTestPrint: true,
      },
      'TEST'
    );
    await loadPrintJobs();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
          Hardware &amp; Output
        </p>
        <h1 className="mt-1 text-[28px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
          Printer &amp; Receipt Settings
        </h1>
        <p className="mt-1 text-[13.5px] text-[#6E6E73]">
          Configure 58mm or 80mm thermal paper width, margins, alignment, and run a test print.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleSave} className="min-w-0 space-y-5 lg:col-span-7">
          <div className="apple-inset-group divide-y divide-black/[0.06]">
            <div className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-[14px] font-semibold text-[#1D1D1F]">Paper Width</div>
                <div className="text-xs text-[#6E6E73]">Matches your thermal receipt roll size</div>
              </div>
              <AppleSegmented
                value={paperWidth}
                onChange={setPaperWidth}
                options={[
                  { value: '58mm', label: '58mm Thermal' },
                  { value: '80mm', label: '80mm Thermal' },
                ]}
              />
            </div>

            <div className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-[14px] font-semibold text-[#1D1D1F]">
                  Header &amp; Footer Alignment
                </div>
                <div className="text-xs text-[#6E6E73]">Restaurant details &amp; thank-you note</div>
              </div>
              <AppleSegmented
                value={alignment}
                onChange={setAlignment}
                options={[
                  { value: 'CENTER', label: 'Centered' },
                  { value: 'LEFT', label: 'Left Aligned' },
                ]}
              />
            </div>

            <div className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-[14px] font-semibold text-[#1D1D1F]">
                  Receipt Margin ({marginMm}mm)
                </div>
                <div className="text-xs text-[#6E6E73]">Inner print padding (0–8 mm)</div>
              </div>
              <input
                type="range"
                min={0}
                max={8}
                value={marginMm}
                onChange={(e) => setMarginMm(Number(e.target.value))}
                className="w-full accent-[#0071E3] sm:w-44"
              />
            </div>

            <div className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-[14px] font-semibold text-[#1D1D1F]">Selected Printer</div>
                <div className="text-xs text-[#6E6E73]">Label displayed on dashboard</div>
              </div>
              <input
                type="text"
                value={printerName}
                onChange={(e) => setPrinterName(e.target.value)}
                className="apple-input sm:max-w-[240px]"
              />
            </div>
          </div>

          {/* Print Route Cards */}
          <div className="apple-card p-5 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
              Print Route
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPrinterRoute('BROWSER')}
                className={`rounded-2xl border p-4 text-left transition-all ${
                  printerRoute === 'BROWSER'
                    ? 'border-[#0071E3] bg-[#0071E3]/[0.05] ring-4 ring-[#0071E3]/12'
                    : 'border-black/[0.08] bg-white hover:bg-[#F5F5F7]'
                }`}
              >
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#1D1D1F]">
                  <CheckCircle2 className="h-4 w-4 text-[#34C759]" />
                  Browser Print Dialog
                </div>
                <div className="mt-1 text-xs leading-relaxed text-[#6E6E73]">
                  Works on Desktop, Laptop, iPad AirPrint, and Android system print service.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPrinterRoute('EDGE_HUB')}
                className={`rounded-2xl border p-4 text-left transition-all ${
                  printerRoute === 'EDGE_HUB'
                    ? 'border-[#FF9500] bg-[#FF9500]/[0.07] ring-4 ring-[#FF9500]/15'
                    : 'border-black/[0.08] bg-white hover:bg-[#F5F5F7]'
                }`}
              >
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#1D1D1F]">
                  <AlertTriangle className="h-4 w-4 text-[#FF9500]" />
                  Local Edge Hub (Phase 2)
                </div>
                <div className="mt-1 text-xs leading-relaxed text-[#6E6E73]">
                  Direct USB/LAN ESC/POS local bridge service; falls back to browser print.
                </div>
              </button>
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

            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={saving} className="apple-btn-primary">
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Printer Settings'}
              </button>

              <button type="button" onClick={handleTestPrint} className="apple-btn-secondary">
                <Printer className="h-4 w-4" />
                Test Print ({paperWidth})
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-black/[0.06] bg-white/70 p-4">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
              Tested Print Route Matrix
            </div>
            <ul className="space-y-1 text-xs text-[#6E6E73]">
              <li>• Windows / macOS Chrome &amp; Edge → USB/LAN Thermal Printer via OS Print Dialog</li>
              <li>• iPadOS Safari → AirPrint-compatible printers via Browser Print Dialog</li>
              <li>• Android Tablet Chrome → Android System Print / Vendor Print Service</li>
            </ul>
          </div>
        </form>

        {/* Live Thermal Preview on Apple Studio Mat */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <div className="overflow-x-auto rounded-[22px] border border-black/[0.07] bg-[#E8E8ED] p-3.5 sm:p-5">
            <div className="mb-3 flex items-center justify-between text-xs font-semibold text-[#6E6E73]">
              <span>Live Receipt Preview</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 font-mono-receipt text-[11px] font-semibold text-[#1D1D1F] shadow-2xs">
                {paperWidth}
              </span>
            </div>
            {restaurant && sampleBill && (
              <ReceiptTemplate
                restaurant={restaurant}
                bill={sampleBill}
                items={sampleItems}
                paperWidthOverride={paperWidth}
                alignmentOverride={alignment}
                marginMmOverride={marginMm}
                footerOverride={receiptFooter}
                isTestPrint
              />
            )}
          </div>

          <div className="apple-card p-5">
            <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
              Recent Print Activity
            </div>
            {!printJobs.length ? (
              <div className="text-xs text-[#86868B]">No print jobs recorded yet.</div>
            ) : (
              <div className="divide-y divide-black/[0.05]">
                {printJobs.slice(0, 5).map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <span className="text-[#1D1D1F]">
                      <strong>{job.jobType}</strong> · {job.paperWidth}
                    </span>
                    <span className="text-[#6E6E73]">
                      {formatDateTimeInTz(job.createdAt, restaurant?.timezone || 'Asia/Kolkata')} ·{' '}
                      <strong className="text-[#1D1D1F]">{job.status}</strong>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
