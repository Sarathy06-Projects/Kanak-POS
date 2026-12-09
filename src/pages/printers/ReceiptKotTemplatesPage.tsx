import { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, RotateCcw, Save } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { compileKotPrintPayload } from '../../lib/escpos-engine';
import { getDefaultCapabilitiesForProtocol } from '../../lib/printer-registry';
import { DEFAULT_KOT_TEMPLATE_CONFIG } from '../../lib/print-routing';
import { buildSampleReceipt } from '../../lib/printer-sample';
import type {
  KotTemplateConfigClient,
  PrinterOverviewResponse,
  ReceiptAlignment,
  ReceiptPaperWidth,
} from '../../lib/types';
import { AppleSegmented, AppleSwitch } from '../../components/AppleControls';
import { ReceiptTemplate } from '../../components/ReceiptTemplate';
import { PrinterCenterLayout } from '../../components/printer/PrinterCenterLayout';
import { ThermalPaperPreview } from '../../components/printer/ThermalPaperPreview';

type TemplateMode = 'RECEIPT' | 'KOT';

export function ReceiptKotTemplatesPage() {
  const { restaurant, effectiveRole, updateRestaurantState, printReceipt } = useAuth();
  const { showToast } = useToast();
  const isOwner = effectiveRole === 'OWNER';

  const [mode, setMode] = useState<TemplateMode>('RECEIPT');
  const [data, setData] = useState<PrinterOverviewResponse | null>(null);
  const [saving, setSaving] = useState(false);

  // Customer Receipt Template State
  const [paperWidth, setPaperWidth] = useState<ReceiptPaperWidth>(
    restaurant?.receiptPaperWidth || '80mm'
  );
  const [customWidthMm, setCustomWidthMm] = useState<number>(restaurant?.receiptCustomWidthMm ?? 80);
  const [marginMm, setMarginMm] = useState<number>(restaurant?.receiptMarginMm ?? 2);
  const [alignment, setAlignment] = useState<ReceiptAlignment>(restaurant?.receiptAlignment || 'CENTER');
  const [receiptHeaderText, setReceiptHeaderText] = useState<string>(
    restaurant?.receiptHeaderText || ''
  );
  const [receiptFooter, setReceiptFooter] = useState<string>(
    restaurant?.receiptFooter || 'Thank you for dining with us!'
  );
  const [showLogo, setShowLogo] = useState<boolean>(restaurant?.showReceiptLogo ?? true);
  const [showAddress, setShowAddress] = useState<boolean>(restaurant?.showReceiptAddress ?? true);
  const [showInvoiceNo, setShowInvoiceNo] = useState<boolean>(
    restaurant?.showReceiptInvoiceNumber ?? true
  );
  const [showGstDetails, setShowGstDetails] = useState<boolean>(
    restaurant?.showReceiptGstDetails ?? true
  );
  const [showCustomerInfo, setShowCustomerInfo] = useState<boolean>(
    restaurant?.showReceiptCustomerInfo ?? true
  );
  const [showCashierInfo, setShowCashierInfo] = useState<boolean>(
    restaurant?.showReceiptCashierInfo ?? true
  );
  const [showPayment, setShowPayment] = useState<boolean>(
    restaurant?.showReceiptPaymentDetails ?? true
  );
  const [showQrCode, setShowQrCode] = useState<boolean>(restaurant?.showReceiptQrCode ?? false);
  const [enableCut, setEnableCut] = useState<boolean>(restaurant?.enableCutCommand ?? true);

  // Separate KOT Template State
  const [kotCfg, setKotCfg] = useState<KotTemplateConfigClient>(DEFAULT_KOT_TEMPLATE_CONFIG);

  const loadTemplates = useCallback(async () => {
    try {
      const ov = await api.getPrintersOverview();
      setData(ov);
      if (ov.restaurant) {
        setPaperWidth(ov.restaurant.receiptPaperWidth);
        setCustomWidthMm(ov.restaurant.receiptCustomWidthMm ?? 80);
        setMarginMm(ov.restaurant.receiptMarginMm);
        setAlignment(ov.restaurant.receiptAlignment);
        setReceiptHeaderText(ov.restaurant.receiptHeaderText || '');
        setReceiptFooter(ov.restaurant.receiptFooter);
        setShowLogo(ov.restaurant.showReceiptLogo ?? true);
        setShowAddress(ov.restaurant.showReceiptAddress ?? true);
        setShowInvoiceNo(ov.restaurant.showReceiptInvoiceNumber ?? true);
        setShowGstDetails(ov.restaurant.showReceiptGstDetails ?? true);
        setShowCustomerInfo(ov.restaurant.showReceiptCustomerInfo ?? true);
        setShowCashierInfo(ov.restaurant.showReceiptCashierInfo ?? true);
        setShowPayment(ov.restaurant.showReceiptPaymentDetails ?? true);
        setShowQrCode(ov.restaurant.showReceiptQrCode ?? false);
        setEnableCut(ov.restaurant.enableCutCommand ?? true);
      }
      if (ov.kotTemplateConfig) {
        setKotCfg(ov.kotTemplateConfig);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load templates', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const activeRest = data?.restaurant ?? restaurant;
  const sampleReceipt = useMemo(
    () => (activeRest ? buildSampleReceipt(activeRest) : null),
    [activeRest]
  );

  const handleSaveCustomerTemplate = async () => {
    if (!activeRest) return;
    setSaving(true);
    try {
      const res = await api.updateFullPrinterSettings({
        receiptPaperWidth: paperWidth,
        receiptCustomWidthMm: Math.max(40, Math.min(120, Math.round(customWidthMm || 80))),
        receiptMarginMm: marginMm,
        receiptAlignment: alignment,
        printerRoute: activeRest.printerRoute,
        printerName: activeRest.printerName,
        receiptHeaderText,
        receiptFooter,
        defaultReceiptPrinterId: activeRest.defaultReceiptPrinterId ?? null,
        defaultKitchenPrinterId: activeRest.defaultKitchenPrinterId ?? null,
        autoPrintAfterBilling: activeRest.autoPrintAfterBilling ?? false,
        printCopies: activeRest.printCopies ?? 1,
        enableCutCommand: enableCut,
        showReceiptLogo: showLogo,
        showReceiptAddress: showAddress,
        showReceiptInvoiceNumber: showInvoiceNo,
        showReceiptGstDetails: showGstDetails,
        showReceiptCustomerInfo: showCustomerInfo,
        showReceiptCashierInfo: showCashierInfo,
        showReceiptPaymentDetails: showPayment,
        showReceiptQrCode: showQrCode,
      });
      updateRestaurantState(res.restaurant);
      showToast('Customer Receipt template saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveKotTemplate = async () => {
    setSaving(true);
    try {
      const res = await api.saveKotTemplate(kotCfg);
      if (res.restaurant) updateRestaurantState(res.restaurant);
      showToast('Kitchen Order Ticket (KOT) template saved separately.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'KOT save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaults = () => {
    if (mode === 'RECEIPT') {
      setPaperWidth('80mm');
      setCustomWidthMm(80);
      setMarginMm(2);
      setAlignment('CENTER');
      setReceiptHeaderText('');
      setReceiptFooter('Thank you for dining with us!');
      setShowLogo(true);
      setShowAddress(true);
      setShowInvoiceNo(true);
      setShowGstDetails(true);
      setShowCustomerInfo(true);
      setShowCashierInfo(true);
      setShowPayment(true);
      setShowQrCode(false);
      setEnableCut(true);
      showToast('Customer Receipt defaults restored (click Save Template to persist).', 'info');
    } else {
      setKotCfg(DEFAULT_KOT_TEMPLATE_CONFIG);
      showToast('KOT template defaults restored (click Save Template to persist).', 'info');
    }
  };

  const kotCompiledPreview = useMemo(() => {
    return compileKotPrintPayload(
      {
        kotNumber: 'KOT-018',
        orderType: 'DINE-IN',
        tableName: 'Table 4',
        dateTimeText: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        stationName: kotCfg.stationLabel,
        headerTitle: kotCfg.headerTitle,
        specialInstructions: 'Make Paneer Tikka less spicy; serve hot together',
        items: [
          {
            name: 'Paneer Tikka Platter',
            quantity: 2,
            modifiers: ['Less Spicy', 'Mint Chutney Extra'],
            notes: 'No onion garnish',
          },
          {
            name: 'Butter Garlic Naan',
            quantity: 4,
            modifiers: ['Cut in halves'],
          },
          {
            name: 'Hyderabadi Veg Dum Biryani',
            quantity: 1,
          },
        ],
        paperWidth: kotCfg.paperWidth,
        fontSize: kotCfg.fontSize,
        showKotNumber: kotCfg.showKotNumber,
        showOrderType: kotCfg.showOrderType,
        showTableNumber: kotCfg.showTableNumber,
        showTimestamp: kotCfg.showTimestamp,
        showModifiers: kotCfg.showModifiers,
        showSpecialInstructions: kotCfg.showSpecialInstructions,
        showStationName: kotCfg.showStationName,
        enableCutCommand: kotCfg.enableCutCommand,
        footerText: kotCfg.footerText,
      },
      getDefaultCapabilitiesForProtocol('ESC_POS', kotCfg.paperWidth)
    );
  }, [kotCfg]);

  return (
    <PrinterCenterLayout
      title="Receipt & KOT Templates"
      subtitle="Configure Customer Billing Receipts and Kitchen Order Tickets (KOT) independently with live 58mm/80mm previews."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleRestoreDefaults} className="apple-btn-secondary">
            <RotateCcw className="h-4 w-4" />
            Restore Defaults
          </button>
          {isOwner && (
            <button
              type="button"
              disabled={saving}
              onClick={mode === 'RECEIPT' ? handleSaveCustomerTemplate : handleSaveKotTemplate}
              className="apple-btn-primary"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Template'}
            </button>
          )}
        </div>
      }
    >
      {/* Separate Template Mode Tabs */}
      <div className="flex items-center gap-2">
        <AppleSegmented
          value={mode}
          onChange={(v) => setMode(v as TemplateMode)}
          options={[
            { value: 'RECEIPT', label: 'Customer Receipt Template' },
            { value: 'KOT', label: 'Kitchen Order Ticket (KOT) Template' },
          ]}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Template Controls */}
        <div className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-4 text-xs lg:col-span-6">
          {mode === 'RECEIPT' ? (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#1D1D1F]">
                  Customer Receipt Layout &amp; Statutory Fields
                </h2>
                {sampleReceipt && activeRest && (
                  <button
                    type="button"
                    onClick={() =>
                      printReceipt(
                        {
                          restaurant: {
                            ...activeRest,
                            receiptPaperWidth: paperWidth,
                            receiptCustomWidthMm: customWidthMm,
                            receiptMarginMm: marginMm,
                            receiptAlignment: alignment,
                            receiptHeaderText,
                            receiptFooter,
                            showReceiptLogo: showLogo,
                            showReceiptAddress: showAddress,
                            showReceiptInvoiceNumber: showInvoiceNo,
                            showReceiptGstDetails: showGstDetails,
                            showReceiptCustomerInfo: showCustomerInfo,
                            showReceiptCashierInfo: showCashierInfo,
                            showReceiptPaymentDetails: showPayment,
                            showReceiptQrCode: showQrCode,
                            enableCutCommand: enableCut,
                          },
                          bill: sampleReceipt.bill,
                          items: sampleReceipt.items,
                          isTestPrint: true,
                        },
                        'TEST',
                        { forceBrowserFallback: true, skipJobPersistence: true }
                      )
                    }
                    className="apple-btn-primary min-h-8 px-3 text-xs"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Test Print
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">Paper Size</label>
                  <AppleSegmented
                    value={paperWidth}
                    onChange={(v) => setPaperWidth(v as ReceiptPaperWidth)}
                    fullWidth
                    options={[
                      { value: '58mm', label: '58mm' },
                      { value: '80mm', label: '80mm' },
                      { value: 'CUSTOM', label: 'Custom' },
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">Header Alignment</label>
                  <AppleSegmented
                    value={alignment}
                    onChange={setAlignment}
                    fullWidth
                    options={[
                      { value: 'CENTER', label: 'Centered' },
                      { value: 'LEFT', label: 'Left Aligned' },
                    ]}
                  />
                </div>
              </div>

              {paperWidth === 'CUSTOM' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-[#3A3A3C]">
                      Custom Paper Width (mm)
                    </label>
                    <input
                      type="number"
                      min={40}
                      max={120}
                      value={customWidthMm}
                      onChange={(e) =>
                        setCustomWidthMm(Math.max(40, Math.min(120, Number(e.target.value) || 80)))
                      }
                      className="apple-input text-xs font-mono-receipt"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-[#3A3A3C]">
                      Inner Padding (mm)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={marginMm}
                      onChange={(e) => setMarginMm(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                      className="apple-input text-xs font-mono-receipt"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-[#3A3A3C]">
                  Restaurant Header Sub-line (Optional)
                </label>
                <input
                  type="text"
                  value={receiptHeaderText}
                  onChange={(e) => setReceiptHeaderText(e.target.value)}
                  placeholder="e.g. Authentic South Indian Kitchen · Tax Invoice"
                  className="apple-input text-xs"
                />
              </div>

              <div className="divide-y divide-black/[0.06] rounded-lg border border-black/[0.07]">
                {[
                  ['Show Restaurant Logo', showLogo, setShowLogo],
                  ['Show Address & Phone', showAddress, setShowAddress],
                  ['Show Invoice Number', showInvoiceNo, setShowInvoiceNo],
                  ['Show GST Details (GSTIN, CGST/SGST/IGST)', showGstDetails, setShowGstDetails],
                  ['Show Customer Information', showCustomerInfo, setShowCustomerInfo],
                  ['Show Cashier Information', showCashierInfo, setShowCashierInfo],
                  ['Show Payment Mode Details', showPayment, setShowPayment],
                  ['Include Scannable Verification QR', showQrCode, setShowQrCode],
                  ['Enable Auto-Cut (GS V)', enableCut, setEnableCut],
                ].map(([label, checked, setter]) => (
                  <div key={String(label)} className="flex items-center justify-between px-3.5 py-2.5">
                    <span className="font-medium text-[#1D1D1F]">{String(label)}</span>
                    <AppleSwitch
                      checked={Boolean(checked)}
                      onChange={setter as (v: boolean) => void}
                      label={String(label)}
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#3A3A3C]">
                  Footer Message
                </label>
                <input
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="apple-input text-xs"
                />
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#1D1D1F]">
                    Kitchen Order Ticket (KOT) Layout
                  </h2>
                  <p className="text-[#6E6E73]">
                    Dedicated prep slip — excludes prices &amp; GST totals so kitchen lines stay fast to read.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">KOT Paper Width</label>
                  <AppleSegmented
                    value={kotCfg.paperWidth}
                    onChange={(w) => setKotCfg((p) => ({ ...p, paperWidth: w }))}
                    fullWidth
                    options={[
                      { value: '58mm', label: '58mm' },
                      { value: '80mm', label: '80mm' },
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">Header Size</label>
                  <AppleSegmented
                    value={kotCfg.fontSize}
                    onChange={(sz) => setKotCfg((p) => ({ ...p, fontSize: sz }))}
                    fullWidth
                    options={[
                      { value: 'NORMAL', label: 'Standard' },
                      { value: 'LARGE', label: 'Large 2x' },
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">KOT Title</label>
                  <input
                    type="text"
                    value={kotCfg.headerTitle}
                    onChange={(e) => setKotCfg((p) => ({ ...p, headerTitle: e.target.value }))}
                    className="apple-input text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#3A3A3C]">Station Label</label>
                  <input
                    type="text"
                    value={kotCfg.stationLabel}
                    onChange={(e) => setKotCfg((p) => ({ ...p, stationLabel: e.target.value }))}
                    className="apple-input text-xs"
                  />
                </div>
              </div>

              <div className="divide-y divide-black/[0.06] rounded-lg border border-black/[0.07]">
                {(
                  [
                    ['showKotNumber', 'Show KOT Number'],
                    ['showOrderType', 'Show Order Type (Dine-In / Takeaway)'],
                    ['showTableNumber', 'Highlight Table Number'],
                    ['showTimestamp', 'Show Order Timestamp'],
                    ['showModifiers', 'Show Item Modifiers & Add-ons'],
                    ['showSpecialInstructions', 'Show Special Kitchen Instructions'],
                    ['showStationName', 'Show Station Banner'],
                    ['enableCutCommand', 'Enable Auto-Cut (GS V)'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between px-3.5 py-2.5">
                    <span className="font-medium text-[#1D1D1F]">{label}</span>
                    <AppleSwitch
                      checked={Boolean(kotCfg[key])}
                      onChange={(val) => setKotCfg((p) => ({ ...p, [key]: val }))}
                      label={label}
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#3A3A3C]">
                  KOT Footer Note (Optional)
                </label>
                <input
                  type="text"
                  value={kotCfg.footerText}
                  onChange={(e) => setKotCfg((p) => ({ ...p, footerText: e.target.value }))}
                  placeholder="e.g. Call server when plated"
                  className="apple-input text-xs"
                />
              </div>
            </>
          )}
        </div>

        {/* Right: Live Preview */}
        <div className="rounded-xl border border-black/[0.08] bg-white p-5 space-y-3 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">
              Live{' '}
              {mode === 'RECEIPT'
                ? `${paperWidth === 'CUSTOM' ? `${customWidthMm}mm Custom` : paperWidth} Customer Receipt`
                : `${kotCfg.paperWidth} Kitchen Ticket`}{' '}
              Preview
            </h2>
            <span className="text-[11px] font-semibold text-[#6E6E73]">
              {mode === 'RECEIPT'
                ? `${paperWidth === 'CUSTOM' ? `${customWidthMm}mm` : paperWidth} · Browser Print`
                : `${kotCompiledPreview.columnsPerLine} cols KOT (${kotCfg.paperWidth})`}
            </span>
          </div>

          {mode === 'RECEIPT' && activeRest && sampleReceipt ? (
            <>
              <div className="overflow-x-auto rounded-xl bg-[#E8E8ED] p-4">
                <ReceiptTemplate
                  restaurant={{
                    ...activeRest,
                    receiptPaperWidth: paperWidth,
                    receiptCustomWidthMm: customWidthMm,
                    receiptMarginMm: marginMm,
                    receiptAlignment: alignment,
                    receiptHeaderText,
                    receiptFooter,
                    showReceiptLogo: showLogo,
                    showReceiptAddress: showAddress,
                    showReceiptInvoiceNumber: showInvoiceNo,
                    showReceiptGstDetails: showGstDetails,
                    showReceiptCustomerInfo: showCustomerInfo,
                    showReceiptCashierInfo: showCashierInfo,
                    showReceiptPaymentDetails: showPayment,
                    showReceiptQrCode: showQrCode,
                  }}
                  bill={sampleReceipt.bill}
                  items={sampleReceipt.items}
                />
              </div>
              <div className="rounded-lg border border-black/[0.06] bg-[#F5F5F7] p-3 text-[11px] leading-relaxed text-[#6E6E73]">
                <strong className="text-[#1D1D1F]">Browser Print Behavior (Chrome &amp; Edge):</strong>{' '}
                Clicking Print opens the OS print dialog (`window.print()`) so cashiers can pick any USB, LAN, Bluetooth, office, or Save-as-PDF printer. Match the paper width in your OS printer preferences to avoid scaling. Test Print never creates a real invoice or transaction.
              </div>
            </>
          ) : (
            <ThermalPaperPreview
              rendered={kotCompiledPreview.rendered}
              restaurantName={kotCfg.stationLabel}
              zoomPercent={100}
              fitWidth={false}
              darkSurface={false}
              showPrintableBounds={true}
              showCharGrid={true}
              showCutBoundary={kotCfg.enableCutCommand}
            />
          )}
        </div>
      </div>
    </PrinterCenterLayout>
  );
}
