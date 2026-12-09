import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Search,
  Printer,
  Wifi,
  Usb,
  Cable,
  Bluetooth,
  Monitor,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { Modal } from '../Modal';
import { AppleSegmented, AppleSwitch } from '../AppleControls';
import {
  CONNECTION_TYPES,
  PRINTER_COMPATIBILITY_REGISTRY,
  PRINTER_MANUFACTURERS,
  getDefaultCapabilitiesForProtocol,
  searchPrinterCatalog,
  type PrinterCapabilitiesProfile,
  type PrinterConnectionType,
  type PrinterModelMatchType,
  type PrinterProtocolType,
  type PrinterRoleType,
} from '../../lib/printer-registry';
import {
  detectBrowserEnvironmentCapabilities,
  discoverLocalBridgeDevices,
  executeReceiptPrint,
  probePrinterViaLocalBridge,
  type LocalBridgeDiscovery,
} from '../../lib/print-engine';
import { api } from '../../lib/api';
import { useToast } from '../../contexts/ToastContext';
import type { PaperWidth, Restaurant, RestaurantPrinter } from '../../lib/types';

interface AddPrinterWizardModalProps {
  open: boolean;
  onClose: () => void;
  restaurant: Restaurant | null;
  editingPrinter?: RestaurantPrinter | null;
  onSaved: (printer: RestaurantPrinter) => void;
}

const STEPS = [
  'Connection Method',
  'Detect / Configure',
  'Printer Configuration',
  'Assign Purpose',
  'Test & Confirm',
] as const;

const PURPOSE_OPTIONS = [
  { id: 'RECEIPT', label: 'Customer Receipts', desc: 'Final GST bills and customer counter copies' },
  { id: 'KITCHEN', label: 'Kitchen Order Tickets (KOT)', desc: 'Food preparation slips to hot/cold kitchen' },
  { id: 'BAR', label: 'Bar / Beverage Tickets', desc: 'Drinks & dessert preparation station' },
  { id: 'PACKING', label: 'Packing Slips', desc: 'Takeaway & delivery packing checklist' },
  { id: 'COUNTER', label: 'Counter / Backup', desc: 'Secondary counter or failover copy' },
] as const;

function ConnectionIcon({ type }: { type: PrinterConnectionType }) {
  switch (type) {
    case 'USB':
      return <Usb className="h-4 w-4" />;
    case 'LAN':
      return <Cable className="h-4 w-4" />;
    case 'WIFI':
      return <Wifi className="h-4 w-4" />;
    case 'BLUETOOTH':
      return <Bluetooth className="h-4 w-4" />;
    case 'WINDOWS_DRIVER':
      return <Monitor className="h-4 w-4" />;
    case 'SERIAL':
      return <Cable className="h-4 w-4" />;
    default:
      return <Globe className="h-4 w-4" />;
  }
}

