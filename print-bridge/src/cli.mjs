#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  discoverLocalDevices,
  dispatchPrinterPayload,
  probeTcpPrinter,
} from './adapters.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const CONFIG_PATH = path.join(DATA_DIR, 'bridge-config.json');
const QUEUE_PATH = path.join(DATA_DIR, 'offline-queue.json');
const LOCAL_PORT = Number(process.env.KANAK_BRIDGE_PORT || 17420);

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJsonFile(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJsonFile(filePath, data) {
  await ensureDataDir();
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function parseCliArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

async function pairCommand(args) {
  const apiBase = String(args.api || 'https://kanakpos.resonance.org.in').replace(/\/+$/, '');
  const pairingCode = String(args.code || '').trim().toUpperCase();
  const bridgeName = args.name ? String(args.name) : undefined;

  if (!pairingCode) {
    console.error('Usage: node src/cli.mjs pair --api <URL> --code <PAIRING_CODE>');
    process.exit(1);
  }

  const res = await fetch(`${apiBase}/api/print-bridge-agent/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pairingCode,
      bridgeName,
      platform: process.platform === 'win32' ? 'WINDOWS' : process.platform === 'darwin' ? 'MACOS' : 'LINUX',
      appVersion: '1.0.0',
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Pairing failed (${res.status}): ${data.error || 'Unknown error'}`);
    process.exit(1);
  }

  await writeJsonFile(CONFIG_PATH, {
    apiBase,
    bridgeId: data.bridgeId,
    restaurantId: data.restaurantId,
    bridgeName: data.bridgeName,
    bridgeToken: data.bridgeToken,
    pairedAt: new Date().toISOString(),
  });

  console.log(`Paired "${data.bridgeName}" (${data.bridgeId}) with KANAK POS at ${apiBase}.`);
  console.log(`Now run: npm start`);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 1_048_576) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (
    origin &&
    /^https:\/\/([a-z0-9-]+\.)?vercel\.app$|^https:\/\/([a-z0-9-]+\.)?resonance\.org\.in$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(
      origin
    )
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.headers['access-control-request-private-network'] === 'true') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Kanak-Bridge-Id');
}

async function flushOfflineAcks(cfg) {
  if (!cfg?.apiBase || !cfg?.bridgeToken) return;
  const queue = await readJsonFile(QUEUE_PATH, { pendingAcks: [] });
  if (!queue.pendingAcks?.length) return;

  const remaining = [];
  for (const ack of queue.pendingAcks) {
    try {
      const res = await fetch(`${cfg.apiBase}/api/print-bridge-agent/jobs/${ack.jobId}/ack`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.bridgeToken}`,
        },
        body: JSON.stringify(ack.payload),
      });
      if (!res.ok && res.status >= 500) {
        remaining.push(ack);
      }
    } catch {
      remaining.push(ack);
    }
  }
  await writeJsonFile(QUEUE_PATH, { pendingAcks: remaining });
}

async function pollCloudJobs(cfg) {
  if (!cfg?.apiBase || !cfg?.bridgeToken) return;

  try {
    await flushOfflineAcks(cfg);

    await fetch(`${cfg.apiBase}/api/print-bridge-agent/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.bridgeToken}`,
      },
      body: JSON.stringify({ appVersion: '1.0.0' }),
    });

    const jobsRes = await fetch(`${cfg.apiBase}/api/print-bridge-agent/jobs`, {
      headers: { Authorization: `Bearer ${cfg.bridgeToken}` },
    });
    if (!jobsRes.ok) return;
    const { jobs } = await jobsRes.json();
    if (!Array.isArray(jobs) || !jobs.length) return;

    for (const job of jobs) {
      const result = await dispatchPrinterPayload(job.printer, job.compiled, job.copies || 1);
      const ackPayload = {
        status: result.ok ? 'PRINTED' : result.errorCode === 'TIMEOUT_UNKNOWN' ? 'UNKNOWN' : 'FAILED',
        printerId: job.printer?.id || null,
        adapter: result.adapter,
        errorCode: result.errorCode || null,
        errorMessage: result.errorMessage || null,
      };

      try {
        await fetch(`${cfg.apiBase}/api/print-bridge-agent/jobs/${job.jobId}/ack`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cfg.bridgeToken}`,
          },
          body: JSON.stringify(ackPayload),
        });
      } catch {
        const queue = await readJsonFile(QUEUE_PATH, { pendingAcks: [] });
        queue.pendingAcks.push({ jobId: job.jobId, payload: ackPayload });
        await writeJsonFile(QUEUE_PATH, queue);
      }
    }
  } catch {
    // Cloud unreachable: bridge remains running locally for LAN/USB direct local prints
  }
}

