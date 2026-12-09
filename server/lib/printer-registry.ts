export type PrinterConnectionType =
  | 'USB'
  | 'BLUETOOTH'
  | 'LAN'
  | 'WIFI'
  | 'SERIAL'
  | 'WINDOWS_DRIVER'
  | 'BROWSER';

export type PrinterProtocolType =
  | 'ESC_POS'
  | 'STAR_PRNT'
  | 'WINDOWS_DRIVER'
  | 'BROWSER';

export type PrinterRoleType = 'RECEIPT' | 'KITCHEN' | 'BAR' | 'COUNTER' | 'BACKUP';
export type PrinterModelMatchType = 'LISTED' | 'UNLISTED' | 'UNKNOWN';
export type PrinterVerificationStatus = 'CANDIDATE_UNVERIFIED' | 'VERIFIED';

export interface PrinterCapabilitiesProfile {
  characterEncoding: string;
  supportsAlignment: boolean;
  supportsBold: boolean;
  supportsFontSize: boolean;
  supportsImage: boolean;
  supportsQrCode: boolean;
  supportsBarcode: boolean;
  supportsCut: boolean;
  supportsCashDrawer: boolean;
  supportsDensity: boolean;
  supportsSpeed: boolean;
}

export interface ConnectionTypeInfo {
  type: PrinterConnectionType;
  label: string;
  shortLabel: string;
  plainDescription: string;
  requiresBridge: boolean;
  bridgeOptional: boolean;
  desktopSupport: string;
  androidSupport: string;
  ipadSupport: string;
}

export const CONNECTION_TYPES: readonly ConnectionTypeInfo[] = [
  {
    type: 'USB',
    label: 'USB Cable Printer',
    shortLabel: 'USB',
    plainDescription:
      'Plugged directly into your billing Windows PC via USB. Uses the Kanak Print Bridge (or Windows printer driver) for silent thermal printing.',
    requiresBridge: true,
    bridgeOptional: false,
    desktopSupport: 'Supported via Kanak Print Bridge on Windows PC (recommended) or Browser fallback.',
    androidSupport: 'Direct USB from web browsers is restricted on most tablets; use LAN/Wi-Fi or OS print.',
    ipadSupport: 'iPad Safari cannot access raw USB thermal printers directly; use LAN/Wi-Fi or AirPrint fallback.',
  },
  {
    type: 'LAN',
    label: 'Ethernet / LAN Network Printer',
    shortLabel: 'Ethernet / LAN',
    plainDescription:
      'Connected to your shop router with a network cable and a fixed local IP (typically port 9100). Ideal for counter + kitchen sharing across PCs, Android tablets, and iPads.',
    requiresBridge: true,
    bridgeOptional: false,
    desktopSupport: 'Supported via Kanak Print Bridge on your local network (TCP port 9100).',
    androidSupport: 'Works from Android browsers when a local Kanak Print Bridge on the shop LAN is paired.',
    ipadSupport: 'Works from iPad Safari when a local Kanak Print Bridge on the shop LAN is paired.',
  },
  {
    type: 'WIFI',
    label: 'Wi-Fi Thermal Printer',
    shortLabel: 'Wi-Fi',
    plainDescription:
      'Connected wirelessly to the same shop Wi-Fi router with a static IP address (typically port 9100). Shares seamlessly with tablets.',
    requiresBridge: true,
    bridgeOptional: false,
    desktopSupport: 'Supported via Kanak Print Bridge over local Wi-Fi network.',
    androidSupport: 'Supported when routed through paired local Kanak Print Bridge on the same Wi-Fi LAN.',
    ipadSupport: 'Supported when routed through paired local Kanak Print Bridge on the same Wi-Fi LAN.',
  },
  {
    type: 'WINDOWS_DRIVER',
    label: 'Windows-Installed Printer / System Driver',
    shortLabel: 'Windows Driver',
    plainDescription:
      'Uses the manufacturer driver already installed in Windows Printers & Scanners. Works with almost any USB/LAN printer via Kanak Print Bridge or Browser Print dialog.',
    requiresBridge: false,
    bridgeOptional: true,
    desktopSupport: 'Silent printing via Kanak Print Bridge on Windows, or Browser Print dialog fallback without installing bridge.',
    androidSupport: 'Not applicable (Windows-specific). Use Browser OS Print fallback.',
    ipadSupport: 'Not applicable (Windows-specific). Use AirPrint / OS Print fallback.',
  },
  {
    type: 'SERIAL',
    label: 'Serial / COM Port Printer',
    shortLabel: 'Serial / COM',
    plainDescription:
      'Older RS-232 serial or USB-to-COM virtual serial thermal printers (COM1, COM3, etc.). Configure baud rate (usually 9600 or 115200).',
    requiresBridge: true,
    bridgeOptional: true,
    desktopSupport: 'Supported via Kanak Print Bridge on Windows or Web Serial API in Chromium desktop browsers (HTTPS).',
    androidSupport: 'Web Serial is not supported on mobile Chrome; use Kanak Print Bridge or Browser fallback.',
    ipadSupport: 'Unsupported in iOS/iPadOS Safari.',
  },
  {
    type: 'BLUETOOTH',
    label: 'Bluetooth Thermal Printer',
    shortLabel: 'Bluetooth',
    plainDescription:
      'Portable 58mm/80mm Bluetooth printers. Best paired as an OS virtual COM/printer driver in Windows or used via OS Print fallback on tablets.',
    requiresBridge: false,
    bridgeOptional: true,
    desktopSupport: 'When paired in Windows as a COM port or Windows Printer, prints via Kanak Print Bridge; raw Web Bluetooth requires printer GATT UUID support.',
    androidSupport: 'Chrome Android Web Bluetooth only works for BLE printers; classic SPP Bluetooth printers require OS Print fallback or paired Windows bridge.',
    ipadSupport: 'iPad Safari does NOT support Web Bluetooth; use OS/AirPrint fallback or a LAN printer.',
  },
  {
    type: 'BROWSER',
    label: 'Browser Print Fallback (OS Print Dialog)',
    shortLabel: 'Browser Print',
    plainDescription:
      'Universal fallback using your browser and operating system print dialog. Works on every PC, Mac, Android tablet, and iPad with manual print confirmation.',
    requiresBridge: false,
    bridgeOptional: true,
    desktopSupport: 'Supported everywhere (requires clicking Print in the OS dialog).',
    androidSupport: 'Supported via Android Print Service / Bluetooth print helper apps.',
    ipadSupport: 'Supported via iPadOS AirPrint / Print dialog.',
  },
];

