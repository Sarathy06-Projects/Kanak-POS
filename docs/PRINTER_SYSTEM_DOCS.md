# KANAK POS — Printer Management, Bridge & Compatibility Documentation

## 1. Architecture Summary
KANAK POS remains a web application while supporting real thermal receipt printing across PCs, Android tablets, and iPads via a modular adapter architecture:

1. **Web Application UI & Engine (`src/lib/print-engine.ts`, `server/lib/escpos-engine.ts`)**:
   - Printer registry, Add Printer 6-step wizard, Printer Overview (live DB stats), General/Receipt/Advanced settings, Print History filters & safe retries, and Billing integration.
2. **Protocol Abstraction Layer (`server/lib/escpos-engine.ts`)**:
   - Separates protocol (`ESC_POS`, `STAR_PRNT`, `WINDOWS_DRIVER`, `BROWSER`) from transport (`USB`, `LAN`, `WIFI`, `SERIAL`, `BLUETOOTH`, `WINDOWS_DRIVER`, `BROWSER`).
   - Enforces printer capability profiles (never emits `GS V` cut or `GS ( k` QR commands if disabled/unsupported) and flags Tamil/Indic scripts for raster/driver fallback on legacy `CP437` thermal ROMs.
3. **Kanak Print Bridge (`print-bridge/`)**:
   - Optional local connectivity utility for Windows billing PCs bound strictly to `http://127.0.0.1:17420`, paired via short-lived 10-minute codes (`KNK-BRG-*`) exchanged once for a SHA-256-hashed scoped Bearer token.
4. **Browser Print Fallback (`window.print()`)**:
   - Always available without bridge installation on Desktop, Android, and iPadOS (manual OS dialog confirmation required).

---

## 2. Device & Browser Compatibility Matrix (Honest Support Status)

All listed models in `PRINTER_COMPATIBILITY_REGISTRY` carry `CANDIDATE_UNVERIFIED` status until physically tested via Test Print on your hardware.

| Connection Type | Windows Desktop Browser | Android Tablet Browser | iPadOS Safari | Hardware Notes |
| --- | --- | --- | --- | --- |
| **USB** | Via Kanak Print Bridge (`localhost:17420`) or Windows Driver Browser fallback | Not directly accessible from web browsers; route via shop Windows Bridge over LAN/cloud queue | Not supported in Safari; route via shop Windows Bridge or AirPrint fallback | Requires local driver/bridge for silent printing |
| **Ethernet / LAN** | Direct via local Bridge or Cloud-queued Bridge (port `9100`) | Works via Cloud-queued Windows Print Bridge on same LAN | Works via Cloud-queued Windows Print Bridge on same LAN | RFC1918 local IPs only (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`) |
| **Wi-Fi** | Direct via local Bridge or Cloud-queued Bridge | Works via Cloud-queued Windows Print Bridge on same Wi-Fi | Works via Cloud-queued Windows Print Bridge on same Wi-Fi | Assign a static router IP to the printer |
| **Windows Driver** | Silent via Kanak Print Bridge or Browser OS dialog fallback | N/A | N/A | Uses installed Windows printer queue safely via `Out-Printer` |
| **Serial / COM** | Via Kanak Print Bridge (`COMx`) or WebSerial (Chromium HTTPS) | Unsupported in mobile Chrome | Unsupported in Safari | Confirm baud rate (`9600` or `115200`) |
| **Bluetooth** | Paired Windows COM/Driver via Bridge or Browser fallback | Classic SPP requires Android OS print service / Bridge | iPad Safari blocks Web Bluetooth; use AirPrint or LAN printer | Web Bluetooth only covers BLE GATT peripherals |
| **Browser Print** | Supported everywhere (OS dialog) | Supported via Android Print Service | Supported via iPadOS AirPrint | Manual print confirmation required |

---

## 3. Troubleshooting Reference

- **Printer not detected**: Verify power/cable, check Windows *Printers & Scanners*, ensure the bridge is running (`npm start` inside `print-bridge/`), or use Manual Setup in Step 2 of the wizard.
- **Printer disconnected**: Check static IP / USB port, click **Reconnect Check** and run a fresh **Test Print**.
- **Print bridge unavailable**: Run `node src/cli.mjs pair --api https://kanakpos.resonance.org.in --code <CODE>` then `npm start` inside `print-bridge/`.
- **Incorrect Tamil / regional characters**: Standard `CP437`/`CP858` ESC/POS codepages do not include Tamil glyphs. Use **Windows Driver** or **Browser Print Fallback** so the OS renders Tamil fonts cleanly.
- **Paper size clipped or overflowing**: Match Kanak's `58mm` / `80mm` setting to the physical roll loaded in the printer.