export function AddPrinterWizardModal({
  open,
  onClose,
  restaurant,
  editingPrinter,
  onSaved,
}: AddPrinterWizardModalProps) {
  const { showToast } = useToast();
  const envCaps = useMemo(() => detectBrowserEnvironmentCapabilities(), []);

  const [step, setStep] = useState(0);
  const [connectionType, setConnectionType] = useState<PrinterConnectionType>('LAN');
  const [name, setName] = useState('');
  const [ipAddress, setIpAddress] = useState('');
  const [port, setPort] = useState('9100');
  const [serialPort, setSerialPort] = useState('COM3');
  const [baudRate, setBaudRate] = useState('9600');
  const [windowsPrinterName, setWindowsPrinterName] = useState('');
  const [usbDeviceName, setUsbDeviceName] = useState('');
  const [bluetoothDeviceName, setBluetoothDeviceName] = useState('');

  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [discoveryResult, setDiscoveryResult] = useState<LocalBridgeDiscovery | null>(null);

  const [modelMatchType, setModelMatchType] = useState<PrinterModelMatchType>('LISTED');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [modelQuery, setModelQuery] = useState('');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('epson-tm-t82');
  const [manufacturer, setManufacturer] = useState<string>('Generic');
  const [model, setModel] = useState<string>('Generic ESC/POS 80mm');

  const [protocol, setProtocol] = useState<PrinterProtocolType>('ESC_POS');
  const [paperWidth, setPaperWidth] = useState<PaperWidth>('80mm');
  const [location, setLocation] = useState<string>('Main Counter');
  const [printDensity, setPrintDensity] = useState<string>('8');
  const [assignedRole, setAssignedRole] = useState<PrinterRoleType | 'PACKING'>('RECEIPT');
  const [assignedPurposes, setAssignedPurposes] = useState<string[]>(['RECEIPT']);
  const [isDefault, setIsDefault] = useState(true);
  const [capabilities, setCapabilities] = useState<PrinterCapabilitiesProfile>(() =>
    getDefaultCapabilitiesForProtocol('ESC_POS', '80mm')
  );

  const [testing, setTesting] = useState(false);
  const [testOutcome, setTestOutcome] = useState<{
    status: 'IDLE' | 'SUCCESS' | 'ERROR' | 'QUEUED' | 'BRIDGE_UNAVAILABLE';
    label: string;
    detail: string;
  }>({
    status: 'IDLE',
    label: 'Not tested yet',
    detail: 'Run a test check or test print to verify connectivity before saving.',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setTestOutcome({
      status: 'IDLE',
      label: 'Not tested yet',
      detail: 'Run a test print to confirm actual printer communication.',
    });

    if (editingPrinter) {
      setConnectionType(editingPrinter.connectionType);
      setName(editingPrinter.name);
      setIpAddress(editingPrinter.connectionConfig.ipAddress || '');
      setPort(String(editingPrinter.connectionConfig.port || 9100));
      setSerialPort(editingPrinter.connectionConfig.serialPort || 'COM3');
      setBaudRate(String(editingPrinter.connectionConfig.baudRate || 9600));
      setWindowsPrinterName(editingPrinter.connectionConfig.windowsPrinterName || '');
      setUsbDeviceName(editingPrinter.connectionConfig.usbDeviceName || '');
      setBluetoothDeviceName(editingPrinter.connectionConfig.bluetoothDeviceName || '');
      setModelMatchType(editingPrinter.modelMatchType);
      setManufacturer(editingPrinter.manufacturer);
      setModel(editingPrinter.model);
      setProtocol(editingPrinter.protocol);
      setPaperWidth(editingPrinter.paperWidth);
      setLocation(editingPrinter.location || 'Main Counter');
      setPrintDensity(String(editingPrinter.connectionConfig.printDensity || 8));
      setAssignedRole(editingPrinter.assignedRole);
      setAssignedPurposes(
        editingPrinter.assignedPurposes && editingPrinter.assignedPurposes.length > 0
          ? editingPrinter.assignedPurposes
          : [editingPrinter.assignedRole]
      );
      setIsDefault(editingPrinter.isDefault);
      setCapabilities(editingPrinter.capabilities);
    } else {
      setConnectionType('LAN');
      setName('');
      setIpAddress('');
      setPort('9100');
      setSerialPort('COM3');
      setBaudRate('9600');
      setWindowsPrinterName('');
      setUsbDeviceName('');
      setBluetoothDeviceName('');
      setModelMatchType('LISTED');
      setBrandFilter('ALL');
      setModelQuery('');
      setSelectedCatalogId('epson-tm-t82');
      setManufacturer('Epson');
      setModel('Epson TM-T82 series');
      setProtocol('ESC_POS');
      const defaultPaperWidth = restaurant?.receiptPaperWidth === '58mm' ? '58mm' : '80mm';
      setPaperWidth(defaultPaperWidth);
      setLocation('Main Counter');
      setPrintDensity('8');
      setAssignedRole('RECEIPT');
      setAssignedPurposes(['RECEIPT']);
      setIsDefault(true);
      setCapabilities(
        getDefaultCapabilitiesForProtocol('ESC_POS', defaultPaperWidth)
      );
    }
  }, [open, editingPrinter, restaurant]);

  const filteredModels = useMemo(
    () => searchPrinterCatalog(modelQuery, brandFilter),
    [modelQuery, brandFilter]
  );

  const selectedConnInfo = useMemo(
    () => CONNECTION_TYPES.find((c) => c.type === connectionType) || CONNECTION_TYPES[0],
    [connectionType]
  );

  const handleDiscoverLocal = async () => {
    setDiscoveryLoading(true);
    try {
      const res = await discoverLocalBridgeDevices();
      if (!res) {
        showToast(
          'Kanak Print Bridge not detected on this device. Configure manually or install & pair the bridge agent.',
          'info'
        );
        setDiscoveryResult(null);
      } else {
        setDiscoveryResult(res);
        showToast(
          `Detected ${res.windowsPrinters.length} Windows printers & ${res.serialPorts.length} COM ports.`,
          'success'
        );
      }
    } finally {
      setDiscoveryLoading(false);
    }
  };

  const applyModelSelection = (entryId: string) => {
    const entry = PRINTER_COMPATIBILITY_REGISTRY.find((m) => m.id === entryId);
    if (!entry) return;
    setSelectedCatalogId(entry.id);
    setManufacturer(entry.manufacturer);
    setModel(entry.model);
    if (!name.trim()) {
      setName(entry.model.replace(' series', ''));
    }
    const nextWidth = entry.paperWidths.includes(paperWidth) ? paperWidth : entry.paperWidths[0];
    setPaperWidth(nextWidth);
    const nextProtocol =
      connectionType === 'BROWSER'
        ? 'BROWSER'
        : connectionType === 'WINDOWS_DRIVER'
          ? 'WINDOWS_DRIVER'
          : entry.defaultProtocol;
    setProtocol(nextProtocol);
    setCapabilities(
      nextProtocol === 'ESC_POS' || nextProtocol === 'STAR_PRNT'
        ? { ...entry.defaultCapabilities }
        : getDefaultCapabilitiesForProtocol(nextProtocol, nextWidth)
    );
  };

  const handleRunWizardTest = async () => {
    if (!restaurant) return;
    setTesting(true);
    try {
      if (connectionType === 'BROWSER' || protocol === 'BROWSER') {
        const res = await executeReceiptPrint({
          doc: {
            restaurant: {
              ...restaurant,
              receiptPaperWidth: paperWidth,
              printerRoute: 'BROWSER',
            },
            bill: {
              id: 'wizard-test',
              restaurantId: restaurant.id,
              billNumber: 'CONNECTION-TEST',
              status: 'FINALIZED',
              idempotencyKey: null,
              subtotalPaise: 0,
              discountType: 'NONE',
              discountValueBps: 0,
              discountPaise: 0,
              taxablePaise: 0,
              taxPaise: 0,
              cgstPaise: 0,
              sgstPaise: 0,
              roundOffPaise: 0,
              totalPaise: 0,
              taxModeSnapshot: 'NONE',
              taxLabelSnapshot: 'GST',
              taxRateBpsSnapshot: 0,
              splitGstSnapshot: false,
              currency: restaurant.currency,
              paymentMethod: 'CASH',
              customerName: 'Printer Connection Test',
              billNote: null,
              createdByUserId: 'test',
              createdByName: 'Setup Wizard',
              finalizedAt: new Date().toISOString(),
              cancelledAt: null,
              cancelledByUserId: null,
              cancelledByName: null,
              cancellationReason: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            items: [],
            isTestPrint: true,
          },
          jobType: 'TEST',
          forceBrowserFallback: true,
          onRenderBrowserDoc: () => {},
        });
        setTestOutcome({
          status: res.outcome === 'PRINTED' ? 'SUCCESS' : 'ERROR',
          label:
            res.outcome === 'PRINTED'
              ? 'Browser print dialog opened'
              : 'Browser print failed',
          detail: res.message,
        });
        return;
      }

      const probe = await probePrinterViaLocalBridge({
        connectionType,
        connectionConfig: {
          ipAddress: ipAddress.trim() || undefined,
          port: Number(port) || 9100,
          serialPort: serialPort.trim() || undefined,
          baudRate: Number(baudRate) || 9600,
          windowsPrinterName: windowsPrinterName.trim() || undefined,
        },
      });

      if (!probe.ok) {
        const isBridgeDown = probe.errorCode === 'BRIDGE_UNAVAILABLE';
        setTestOutcome({
          status: isBridgeDown ? 'BRIDGE_UNAVAILABLE' : 'ERROR',
          label: isBridgeDown
            ? 'Print bridge unavailable'
            : probe.errorCode === 'ETIMEDOUT'
              ? 'Printer not responding'
              : 'Connection failed',
          detail:
            probe.errorMessage ||
            'Could not reach local Kanak Print Bridge or target printer.',
        });
      } else {
        setTestOutcome({
          status: 'SUCCESS',
          label: 'Connection verified (Bridge reachable)',
          detail:
            'Save the printer and click Test Print from the dashboard to print a full test receipt through the paired bridge.',
        });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        name: name.trim() || `${manufacturer} ${paperWidth}`,
        manufacturer: modelMatchType === 'UNKNOWN' ? 'Generic' : manufacturer,
        model:
          modelMatchType === 'UNKNOWN'
            ? `Generic ESC/POS ${paperWidth}`
            : modelMatchType === 'UNLISTED'
              ? model.trim() || `Custom ${manufacturer} ${paperWidth}`
              : model,
        modelMatchType,
        connectionType,
        protocol,
        paperWidth,
        location: location.trim() || 'Main Counter',
        assignedRole: assignedRole as 'RECEIPT' | 'KITCHEN' | 'BAR' | 'COUNTER' | 'PACKING' | 'BACKUP',
        assignedPurposes: (assignedPurposes.length > 0
          ? assignedPurposes
          : [assignedRole]) as Array<'RECEIPT' | 'KITCHEN' | 'BAR' | 'COUNTER' | 'PACKING' | 'BACKUP'>,
        isDefault,
        connectionConfig: {
          ...(ipAddress.trim() ? { ipAddress: ipAddress.trim() } : {}),
          ...(port.trim() ? { port: Number(port) || 9100 } : {}),
          ...(serialPort.trim() ? { serialPort: serialPort.trim().toUpperCase() } : {}),
          ...(baudRate.trim() ? { baudRate: Number(baudRate) || 9600 } : {}),
          ...(windowsPrinterName.trim() ? { windowsPrinterName: windowsPrinterName.trim() } : {}),
          ...(usbDeviceName.trim() ? { usbDeviceName: usbDeviceName.trim() } : {}),
          ...(bluetoothDeviceName.trim()
            ? { bluetoothDeviceName: bluetoothDeviceName.trim() }
            : {}),
          printDensity: Math.max(1, Math.min(15, Number(printDensity) || 8)),
        },
        capabilities,
      };

      const res = editingPrinter
        ? await api.updatePrinter(editingPrinter.id, payload)
        : await api.createPrinter(payload);

      if (testOutcome.status === 'SUCCESS' && connectionType !== 'BROWSER') {
        await api
          .updatePrinterConnectionStatus(res.printer.id, {
            connectionStatus: 'CONNECTED',
            verifiedBy: 'BRIDGE_PROBE',
          })
          .catch(() => {});
      }

      showToast(
        editingPrinter ? 'Printer configuration updated.' : 'Printer saved to workspace.',
        'success'
      );
      onSaved(res.printer);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save printer', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingPrinter ? 'Edit Printer Configuration' : 'Add Printer — Connection Wizard'}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Progress Stepper (5 Guided Steps) */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                step === idx
                  ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                  : idx < step
                    ? 'border-[#34C759]/30 bg-[#34C759]/10 text-[#17722F]'
                    : 'border-black/[0.06] bg-[#F5F5F7] text-[#6E6E73]'
              }`}
            >
              {idx + 1}. {label}
            </button>
          ))}
        </div>

        {/* Step 1: Select Connection Type */}
        {step === 0 && (
          <div className="space-y-3">
            <div className="rounded-xl border border-black/[0.06] bg-[#F5F5F7] px-3.5 py-2.5 text-xs text-[#3A3A3C]">
              Detected environment: <span className="font-semibold">{envCaps.osLabel}</span> ·
              Direct USB/Serial hardware from browsers requires the local{' '}
              <span className="font-semibold">Kanak Print Bridge</span> or Browser Print fallback.
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {CONNECTION_TYPES.map((ct) => {
                const selected = connectionType === ct.type;
                return (
                  <button
                    key={ct.type}
                    type="button"
                    onClick={() => {
                      setConnectionType(ct.type);
                      if (ct.type === 'BROWSER') setProtocol('BROWSER');
                      else if (ct.type === 'WINDOWS_DRIVER') setProtocol('WINDOWS_DRIVER');
                      else if (protocol === 'BROWSER') setProtocol('ESC_POS');
                    }}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      selected
                        ? 'border-[#0071E3] bg-[#0071E3]/[0.04]'
                        : 'border-black/[0.08] bg-white hover:border-black/20'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        selected ? 'bg-[#0071E3] text-white' : 'bg-[#F5F5F7] text-[#3A3A3C]'
                      }`}
                    >
                      <ConnectionIcon type={ct.type} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13px] font-semibold text-[#1D1D1F]">{ct.label}</span>
                        {ct.requiresBridge && (
                          <span className="rounded-full bg-[#FF9500]/12 px-2 py-0.5 text-[10px] font-semibold text-[#9A5300]">
                            Bridge
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-[#6E6E73]">
                        {ct.plainDescription}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 2: Detect or Configure Printer */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="rounded-xl border border-black/[0.07] bg-[#F5F5F7] p-3.5 text-xs text-[#3A3A3C]">
              <div className="font-semibold text-[#1D1D1F]">
                Platform reality for {selectedConnInfo.label}
              </div>
              <div className="mt-1 space-y-0.5 text-[#6E6E73]">
                <div>• Desktop: {selectedConnInfo.desktopSupport}</div>
                <div>• Android: {selectedConnInfo.androidSupport}</div>
                <div>• iPadOS: {selectedConnInfo.ipadSupport}</div>
              </div>
            </div>

            {connectionType !== 'BROWSER' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.08] bg-white p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[#1D1D1F]">
                    Detect via Kanak Print Bridge
                  </div>
                  <div className="text-[11.5px] text-[#6E6E73]">
                    Scans installed Windows printers and COM ports when the bridge is running locally.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDiscoverLocal}
                  disabled={discoveryLoading}
                  className="apple-btn-secondary min-h-9 px-3.5 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${discoveryLoading ? 'animate-spin' : ''}`} />
                  {discoveryLoading ? 'Scanning...' : 'Scan Local Printers'}
                </button>
              </div>
            )}

            {discoveryResult &&
              (discoveryResult.windowsPrinters.length > 0 ||
                discoveryResult.serialPorts.length > 0) && (
                <div className="space-y-2 rounded-xl border border-[#34C759]/30 bg-[#34C759]/[0.06] p-3.5">
                  <div className="text-xs font-semibold text-[#17722F]">
                    Detected Devices (click to select)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {discoveryResult.windowsPrinters.map((wp) => (
                      <button
                        key={wp.name}
                        type="button"
                        onClick={() => {
                          setWindowsPrinterName(wp.name);
                          setUsbDeviceName(wp.name);
                          if (!name.trim()) setName(wp.name);
                        }}
                        className="rounded-lg border border-black/10 bg-white px-2.5 py-1 text-xs font-medium text-[#1D1D1F] hover:border-[#0071E3]"
                      >
                        {wp.name} ({wp.portName || 'Windows'})
                      </button>
                    ))}
                    {discoveryResult.serialPorts.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSerialPort(sp)}
                        className="rounded-lg border border-black/10 bg-white px-2.5 py-1 font-mono-receipt text-xs font-medium text-[#1D1D1F] hover:border-[#0071E3]"
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Printer Display Name <span className="text-[#FF3B30]">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Main Counter Printer, Hot Kitchen"
                  className="apple-input"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                  Location / Station
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Main Counter, Kitchen Pass, Bar"
                  className="apple-input"
                />
              </div>

              {(connectionType === 'LAN' || connectionType === 'WIFI') && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                      Local IP Address
                    </label>
                    <input
                      type="text"
                      value={ipAddress}
                      onChange={(e) => setIpAddress(e.target.value)}
                      placeholder="192.168.1.50"
                      className="apple-input font-mono-receipt"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                      TCP Port
                    </label>
                    <input
                      type="text"
                      value={port}
                      onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))}
                      placeholder="9100"
                      className="apple-input font-mono-receipt"
                    />
                  </div>
                </>
              )}

              {(connectionType === 'USB' || connectionType === 'WINDOWS_DRIVER') && (
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Windows Printer Queue Name
                  </label>
                  <input
                    type="text"
                    value={windowsPrinterName || usbDeviceName}
                    onChange={(e) => {
                      setWindowsPrinterName(e.target.value);
                      setUsbDeviceName(e.target.value);
                    }}
                    placeholder="e.g. EPSON TM-T82 Receipt"
                    className="apple-input"
                  />
                </div>
              )}

              {connectionType === 'SERIAL' && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                      Serial / COM Port
                    </label>
                    <input
                      type="text"
                      value={serialPort}
                      onChange={(e) => setSerialPort(e.target.value.toUpperCase())}
                      placeholder="COM3"
                      className="apple-input font-mono-receipt uppercase"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                      Baud Rate
                    </label>
                    <select
                      value={baudRate}
                      onChange={(e) => setBaudRate(e.target.value)}
                      className="apple-input font-mono-receipt"
                    >
                      <option value="9600">9600</option>
                      <option value="19200">19200</option>
                      <option value="38400">38400</option>
                      <option value="115200">115200</option>
                    </select>
                  </div>
                </>
              )}

              {connectionType === 'BLUETOOTH' && (
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]">
                    Bluetooth Printer Name / Paired Windows Queue
                  </label>
                  <input
                    type="text"
                    value={bluetoothDeviceName}
                    onChange={(e) => {
                      setBluetoothDeviceName(e.target.value);
                      setWindowsPrinterName(e.target.value);
                    }}
                    placeholder="e.g. Rugtek BT-58 / Everycom EC-58"
                    className="apple-input"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 3: Printer Configuration (Brand, Model, Paper Width, Command Language, Capabilities) */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { value: 'LISTED', label: 'Select from catalog' },
                { value: 'UNLISTED', label: 'Enter custom model' },
                { value: 'UNKNOWN', label: 'Generic ESC/POS fallback' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    const nextType = opt.value as PrinterModelMatchType;
                    setModelMatchType(nextType);
                    if (nextType === 'UNKNOWN') {
                      setManufacturer('Generic');
                      setModel(`Generic ESC/POS ${paperWidth}`);
                    }
                  }}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    modelMatchType === opt.value
                      ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                      : 'border-black/[0.08] bg-white text-[#3A3A3C]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {modelMatchType === 'LISTED' && (
              <>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
                    <input
                      type="text"
                      value={modelQuery}
                      onChange={(e) => setModelQuery(e.target.value)}
                      placeholder="Search brand or model (e.g. TM-T82, RP 3200, Rugtek)"
                      className="apple-input pl-9"
                    />
                  </div>
                  <select
                    value={brandFilter}
                    onChange={(e) => setBrandFilter(e.target.value)}
                    className="apple-input sm:w-44"
                  >
                    <option value="ALL">All Manufacturers</option>
                    {PRINTER_MANUFACTURERS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  {filteredModels.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => applyModelSelection(entry.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        selectedCatalogId === entry.id || model === entry.model
                          ? 'border-[#0071E3] bg-[#0071E3]/[0.05]'
                          : 'border-black/[0.07] bg-white hover:border-black/20'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[#1D1D1F]">{entry.model}</span>
                        <span className="ml-2 text-[#6E6E73]">
                          {entry.manufacturer} · {entry.paperWidths.join(' / ')}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] font-semibold text-[#9A5300]">
                        {entry.defaultProtocol}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {modelMatchType === 'UNLISTED' && (
              <div className="grid gap-3 rounded-xl border border-black/[0.08] bg-[#F5F5F7] p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#3A3A3C]">
                    Manufacturer
                  </label>
                  <select
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    className="apple-input"
                  >
                    {PRINTER_MANUFACTURERS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#3A3A3C]">
                    Model Name
                  </label>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="Enter exact model"
                    className="apple-input"
                  />
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#3A3A3C]">
                  Paper Width
                </label>
                <AppleSegmented
                  value={paperWidth}
                  onChange={setPaperWidth}
                  fullWidth
                  options={[
                    { value: '58mm', label: '58mm' },
                    { value: '80mm', label: '80mm' },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#3A3A3C]">
                  Command Language
                </label>
                <select
                  value={protocol}
                  onChange={(e) => {
                    const nextP = e.target.value as PrinterProtocolType;
                    setProtocol(nextP);
                    setCapabilities(getDefaultCapabilitiesForProtocol(nextP, paperWidth));
                  }}
                  className="apple-input"
                >
                  <option value="ESC_POS">ESC/POS</option>
                  <option value="STAR_PRNT">StarPRNT</option>
                  <option value="WINDOWS_DRIVER">Windows Driver</option>
                  <option value="BROWSER">Browser Print</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#3A3A3C]">
                  Encoding &amp; Density
                </label>
                <div className="flex gap-2">
                  <select
                    value={capabilities.characterEncoding}
                    onChange={(e) =>
                      setCapabilities((prev) => ({ ...prev, characterEncoding: e.target.value }))
                    }
                    className="apple-input flex-1 text-xs"
                  >
                    <option value="CP437">CP437</option>
                    <option value="CP858">CP858</option>
                    <option value="UTF-8">UTF-8</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={printDensity}
                    onChange={(e) => setPrintDensity(e.target.value)}
                    title="Print density (1-15)"
                    className="apple-input w-16 text-center text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {(
                [
                  ['supportsCut', 'Auto Cutter'],
                  ['supportsCashDrawer', 'Cash Drawer Kick'],
                  ['supportsQrCode', 'QR Code'],
                  ['supportsBarcode', 'Barcode'],
                  ['supportsImage', 'Bitmap Logo'],
                  ['supportsBold', 'Bold / Emph.'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-black/[0.08] px-2.5 py-2"
                >
                  <span className="text-[#3A3A3C]">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(capabilities[key])}
                    onChange={(e) =>
                      setCapabilities((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                    className="accent-[#0071E3]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Step 4: Assign Printer Purpose */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#3A3A3C]">
                Select one or more print workflows for this printer
              </div>
              {PURPOSE_OPTIONS.map((opt) => {
                const checked = assignedPurposes.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                      checked
                        ? 'border-[#0071E3] bg-[#0071E3]/[0.04]'
                        : 'border-black/[0.08] bg-white'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#1D1D1F]">{opt.label}</div>
                      <div className="text-[11px] text-[#6E6E73]">{opt.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? Array.from(new Set([...assignedPurposes, opt.id]))
                          : assignedPurposes.filter((x) => x !== opt.id);
                        const finalList = next.length > 0 ? next : [opt.id];
                        setAssignedPurposes(finalList);
                        if (!finalList.includes(assignedRole)) {
                          setAssignedRole(finalList[0] as PrinterRoleType);
                        }
                      }}
                      className="mt-1 h-4 w-4 accent-[#0071E3]"
                    />
                  </label>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#3A3A3C]">
                  Primary Assigned Role
                </label>
                <select
                  value={assignedRole}
                  onChange={(e) => {
                    const role = e.target.value as PrinterRoleType;
                    setAssignedRole(role);
                    if (!assignedPurposes.includes(role)) {
                      setAssignedPurposes((prev) => [...prev, role]);
                    }
                  }}
                  className="apple-input"
                >
                  <option value="RECEIPT">Customer Receipts</option>
                  <option value="KITCHEN">Kitchen Order Tickets (KOT)</option>
                  <option value="BAR">Bar / Beverage Tickets</option>
                  <option value="PACKING">Packing Slips</option>
                  <option value="COUNTER">Counter</option>
                  <option value="BACKUP">Backup</option>
                </select>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 py-2.5">
                <div className="text-xs">
                  <div className="font-semibold text-[#1D1D1F]">Default for Role</div>
                  <div className="text-[11px] text-[#6E6E73]">Use first in routing</div>
                </div>
                <AppleSwitch checked={isDefault} onChange={setIsDefault} label="Set default" />
              </div>
            </div>
          </div>
        )}

        {/* Step 5: Test & Confirm */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="rounded-xl border border-black/[0.08] bg-[#F5F5F7] p-4 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Printer Name &amp; Location</span>
                <span className="font-semibold text-[#1D1D1F]">
                  {name.trim() || `${manufacturer} ${paperWidth}`} · {location}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Hardware &amp; Command Language</span>
                <span className="font-semibold text-[#1D1D1F]">
                  {manufacturer} {model} ({protocol} · {paperWidth})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Purposes</span>
                <span className="font-semibold text-[#1D1D1F]">
                  {assignedPurposes.join(', ')} {isDefault ? `(Default ${assignedRole})` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E73]">Verification Status</span>
                <span className="font-semibold text-[#1D1D1F]">
                  {connectionType === 'BROWSER' || testOutcome.status === 'SUCCESS'
                    ? 'Verified Ready'
                    : 'Requires Hardware Test Verification'}
                </span>
              </div>
            </div>

            <div
              className={`flex items-start gap-3 rounded-xl border p-4 text-xs ${
                testOutcome.status === 'SUCCESS'
                  ? 'border-[#34C759]/35 bg-[#34C759]/10 text-[#17722F]'
                  : testOutcome.status === 'IDLE'
                    ? 'border-black/[0.08] bg-[#F5F5F7] text-[#3A3A3C]'
                    : 'border-[#FF3B30]/25 bg-[#FF3B30]/[0.08] text-[#C41E15]'
              }`}
            >
              {testOutcome.status === 'SUCCESS' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                <div className="font-semibold">{testOutcome.label}</div>
                <div className="mt-0.5 leading-relaxed">{testOutcome.detail}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRunWizardTest}
                disabled={testing}
                className="apple-btn-secondary flex-1"
              >
                <Printer className="h-4 w-4" />
                {testing ? 'Verifying...' : 'Run Connection Test & Verify'}
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="apple-btn-secondary"
              >
                Reconfigure Connection
              </button>
            </div>
          </div>
        )}

        {/* Footer Buttons */}
        <div className="flex items-center justify-between border-t border-black/[0.06] pt-4">
          <button
            type="button"
            onClick={() => (step > 0 ? setStep(step - 1) : onClose())}
            className="apple-btn-secondary"
          >
            <ArrowLeft className="h-4 w-4" />
            {step > 0 ? 'Previous' : 'Cancel'}
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              className="apple-btn-primary"
            >
              <span>Next: {STEPS[step + 1]}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="apple-btn-primary"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving ? 'Saving Printer...' : editingPrinter ? 'Update Printer' : 'Save Printer'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