export const PRINTER_MANUFACTURERS = [
  'Epson',
  'TVS Electronics',
  'Posiflex',
  'Xprinter',
  'Rongta',
  'Gprinter',
  'Rugtek',
  'Retsol',
  'Bixolon',
  'Star Micronics',
  'Citizen',
  'HPRT',
  'ATPos',
  'Everycom',
  'Generic',
] as const;

export interface PrinterModelCatalogEntry {
  id: string;
  manufacturer: (typeof PRINTER_MANUFACTURERS)[number];
  model: string;
  seriesLabel: string;
  paperWidths: Array<'58mm' | '80mm'>;
  recommendedConnections: PrinterConnectionType[];
  supportedProtocols: PrinterProtocolType[];
  defaultProtocol: PrinterProtocolType;
  defaultPort?: number;
  defaultCapabilities: PrinterCapabilitiesProfile;
  verificationStatus: PrinterVerificationStatus;
  notes: string;
}

const DEFAULT_80MM_ESC_POS_CAPS: PrinterCapabilitiesProfile = {
  characterEncoding: 'CP437',
  supportsAlignment: true,
  supportsBold: true,
  supportsFontSize: true,
  supportsImage: true,
  supportsQrCode: true,
  supportsBarcode: true,
  supportsCut: true,
  supportsCashDrawer: true,
  supportsDensity: false,
  supportsSpeed: false,
};

const DEFAULT_58MM_ESC_POS_CAPS: PrinterCapabilitiesProfile = {
  characterEncoding: 'CP437',
  supportsAlignment: true,
  supportsBold: true,
  supportsFontSize: true,
  supportsImage: true,
  supportsQrCode: true,
  supportsBarcode: true,
  supportsCut: false,
  supportsCashDrawer: false,
  supportsDensity: false,
  supportsSpeed: false,
};

