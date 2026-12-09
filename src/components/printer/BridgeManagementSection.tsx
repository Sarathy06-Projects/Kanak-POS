import { useState } from 'react';
import {
  Terminal,
  Copy,
  Download,
  RefreshCw,
  ShieldCheck,
  Activity,
  RotateCw,
  Trash2,
  Ban,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTimeInTz } from '../../lib/currency';
import type { LocalBridgeHealth } from '../../lib/print-engine';
import type { PrintBridge, RestaurantPrinter } from '../../lib/types';
import { useToast } from '../../contexts/ToastContext';
import { Modal } from '../Modal';

interface BridgeManagementSectionProps {
  bridges: PrintBridge[];
  printers: RestaurantPrinter[];
  localBridge: LocalBridgeHealth | null;
  timezone: string;
  isOwner: boolean;
  onRefresh: () => Promise<void> | void;
}

const PRODUCTION_APP_URL = 'https://kanakpos.resonance.org.in';

function resolveBridgeApiOrigin(): string {
  if (typeof window === 'undefined') return PRODUCTION_APP_URL;
  const origin = window.location.origin.replace(/\/+$/, '');
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    const configured = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.trim();
    return (configured || PRODUCTION_APP_URL).replace(/\/+$/, '');
  }
  return origin;
}