async function startCommand() {
  const cfg = await readJsonFile(CONFIG_PATH, null);

  const server = http.createServer(async (req, res) => {
    setCorsHeaders(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const sendJson = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    try {
      if (req.method === 'GET' && req.url === '/health') {
        const currentCfg = await readJsonFile(CONFIG_PATH, null);
        const queue = await readJsonFile(QUEUE_PATH, { pendingAcks: [] });
        sendJson(200, {
          ok: true,
          service: 'kanak-print-bridge',
          version: '1.0.0',
          platform: process.platform,
          paired: Boolean(currentCfg?.bridgeToken),
          bridgeId: currentCfg?.bridgeId || null,
          bridgeName: currentCfg?.bridgeName || null,
          pendingCloudSyncCount: queue.pendingAcks?.length || 0,
        });
        return;
      }

      const currentCfg = await readJsonFile(CONFIG_PATH, null);
      if (currentCfg?.bridgeId) {
        const providedBridgeId = req.headers['x-kanak-bridge-id'];
        if (providedBridgeId && providedBridgeId !== currentCfg.bridgeId) {
          sendJson(401, { error: 'Bridge ID mismatch with paired account.' });
          return;
        }
      }

      if (req.method === 'GET' && req.url === '/discover') {
        const devices = await discoverLocalDevices();
        sendJson(200, devices);
        return;
      }

      if (req.method === 'POST' && req.url === '/probe') {
        const body = await readJsonBody(req);
        if (body.connectionType === 'LAN' || body.connectionType === 'WIFI') {
          const probe = await probeTcpPrinter(body.ipAddress, body.port || 9100);
          sendJson(200, probe);
          return;
        }
        const devices = await discoverLocalDevices();
        sendJson(200, { ok: true, devices });
        return;
      }

      if (req.method === 'POST' && req.url === '/print') {
        const body = await readJsonBody(req);
        if (!body?.compiled || !body?.printer) {
          sendJson(400, { error: 'printer and compiled payload are required.' });
          return;
        }
        const result = await dispatchPrinterPayload(body.printer, body.compiled, body.copies || 1);
        sendJson(result.ok ? 200 : 502, result);
        return;
      }

      sendJson(404, { error: 'Bridge route not found' });
    } catch (err) {
      sendJson(500, { error: err.message || 'Bridge error' });
    }
  });

  // Strictly bind to loopback 127.0.0.1 so external LAN devices cannot submit arbitrary print commands
  server.listen(LOCAL_PORT, '127.0.0.1', () => {
    console.log(`Kanak Print Bridge listening strictly on http://127.0.0.1:${LOCAL_PORT}`);
    if (!cfg?.bridgeToken) {
      console.log('Warning: Bridge is not paired yet. Run: node src/cli.mjs pair --code <PAIRING_CODE>');
    } else {
      console.log(`Paired bridge "${cfg.bridgeName}" polling ${cfg.apiBase} every 4s.`);
    }
  });

  setInterval(async () => {
    const latestCfg = await readJsonFile(CONFIG_PATH, null);
    await pollCloudJobs(latestCfg);
  }, 4000);
}

const args = parseCliArgs(process.argv.slice(2));
const cmd = args._[0] || 'start';
if (cmd === 'pair') {
  pairCommand(args);
} else {
  startCommand();
}
