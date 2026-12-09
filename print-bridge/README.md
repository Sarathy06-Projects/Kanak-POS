# Kanak Print Bridge (`kanak-print-bridge`)

Lightweight local connectivity utility for **KANAK POS** (`https://kanakpos.resonance.org.in/`).
Kanak Print Bridge allows a browser-based KANAK POS workspace to print silently to thermal printers connected via **USB**, **Windows Printer Drivers**, **LAN / Ethernet**, **Wi-Fi**, and **Serial / COM ports** — without replacing KANAK POS with a separate desktop application.

## Requirements
- Windows 10 / 11 billing computer (modular adapters also allow future macOS / Linux support)
- Node.js 20 or newer (`node -v`)

## Setup & Pairing

1. Open **Printer → Add / Manage Print Bridge** inside KANAK POS and click **Generate Pairing Code** (valid for 10 minutes).
2. On the shop's billing computer, run:

```bash
cd print-bridge
node src/cli.mjs pair --api https://kanakpos.resonance.org.in --code KNK-BRG-XXXX
```

3. Start the bridge:

```bash
npm start
```

The bridge binds strictly to `http://127.0.0.1:17420` (never exposed publicly) and uses your restaurant's scoped Bearer token (`bridgeToken`) to poll queued jobs and report real hardware ACKs (`PRINTED`, `FAILED`, or `UNKNOWN`).

## Supported Transports
- **Ethernet / LAN & Wi-Fi**: Direct RFC1918 TCP socket (port `9100` by default). Blocks non-local / cloud metadata IPs.
- **USB & Windows Driver**: Spools jobs via installed Windows printer queue (`Out-Printer`) using safe argument passing (no shell string concatenation).
- **Serial / COM**: Writes raw ESC/POS bytes to configured `COMx` ports.
- **Offline Queue**: Stores pending cloud acknowledgements in `data/offline-queue.json` when internet drops temporarily and flushes them upon reconnection.