export function BridgeManagementSection({
  bridges,
  printers,
  localBridge,
  timezone,
  isOwner,
  onRefresh,
}: BridgeManagementSectionProps) {
  const { showToast } = useToast();
  const [bridgeName, setBridgeName] = useState('Counter Windows PC');
  const [pairing, setPairing] = useState(false);
  const [issuedCode, setIssuedCode] = useState<{
    bridgeName: string;
    code: string;
    expiresAt: string;
  } | null>(null);
  const [installerOpen, setInstallerOpen] = useState(false);
  const [diagBridge, setDiagBridge] = useState<PrintBridge | null>(null);

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    setPairing(true);
    try {
      const res = await api.createPrintBridge({
        name: bridgeName.trim() || 'Counter Windows PC',
        platform: 'WINDOWS',
      });
      setIssuedCode({
        bridgeName: res.bridge.name,
        code: res.pairingCode,
        expiresAt: res.expiresAt,
      });
      showToast('One-time pairing code issued (10-minute expiry).', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to issue pairing code', 'error');
    } finally {
      setPairing(false);
    }
  };

  const handleRotate = async (b: PrintBridge) => {
    try {
      const res = await api.rotateBridgePairing(b.id);
      setIssuedCode({
        bridgeName: res.bridge.name,
        code: res.pairingCode,
        expiresAt: res.expiresAt,
      });
      showToast('Previous bridge credential revoked; new short-lived pairing code generated.', 'info');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rotation failed', 'error');
    }
  };

  const handleRevoke = async (b: PrintBridge) => {
    if (!window.confirm(`Revoke device "${b.name}"? It must re-pair before printing.`)) return;
    try {
      await api.revokePrintBridge(b.id);
      showToast(`Revoked bridge "${b.name}".`, 'info');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Revoke failed', 'error');
    }
  };

  const handleDelete = async (b: PrintBridge) => {
    try {
      await api.deletePrintBridge(b.id);
      showToast(`Removed bridge entry "${b.name}".`, 'info');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Remove failed', 'error');
    }
  };

  return (
    <div className="rounded-xl border border-black/[0.08] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-[#1D1D1F]">Local Print Bridge Management</h2>
          <p className="text-xs text-[#6E6E73]">
            Tenant-isolated local bridge handles USB, Serial, LAN, and Windows hardware discovery &amp; silent printing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              localBridge?.reachable
                ? 'bg-[#34C759]/12 text-[#17722F]'
                : 'bg-black/[0.06] text-[#6E6E73]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                localBridge?.reachable ? 'bg-[#34C759]' : 'bg-[#86868B]'
              }`}
            />
            {localBridge?.reachable
              ? `Local Agent Connected (${localBridge.version || 'v1'})`
              : 'Local Agent Offline on This Device'}
          </span>

          <button
            type="button"
            onClick={() => setInstallerOpen(true)}
            className="apple-btn-secondary min-h-8 px-3 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Bridge Setup
          </button>

          <button
            type="button"
            onClick={() => onRefresh()}
            className="apple-btn-secondary min-h-8 px-2.5 text-xs"
            title="Refresh bridge telemetry"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Pair Device Form */}
        {isOwner && (
          <form onSubmit={handlePair} className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={bridgeName}
              onChange={(e) => setBridgeName(e.target.value)}
              placeholder="Computer name (e.g. Counter Windows PC)"
              className="apple-input min-h-9 flex-1 text-xs"
            />
            <button type="submit" disabled={pairing} className="apple-btn-primary min-h-9 px-4 text-xs">
              <Terminal className="h-3.5 w-3.5" />
              {pairing ? 'Issuing Code...' : 'Pair Device'}
            </button>
          </form>
        )}

        {/* Short-lived Pairing Code Box (One-time display only) */}
        {issuedCode && (
          <div className="rounded-xl border border-[#0071E3]/25 bg-[#0071E3]/[0.05] p-3.5 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#1D1D1F]">
                One-time Pairing Credential for &ldquo;{issuedCode.bridgeName}&rdquo;
              </span>
              <span className="text-[11px] text-[#6E6E73]">
                Expires {formatDateTimeInTz(issuedCode.expiresAt, timezone)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg border border-black/10 bg-white px-3 py-1.5 font-mono-receipt text-sm font-bold text-[#1D1D1F]">
                {issuedCode.code}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(issuedCode.code);
                  showToast('Pairing code copied.', 'info');
                }}
                className="apple-btn-secondary min-h-8 px-2.5 text-xs"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-[#1D1D1F] p-2.5">
              <code className="flex-1 overflow-x-auto font-mono-receipt text-[11px] text-[#E5E5EA]">
                node src/cli.mjs pair --api {resolveBridgeApiOrigin()} --code {issuedCode.code}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(
                    `node src/cli.mjs pair --api ${resolveBridgeApiOrigin()} --code ${issuedCode.code}`
                  );
                  showToast('Pairing command copied.', 'info');
                }}
                className="shrink-0 rounded bg-white/10 px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-white/20"
              >
                Copy Cmd
              </button>
            </div>
          </div>
        )}

        {/* Registered Bridges Table */}
        {bridges.length === 0 ? (
          <div className="rounded-lg border border-dashed border-black/12 bg-[#F5F5F7]/50 px-4 py-5 text-center text-xs text-[#6E6E73]">
            No local print bridges registered yet. Click &ldquo;Pair Device&rdquo; above when ready to connect physical counter printers.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-black/[0.08]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F5F7] text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                <tr>
                  <th className="px-3.5 py-2.5">Computer / Bridge</th>
                  <th className="px-3.5 py-2.5">Platform &amp; Version</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5">Pairing</th>
                  <th className="px-3.5 py-2.5">Last Heartbeat</th>
                  <th className="px-3.5 py-2.5">Printers</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] bg-white">
                {bridges.map((b) => {
                  const linkedCount = printers.filter(
                    (p) =>
                      p.connectionConfig?.bridgeId === b.id ||
                      (!p.connectionConfig?.bridgeId && p.connectionType !== 'BROWSER')
                  ).length;
                  return (
                    <tr key={b.id} className="hover:bg-[#F5F5F7]/50">
                      <td className="px-3.5 py-2.5 font-semibold text-[#1D1D1F]">{b.name}</td>
                      <td className="px-3.5 py-2.5 text-[#6E6E73]">
                        {b.platform} {b.appVersion ? `· v${b.appVersion}` : ''}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                            b.status === 'ONLINE'
                              ? 'bg-[#34C759]/12 text-[#17722F]'
                              : b.status === 'PENDING_PAIRING'
                                ? 'bg-[#FF9500]/14 text-[#9A5300]'
                                : b.status === 'REVOKED'
                                  ? 'bg-[#FF3B30]/12 text-[#C41E15]'
                                  : 'bg-black/[0.06] text-[#6E6E73]'
                          }`}
                        >
                          {b.status === 'PENDING_PAIRING' ? 'Pending Pairing' : b.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-[#3A3A3C]">
                        {b.isPaired ? (
                          <span className="inline-flex items-center gap-1 text-[#17722F]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Paired Token Active
                          </span>
                        ) : b.hasActivePairingCode ? (
                          'Awaiting Code Claim'
                        ) : (
                          'Unpaired'
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#6E6E73]">
                        {b.lastSeenAt ? formatDateTimeInTz(b.lastSeenAt, timezone) : 'Never'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-receipt text-[#1D1D1F]">{linkedCount}</td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDiagBridge(b)}
                            className="rounded border border-black/10 px-2 py-1 text-[11px] font-medium hover:bg-black/[0.04]"
                            title="View bridge diagnostics"
                          >
                            <Activity className="h-3 w-3" />
                          </button>
                          {isOwner && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleRotate(b)}
                                className="rounded border border-black/10 px-2 py-1 text-[11px] font-medium hover:bg-black/[0.04]"
                                title="Rotate pairing credential"
                              >
                                <RotateCw className="h-3 w-3" />
                              </button>
                              {b.status !== 'REVOKED' && (
                                <button
                                  type="button"
                                  onClick={() => handleRevoke(b)}
                                  className="rounded border border-black/10 px-2 py-1 text-[11px] font-medium text-[#C41E15] hover:bg-[#FF3B30]/10"
                                  title="Revoke device token"
                                >
                                  <Ban className="h-3 w-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDelete(b)}
                                className="rounded px-1.5 py-1 text-[11px] font-medium text-[#86868B] hover:text-[#C41E15]"
                                title="Delete bridge record"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Local Bridge Installer / Setup Modal */}
      <Modal
        open={installerOpen}
        onClose={() => setInstallerOpen(false)}
        title="Kanak Local Print Bridge Setup"
      >
        <div className="space-y-3 text-xs text-[#3A3A3C]">
          <p>
            Run the lightweight <code className="font-mono-receipt font-semibold">print-bridge</code> agent on the billing counter PC connected to your USB, Serial, LAN, or Windows printer. No permanent credentials are ever exposed in browser code.
          </p>
          <div className="rounded-lg bg-[#1D1D1F] p-3 font-mono-receipt text-[11px] text-[#E5E5EA] space-y-1.5">
            <div># 1. Start pairing from Printer Management -&gt; Pair Device</div>
            <div># 2. Pair and launch the bridge agent on your counter PC:</div>
            <div>cd print-bridge</div>
            <div>npm install</div>
            <div>node src/cli.mjs pair --api {resolveBridgeApiOrigin()} --code YOUR_CODE</div>
            <div>node src/cli.mjs start</div>
          </div>
          <p className="text-[11px] text-[#6E6E73]">
            Supports silent ESC/POS over TCP port 9100 (LAN/Wi-Fi), Windows Spooler queues, USB printer ports, and COM serial interfaces.
          </p>
        </div>
      </Modal>

      {/* Bridge Diagnostics Modal */}
      <Modal
        open={Boolean(diagBridge)}
        onClose={() => setDiagBridge(null)}
        title={`Bridge Diagnostics · ${diagBridge?.name || ''}`}
      >
        {diagBridge && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-[#F5F5F7] p-3">
              <div>
                <span className="text-[#6E6E73]">Bridge ID:</span>{' '}
                <span className="font-mono-receipt font-semibold">{diagBridge.id}</span>
              </div>
              <div>
                <span className="text-[#6E6E73]">Status:</span>{' '}
                <span className="font-semibold">{diagBridge.status}</span>
              </div>
              <div>
                <span className="text-[#6E6E73]">Platform:</span>{' '}
                <span className="font-semibold">{diagBridge.platform}</span>
              </div>
              <div>
                <span className="text-[#6E6E73]">Device Transport:</span>{' '}
                <span className="font-mono-receipt">
                  {diagBridge.localEndpoint.replace(/^https?:\/\/(127\.0\.0\.1|localhost)/i, 'Loopback Agent')}
                </span>
              </div>
              <div>
                <span className="text-[#6E6E73]">Last Seen:</span>{' '}
                <span>
                  {diagBridge.lastSeenAt
                    ? formatDateTimeInTz(diagBridge.lastSeenAt, timezone)
                    : 'Never'}
                </span>
              </div>
              <div>
                <span className="text-[#6E6E73]">Browser Agent Probe:</span>{' '}
                <span>
                  {localBridge?.reachable
                    ? 'Connected on this billing station'
                    : 'Not running on this browser (cloud print queue active)'}
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-black/[0.07] p-3 text-[11px] text-[#6E6E73]">
              • Bridge tokens are SHA-256 hashed server-side and scoped strictly to your restaurant tenant.
              <br />• Calling Pair Device with the same computer name refreshes pending pairing credentials instead of creating duplicate pending records.
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
