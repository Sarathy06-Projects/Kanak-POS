import net from 'node:net';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function isSafeLocalLanHost(rawHost) {
  if (!rawHost || typeof rawHost !== 'string') return false;
  const host = rawHost.trim().toLowerCase();
  if (!host || host.includes('://') || host.startsWith('169.254.') || host === '0.0.0.0') {
    return false;
  }
  if (host === '127.0.0.1' || host === 'localhost' || host.endsWith('.local')) {
    return true;
  }
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const octets = m.slice(1).map(Number);
  if (octets.some((o) => o < 0 || o > 255)) return false;
  const [a, b] = octets;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * Discovers installed OS printers & serial ports without shell interpolation.
 */
export async function discoverLocalDevices() {
  const platform = process.platform;
  const result = {
    platform,
    windowsPrinters: [],
    serialPorts: [],
    warnings: [],
  };

  if (platform === 'win32') {
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Get-Printer | Select-Object Name,DriverName,PortName,PrinterStatus | ConvertTo-Json -Compress',
        ],
        { timeout: 6000 }
      );
      const parsed = JSON.parse(stdout.trim() || '[]');
      const list = Array.isArray(parsed) ? parsed : [parsed];
      result.windowsPrinters = list
        .filter((p) => p && p.Name)
        .map((p) => ({
          name: String(p.Name),
          driverName: String(p.DriverName || ''),
          portName: String(p.PortName || ''),
          status: String(p.PrinterStatus || 'Normal'),
        }));
    } catch (err) {
      result.warnings.push(`Could not enumerate Windows printers: ${err.message}`);
    }

    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '[System.IO.Ports.SerialPort]::GetPortNames() | ConvertTo-Json -Compress',
        ],
        { timeout: 4000 }
      );
      const ports = JSON.parse(stdout.trim() || '[]');
      result.serialPorts = Array.isArray(ports) ? ports.map(String) : ports ? [String(ports)] : [];
    } catch {
      // Ignore if .NET serial enumeration unavailable
    }
  } else {
    result.warnings.push('OS printer discovery is currently implemented for Windows.');
  }

  return result;
}

/**
 * Probes TCP reachability for a LAN/Wi-Fi thermal printer.
 */
export function probeTcpPrinter(host, port = 9100, timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (!isSafeLocalLanHost(host)) {
      resolve({
        ok: false,
        errorCode: 'UNSAFE_HOST',
        errorMessage: 'Blocked non-local or invalid IP address.',
      });
      return;
    }

    const socket = new net.Socket();
    let settled = false;

    const finish = (res) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(res);
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish({ ok: true }));
    socket.on('timeout', () =>
      finish({
        ok: false,
        errorCode: 'ETIMEDOUT',
        errorMessage: `Printer at ${host}:${port} did not respond within ${timeoutMs}ms.`,
      })
    );
    socket.on('error', (err) =>
      finish({
        ok: false,
        errorCode: err.code || 'TCP_ERROR',
        errorMessage: `TCP connection to ${host}:${port} failed: ${err.message}`,
      })
    );

    socket.connect(Number(port) || 9100, host);
  });
}

/**
 * Sends raw ESC/POS bytes to a LAN / Wi-Fi printer over TCP socket.
 */
export function printViaTcpSocket(host, port = 9100, buffer, timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (!isSafeLocalLanHost(host)) {
      resolve({
        ok: false,
        adapter: 'BRIDGE_LAN',
        errorCode: 'UNSAFE_HOST',
        errorMessage: 'Printer IP must be on local LAN (RFC1918).',
      });
      return;
    }

    const socket = new net.Socket();
    let settled = false;

    const finish = (res) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(res);
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => {
      socket.write(buffer, (writeErr) => {
        if (writeErr) {
          finish({
            ok: false,
            adapter: 'BRIDGE_LAN',
            errorCode: writeErr.code || 'WRITE_FAILED',
            errorMessage: writeErr.message,
          });
          return;
        }
        socket.end(() => finish({ ok: true, adapter: 'BRIDGE_LAN' }));
      });
    });

    socket.on('timeout', () =>
      finish({
        ok: false,
        adapter: 'BRIDGE_LAN',
        errorCode: 'TIMEOUT_UNKNOWN',
        errorMessage: 'Connection timed out while sending data. Verify printer paper/power before retrying.',
      })
    );

    socket.on('error', (err) =>
      finish({
        ok: false,
        adapter: 'BRIDGE_LAN',
        errorCode: err.code || 'TCP_ERROR',
        errorMessage: err.message,
      })
    );

    socket.connect(Number(port) || 9100, host);
  });
}