export const PRINTER_COMPATIBILITY_REGISTRY: readonly PrinterModelCatalogEntry[] = [
  {
    id: 'epson-tm-t82',
    manufacturer: 'Epson',
    model: 'Epson TM-T82 series',
    seriesLabel: 'TM-T82 / TM-T82II / TM-T82III / TM-T82X',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Candidate Indian counter workhorse. Verify physical test print after setup.',
  },
  {
    id: 'epson-tm-t20',
    manufacturer: 'Epson',
    model: 'Epson TM-T20 series',
    seriesLabel: 'TM-T20 / TM-T20II / TM-T20III',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Compatibility candidate using standard Epson ESC/POS.',
  },
  {
    id: 'epson-tm-t88',
    manufacturer: 'Epson',
    model: 'Epson TM-T88 series',
    seriesLabel: 'TM-T88V / TM-T88VI / TM-T88VII',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'WIFI', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: { ...DEFAULT_80MM_ESC_POS_CAPS, supportsDensity: true, supportsSpeed: true },
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'High-speed kitchen/counter candidate. Verify cut and QR output via Test Print.',
  },
  {
    id: 'tvs-rp-3160',
    manufacturer: 'TVS Electronics',
    model: 'TVS RP 3160',
    seriesLabel: 'RP 3160 Star / RP 3160 Gold',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Popular Indian restaurant counter candidate. Requires physical verification.',
  },
  {
    id: 'tvs-rp-3200',
    manufacturer: 'TVS Electronics',
    model: 'TVS RP 3200 series',
    seriesLabel: 'RP 3200 Star / RP 3200 Plus',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'WIFI', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Candidate 80mm thermal series. Confirm LAN IP / USB driver with Test Print.',
  },
  {
    id: 'tvs-rp-3220',
    manufacturer: 'TVS Electronics',
    model: 'TVS RP 3220',
    seriesLabel: 'RP 3220 Star / RP 3230',
    paperWidths: ['80mm'],
    recommendedConnections: ['USB', 'LAN', 'BLUETOOTH', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Compatibility candidate. Verify auto-cutter and Tamil raster fallback on device.',
  },
  {
    id: 'rugtek-rp-80',
    manufacturer: 'Rugtek',
    model: 'Rugtek RP 80 series',
    seriesLabel: 'RP80-USE / RP80-VI',
    paperWidths: ['80mm'],
    recommendedConnections: ['USB', 'LAN', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Candidate 80mm thermal printer for Indian retail & dining.',
  },
  {
    id: 'rugtek-rp-82',
    manufacturer: 'Rugtek',
    model: 'Rugtek RP 82 series',
    seriesLabel: 'RP82-USE / RP82-UB',
    paperWidths: ['80mm'],
    recommendedConnections: ['USB', 'LAN', 'BLUETOOTH', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Candidate USB/Ethernet/Bluetooth model. Test Print required.',
  },
  {
    id: 'xprinter-xp-q200',
    manufacturer: 'Xprinter',
    model: 'Xprinter XP-Q200 / XP-80T series',
    seriesLabel: 'XP-Q200 / XP-Q800 / XP-80T',
    paperWidths: ['80mm'],
    recommendedConnections: ['USB', 'LAN', 'WIFI', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Candidate ESC/POS printer; some firmware variants have limited QR support.',
  },
  {
    id: 'xprinter-xp-58iih',
    manufacturer: 'Xprinter',
    model: 'Xprinter XP-58IIH / XP-58 series',
    seriesLabel: 'XP-58IIH / XP-58IIL',
    paperWidths: ['58mm'],
    recommendedConnections: ['USB', 'BLUETOOTH', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultCapabilities: { ...DEFAULT_58MM_ESC_POS_CAPS, supportsQrCode: false },
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Compact 58mm manual-tear candidate without auto-cutter.',
  },
  {
    id: 'retsol-rtp-80',
    manufacturer: 'Retsol',
    model: 'Retsol RTP-80 / RTP-82 series',
    seriesLabel: 'RTP-80 / RTP-82 / TP-806',
    paperWidths: ['80mm'],
    recommendedConnections: ['USB', 'LAN', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Candidate 80mm thermal printer.',
  },
  {
    id: 'posiflex-aura-6900',
    manufacturer: 'Posiflex',
    model: 'Posiflex PP-6900 / AURA-6900 series',
    seriesLabel: 'PP-6900 / AURA-6900U / AURA-6906',
    paperWidths: ['80mm'],
    recommendedConnections: ['USB', 'LAN', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'POS terminal thermal printer candidate.',
  },
  {
    id: 'bixolon-srp-330ii',
    manufacturer: 'Bixolon',
    model: 'Bixolon SRP-330II / SRP-350III',
    seriesLabel: 'SRP-330II / SRP-350III / SRP-E300',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Bixolon BXL/POS (ESC/POS compatible) candidate.',
  },
  {
    id: 'star-tsp100',
    manufacturer: 'Star Micronics',
    model: 'Star Micronics TSP100 / TSP650II',
    seriesLabel: 'TSP143III / TSP654II',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'WIFI', 'BLUETOOTH', 'WINDOWS_DRIVER'],
    supportedProtocols: ['STAR_PRNT', 'ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'STAR_PRNT',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'StarPRNT candidate; some TSP100 models require Star Line/StarPRNT mode or Windows driver.',
  },
  {
    id: 'citizen-ct-s310ii',
    manufacturer: 'Citizen',
    model: 'Citizen CT-S310II / CT-S651',
    seriesLabel: 'CT-S310II / CT-S601 / CT-S651',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Citizen thermal ESC/POS candidate.',
  },
  {
    id: 'hprt-tp808',
    manufacturer: 'HPRT',
    model: 'HPRT TP808 / TP805 series',
    seriesLabel: 'TP808 / TP805 / PPT2',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'WIFI', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Candidate 80mm thermal series.',
  },
  {
    id: 'atpos-at801',
    manufacturer: 'ATPos',
    model: 'ATPos AT-801 / AT-802 series',
    seriesLabel: 'AT-801 / AT-802',
    paperWidths: ['80mm'],
    recommendedConnections: ['USB', 'LAN', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Candidate 80mm thermal series.',
  },
  {
    id: 'everycom-ec80',
    manufacturer: 'Everycom',
    model: 'Everycom EC-80 / EC-58 series',
    seriesLabel: 'EC-80 / EC-58 / EC-58B',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'BLUETOOTH', 'LAN', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_58MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Budget USB/Bluetooth candidate. Confirm 58mm vs 80mm roll width during Test Print.',
  },
  {
    id: 'rongta-rp326',
    manufacturer: 'Rongta',
    model: 'Rongta RP326 / RP80 / ACE V1',
    seriesLabel: 'RP326-USE / RP80VI / ACE V1',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'WIFI', 'SERIAL', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Rongta ESC/POS thermal series candidate. Verify cut and QR output via physical Test Print.',
  },
  {
    id: 'gprinter-gp-l80160',
    manufacturer: 'Gprinter',
    model: 'Gprinter GP-L80160 / GP-58130IV',
    seriesLabel: 'GP-L80160 / GP-U80300 / GP-58130IV',
    paperWidths: ['80mm', '58mm'],
    recommendedConnections: ['USB', 'LAN', 'BLUETOOTH', 'WINDOWS_DRIVER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: DEFAULT_80MM_ESC_POS_CAPS,
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Gprinter ESC/POS thermal candidate. Confirm 58mm vs 80mm firmware behavior.',
  },
  {
    id: 'generic-escpos-80',
    manufacturer: 'Generic',
    model: 'Generic ESC/POS 80mm',
    seriesLabel: 'Universal 80mm ESC/POS Profile',
    paperWidths: ['80mm'],
    recommendedConnections: ['USB', 'LAN', 'WIFI', 'SERIAL', 'WINDOWS_DRIVER', 'BROWSER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultPort: 9100,
    defaultCapabilities: {
      ...DEFAULT_80MM_ESC_POS_CAPS,
      supportsQrCode: false,
      supportsCashDrawer: false,
    },
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Safe generic ESC/POS profile for unlisted or unknown thermal printers.',
  },
  {
    id: 'generic-escpos-58',
    manufacturer: 'Generic',
    model: 'Generic ESC/POS 58mm',
    seriesLabel: 'Universal 58mm ESC/POS Profile',
    paperWidths: ['58mm'],
    recommendedConnections: ['USB', 'BLUETOOTH', 'SERIAL', 'WINDOWS_DRIVER', 'BROWSER'],
    supportedProtocols: ['ESC_POS', 'WINDOWS_DRIVER', 'BROWSER'],
    defaultProtocol: 'ESC_POS',
    defaultCapabilities: {
      ...DEFAULT_58MM_ESC_POS_CAPS,
      supportsQrCode: false,
    },
    verificationStatus: 'CANDIDATE_UNVERIFIED',
    notes: 'Safe generic 58mm ESC/POS profile without auto-cutter assumptions.',
  },
];

export function getDefaultCapabilitiesForProtocol(
  protocol: PrinterProtocolType,
  paperWidth: '58mm' | '80mm'
): PrinterCapabilitiesProfile {
  if (protocol === 'BROWSER' || protocol === 'WINDOWS_DRIVER') {
    return {
      characterEncoding: 'UTF-8',
      supportsAlignment: true,
      supportsBold: true,
      supportsFontSize: true,
      supportsImage: true,
      supportsQrCode: true,
      supportsBarcode: true,
      supportsCut: protocol === 'WINDOWS_DRIVER' && paperWidth === '80mm',
      supportsCashDrawer: false,
      supportsDensity: false,
      supportsSpeed: false,
    };
  }
  return paperWidth === '58mm' ? { ...DEFAULT_58MM_ESC_POS_CAPS } : { ...DEFAULT_80MM_ESC_POS_CAPS };
}

export function searchPrinterCatalog(query: string, manufacturer?: string) {
  const q = query.trim().toLowerCase();
  const mfg = manufacturer?.trim().toLowerCase();
  return PRINTER_COMPATIBILITY_REGISTRY.filter((entry) => {
    if (mfg && mfg !== 'all' && entry.manufacturer.toLowerCase() !== mfg) {
      return false;
    }
    if (!q) return true;
    return (
      entry.manufacturer.toLowerCase().includes(q) ||
      entry.model.toLowerCase().includes(q) ||
      entry.seriesLabel.toLowerCase().includes(q)
    );
  });
}