/**
 * Prints via an installed Windows printer queue (USB / Windows Driver / Shared USB)
 * using a temporary UTF-8 text spool file piped via PowerShell Out-Printer (strictly argument-escaped, no shell string concat).
 */
export async function printViaWindowsSpooler(printerName, plainLines, copies = 1) {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      adapter: 'BRIDGE_WINDOWS',
      errorCode: 'UNSUPPORTED_OS',
      errorMessage: 'Windows Print Spooler adapter requires Windows.',
    };
  }
  if (!printerName || /[;&|`$<>]/.test(printerName)) {
    return {
      ok: false,
      adapter: 'BRIDGE_WINDOWS',
      errorCode: 'INVALID_PRINTER_NAME',
      errorMessage: 'Missing or invalid Windows printer queue name.',
    };
  }

  const tmpFile = path.join(
    os.tmpdir(),
    `kanak-receipt-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`
  );

  try {
    await fs.writeFile(tmpFile, `${plainLines.join('\r\n')}\r\n\r\n\r\n`, 'utf8');
    const safeCopies = Math.max(1, Math.min(5, Number(copies) || 1));
    for (let c = 0; c < safeCopies; c++) {
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'param($Path, $Printer) Get-Content -LiteralPath $Path -Raw | Out-Printer -Name $Printer',
          '-Path',
          tmpFile,
          '-Printer',
          printerName,
        ],
        { timeout: 12000 }
      );
    }
    return { ok: true, adapter: 'BRIDGE_WINDOWS' };
  } catch (err) {
    return {
      ok: false,
      adapter: 'BRIDGE_WINDOWS',
      errorCode: 'WINDOWS_SPOOLER_ERROR',
      errorMessage: err.message,
    };
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

/**
 * Serial / COM port writer (Windows COMx or POSIX /dev/tty*).
 */
export async function printViaSerialPort(serialPort, buffer) {
  if (!serialPort || !/^(COM\d{1,3}|\/dev\/tty[A-Za-z0-9._-]+)$/i.test(serialPort)) {
    return {
      ok: false,
      adapter: 'BRIDGE_SERIAL',
      errorCode: 'INVALID_SERIAL_PORT',
      errorMessage: 'Valid serial port (e.g. COM3) is required.',
    };
  }
  const target =
    process.platform === 'win32' && !serialPort.startsWith('\\\\.\\')
      ? `\\\\.\\${serialPort.toUpperCase()}`
      : serialPort;

  try {
    await fs.writeFile(target, buffer);
    return { ok: true, adapter: 'BRIDGE_SERIAL' };
  } catch (err) {
    return {
      ok: false,
      adapter: 'BRIDGE_SERIAL',
      errorCode: err.code || 'SERIAL_ERROR',
      errorMessage: `Serial write to ${serialPort} failed: ${err.message}`,
    };
  }
}

export async function dispatchPrinterPayload(printer, compiled, copies = 1) {
  const cfg = printer?.connectionConfig || {};
  const connType = printer?.connectionType || 'WINDOWS_DRIVER';

  if (connType === 'LAN' || connType === 'WIFI') {
    if (!cfg.ipAddress) {
      return {
        ok: false,
        adapter: 'BRIDGE_LAN',
        errorCode: 'MISSING_IP',
        errorMessage: 'Printer IP address is not configured.',
      };
    }
    const rawBuf = compiled.escPosBase64
      ? Buffer.from(compiled.escPosBase64, 'base64')
      : Buffer.from(`${(compiled.plainLines || []).join('\n')}\n\n\n`, 'utf8');

    const totalCopies = Math.max(1, Math.min(5, Number(copies) || 1));
    const combined = Buffer.concat(Array.from({ length: totalCopies }, () => rawBuf));
    return printViaTcpSocket(cfg.ipAddress, cfg.port || 9100, combined, cfg.timeoutMs || 6000);
  }

  if (connType === 'SERIAL') {
    const rawBuf = compiled.escPosBase64
      ? Buffer.from(compiled.escPosBase64, 'base64')
      : Buffer.from(`${(compiled.plainLines || []).join('\n')}\n\n\n`, 'utf8');
    return printViaSerialPort(cfg.serialPort, rawBuf);
  }

  if (connType === 'USB' || connType === 'WINDOWS_DRIVER' || connType === 'BLUETOOTH') {
    const queueName = cfg.windowsPrinterName || cfg.usbDeviceName || printer?.name;
    return printViaWindowsSpooler(queueName, compiled.plainLines || [], copies);
  }

  return {
    ok: false,
    adapter: 'BRIDGE_WINDOWS',
    errorCode: 'UNSUPPORTED_CONNECTION_TYPE',
    errorMessage: `Connection type ${connType} is not supported by bridge dispatch.`,
  };
}
