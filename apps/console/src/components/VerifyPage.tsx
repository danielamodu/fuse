'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { SiteNav } from '@/components/SiteNav';

interface GuardSummary {
  fuseId: string;
  status: string;
  principalAccount: string;
  principalZkCommitment: string;
  agentTokenAddress: string;
  asset: string;
  spentAmount: string;
  reservedAmount: string;
  maxPerTxAmount: string;
  maxTotalBudget: string;
  txCount: number;
  policyHash: string;
  tripCode: string | null;
  tripReason: string | null;
  onChainTxHash: string | null;
  onChainTxExplorerUrl: string | null;
  updatedAt: string;
  createdAt: string;
}

interface VerifyApiResponse {
  ok: boolean;
  contract: { index: string; subindex: string; explorerUrl: string };
  seller: { tokenAddress: string; payTo: string; agentCardUrl: string };
  attackerPayTo: string;
  recentGuards: GuardSummary[];
  fuseId?: string;
  guard?: GuardSummary | null;
  onChainState?: {
    owner: string;
    proxyAccount: string;
    cis8004TokenId: string;
    status: 'Active' | 'Tripped' | 'Killed';
    policyHash: string;
    latestAuditRoot: string;
    lastTripReason: string;
    eventCount: number;
    updatedAt: string;
  } | null;
  onChainError?: string | null;
  events?: Array<{
    payload: {
      eventId: string;
      kind: string;
      sequence: number;
      timestamp: string;
      txHash?: string;
      reason?: string;
      amount?: string;
      asset?: string;
      targetUrl?: string;
    };
    eventHash: string;
  }>;
  chainVerification?: {
    valid: boolean;
    totalEvents: number;
    latestRoot: string;
    brokenIndex?: number;
    reason?: string;
  };
  policyHashMatches?: boolean;
  rootMatchesOnChain?: boolean;
  issuerPublicKey?: string;
}

interface CounterpartyResult {
  allowed: boolean;
  reason: string;
  reasonCode?: string;
  payTo: string;
  agentTokenAddress?: string;
  active?: boolean;
  badgeValid?: boolean;
  cardHashMatch?: boolean;
  checkedAt: string;
}

function shortHex(val?: string | null, left = 10, right = 8): string {
  if (!val) return '—';
  if (val.length <= left + right + 3) return val;
  return `${val.slice(0, left)}...${val.slice(-right)}`;
}

function fmtMicro(raw?: string, asset = 'CCD'): string {
  if (!raw) return `0 ${asset}`;
  const num = Number(raw) / 1_000_000;
  return `${Number.isFinite(num) ? Number(num.toFixed(4)) : 0} ${asset}`;
}

export function VerifyPage() {
  const [data, setData] = useState<VerifyApiResponse | null>(null);
  const [fuseInput, setFuseInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [firewallBusy, setFirewallBusy] = useState<'seller' | 'attacker' | null>(null);
  const [firewallResult, setFirewallResult] = useState<CounterpartyResult | null>(null);

  const loadVerification = useCallback(async (fuseId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = fuseId?.trim() ? `?fuseId=${encodeURIComponent(fuseId.trim())}` : '';
      const res = await fetch(`/api/verify${qs}`);
      if (!res.ok) throw new Error(`Verify request failed (${res.status})`);
      const json = (await res.json()) as VerifyApiResponse;

      if (!fuseId?.trim() && json.recentGuards.length > 0) {
        const newestId = json.recentGuards[0]!.fuseId;
        setFuseInput(newestId);
        const detailRes = await fetch(`/api/verify?fuseId=${encodeURIComponent(newestId)}`);
        if (detailRes.ok) {
          setData((await detailRes.json()) as VerifyApiResponse);
          return;
        }
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification request failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const paramId =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('fuseId')?.trim()
        : '';
    if (paramId) setFuseInput(paramId);
    void loadVerification(paramId || undefined);
  }, [loadVerification]);

  async function runCounterpartyCheck(mode: 'seller' | 'attacker') {
    if (!data) return;
    setFirewallBusy(mode);
    setFirewallResult(null);
    try {
      const payload =
        mode === 'seller'
          ? {
              payTo: data.seller.payTo,
              agentTokenAddress: data.seller.tokenAddress,
              bypassCache: true,
            }
          : {
              payTo: data.attackerPayTo,
              bypassCache: true,
            };
      const res = await fetch('/api/registry/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as CounterpartyResult;
      setFirewallResult(json);
    } finally {
      setFirewallBusy(null);
    }
  }

  function handleExportReport() {
    if (!data?.fuseId) return;
    const report = {
      generatedAt: new Date().toISOString(),
      verifier: 'Fuse Public On-Chain Verifier',
      contract: data.contract,
      fuseId: data.fuseId,
      guard: data.guard,
      onChainState: data.onChainState,
      policyHashMatches: data.policyHashMatches,
      rootMatchesOnChain: data.rootMatchesOnChain,
      chainVerification: data.chainVerification,
      issuerPublicKey: data.issuerPublicKey,
      events: data.events ?? [],
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fuse-incident-report-${data.fuseId.slice(0, 12)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const zeroHash = '0'.repeat(64);
  const chainStatus = data?.onChainState?.status;

  return (
    <div className="blueprint-grid min-h-screen bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />

      <main className="rail-frame px-4 py-10 sm:px-8 sm:py-14 lg:px-10">
        {/* Header */}
        <div className="border-b border-[#DAD6CD] pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="mono inline-flex items-center gap-2 border border-[#1F1E1C] bg-[#FFFFFF] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
              <span className="h-2 w-2 rounded-full bg-[#6E8A6A]" />
              Zero-Wallet Public Verifier · Live Concordium Testnet
            </span>
            {data && (
              <a
                href={data.contract.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="mono inline-flex items-center gap-1.5 text-xs font-semibold text-[#3A4FD1] hover:underline"
              >
                Contract &lt;{data.contract.index}, {data.contract.subindex}&gt; on ccdexplorer.io
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          <h1 className="font-display mt-5 max-w-3xl text-3xl leading-[1.08] font-medium tracking-[-0.035em] sm:text-5xl">
            Agents get tools. Fuse gives the human the kill switch, and the proof.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#54524E]">
            Verify any Fuse guard directly against Concordium Testnet contract{' '}
            <code className="mono text-sm font-semibold text-[#1F1E1C]">&lt;13230, 0&gt;</code>, check
            the Ed25519 audit chain, and test the live CIS-8004 Counterparty Firewall — no browser
            wallet required.
          </p>

          {/* Guard Search + Recent Live Guards */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadVerification(fuseInput);
            }}
            className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6B6F76]" />
              <input
                type="text"
                value={fuseInput}
                onChange={(e) => setFuseInput(e.target.value)}
                placeholder="Paste a 64-char Fuse Guard ID or pick a live guard below..."
                className="mono h-11 w-full border border-[#1F1E1C] bg-[#FFFFFF] pr-4 pl-10 text-xs outline-none focus:border-[#3A4FD1]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#1F1E1C] px-6 text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1] disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify On-Chain'}
            </button>
          </form>

          {data && data.recentGuards.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#6B6F76]">
                Live Guards:
              </span>
              {data.recentGuards.map((g) => (
                <button
                  key={g.fuseId}
                  type="button"
                  onClick={() => {
                    setFuseInput(g.fuseId);
                    void loadVerification(g.fuseId);
                  }}
                  className={`mono inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] transition-colors ${
                    data.fuseId === g.fuseId
                      ? 'border-[#3A4FD1] bg-[#E4EBFE] font-semibold text-[#3A4FD1]'
                      : 'border-[#DAD6CD] bg-[#FFFFFF] text-[#1F1E1C] hover:border-[#1F1E1C]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      g.status === 'ACTIVE'
                        ? 'bg-[#6E8A6A]'
                        : g.status === 'KILLED'
                          ? 'bg-[#C23B3B]'
                          : 'bg-[#E0A23A]'
                    }`}
                  />
                  {shortHex(g.fuseId, 8, 6)} ({g.status})
                </button>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="mt-6 border border-[#C23B3B] bg-[#FFE4E1] p-4 text-sm text-[#912727]">
            {error}
          </div>
        )}

        {/* Main Verification Grid */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Panel 1: On-Chain Circuit Breaker State */}
          <section className="border border-[#1F1E1C] bg-[#FFFFFF] p-6 shadow-[4px_4px_0px_#3A4FD1] lg:col-span-6">
            <div className="flex items-center justify-between gap-3 border-b border-[#DAD6CD] pb-3.5">
              <div>
                <div className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                  01 · Concordium &lt;{data?.contract.index ?? '13230'}, {data?.contract.subindex ?? '0'}&gt;
                </div>
                <h2 className="font-display mt-0.5 text-xl font-medium tracking-[-0.02em]">
                  Live On-Chain Breaker State
                </h2>
              </div>
              {chainStatus && (
                <span
                  className={`mono px-2.5 py-1 text-[11px] font-bold uppercase ${
                    chainStatus === 'Active'
                      ? 'bg-[#DEF2DB] text-[#2E402C]'
                      : chainStatus === 'Killed'
                        ? 'bg-[#FFE4E1] text-[#912727]'
                        : 'bg-[#FFE7C7] text-[#6F4A03]'
                  }`}
                >
                  On-Chain: {chainStatus}
                </span>
              )}
            </div>

            {data?.onChainState ? (
              <dl className="mt-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F1EC] pb-2">
                  <dt className="mono text-[#6B6F76]">Human Owner (Only Kill Authority)</dt>
                  <dd className="mono font-semibold">{shortHex(data.onChainState.owner, 10, 8)}</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F1EC] pb-2">
                  <dt className="mono text-[#6B6F76]">CIS-8004 Bound Agent</dt>
                  <dd className="mono font-semibold">{data.onChainState.cis8004TokenId}</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F1EC] pb-2">
                  <dt className="mono text-[#6B6F76]">Spend Ledger (DB / Policy Cap)</dt>
                  <dd className="mono font-semibold">
                    {data.guard
                      ? `${fmtMicro(data.guard.spentAmount, data.guard.asset)} / ${fmtMicro(data.guard.maxTotalBudget, data.guard.asset)} (${data.guard.txCount} txs)`
                      : 'Not stored in local DB'}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F1EC] pb-2">
                  <dt className="mono text-[#6B6F76]">Policy SHA-256</dt>
                  <dd className="mono flex items-center gap-2 font-semibold">
                    {shortHex(data.onChainState.policyHash, 10, 8)}
                    {data.guard && (
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold ${
                          data.policyHashMatches
                            ? 'bg-[#DEF2DB] text-[#2E402C]'
                            : 'bg-[#FFE4E1] text-[#912727]'
                        }`}
                      >
                        {data.policyHashMatches ? 'MATCHES ON-CHAIN' : 'MISMATCH'}
                      </span>
                    )}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F1EC] pb-2">
                  <dt className="mono text-[#6B6F76]">Anchored Audit Root</dt>
                  <dd className="mono flex items-center gap-2 font-semibold">
                    {data.onChainState.latestAuditRoot === zeroHash
                      ? 'Not yet anchored (genesis)'
                      : shortHex(data.onChainState.latestAuditRoot, 10, 8)}
                    {data.onChainState.latestAuditRoot !== zeroHash && (
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold ${
                          data.rootMatchesOnChain
                            ? 'bg-[#DEF2DB] text-[#2E402C]'
                            : 'bg-[#FFE7C7] text-[#6F4A03]'
                        }`}
                      >
                        {data.rootMatchesOnChain ? 'ROOT VERIFIED' : 'NEWER EVENTS PENDING ANCHOR'}
                      </span>
                    )}
                  </dd>
                </div>
                {data.guard?.onChainTxExplorerUrl && (
                  <div className="pt-1">
                    <a
                      href={data.guard.onChainTxExplorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mono inline-flex items-center gap-1.5 font-semibold text-[#3A4FD1] hover:underline"
                    >
                      Inspect latest transaction on ccdexplorer.io
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </dl>
            ) : (
              <p className="mt-5 text-sm text-[#6B6F76]">
                {loading
                  ? 'Querying Concordium Testnet node...'
                  : data?.onChainError ??
                    'No guard selected or this guard was not registered on-chain. Create a guard in the Console or paste a registered Guard ID.'}
              </p>
            )}
          </section>

          {/* Panel 2: Live CIS-8004 Counterparty Firewall Check */}
          <section className="border border-[#DAD6CD] bg-[#FFFFFF] p-6 lg:col-span-6">
            <div className="border-b border-[#DAD6CD] pb-3.5">
              <div className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                02 · CIS-8004 Counterparty Firewall (Live MCP)
              </div>
              <h2 className="font-display mt-0.5 text-xl font-medium tracking-[-0.02em]">
                Test Seller Verification in 1 Click
              </h2>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[#54524E]">
              Every x402 payment triggers a live check against Concordium’s CIS-8004 registry (
              <code className="mono text-xs">&lt;12802, 0&gt;</code>) and the seller’s Agent Card
              SHA-256 before a single microCCD leaves the wallet.
            </p>

            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={!data || firewallBusy !== null}
                onClick={() => void runCounterpartyCheck('seller')}
                className="inline-flex items-center gap-2 rounded-full bg-[#3A4FD1] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3245AC] disabled:opacity-60"
              >
                {firewallBusy === 'seller' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                Verify Live Seller (#1846)
              </button>

              <button
                type="button"
                disabled={!data || firewallBusy !== null}
                onClick={() => void runCounterpartyCheck('attacker')}
                className="inline-flex items-center gap-2 rounded-full border border-[#C23B3B] bg-[#FFE4E1] px-4 py-2 text-xs font-semibold text-[#912727] transition-colors hover:bg-[#FFD3CE] disabled:opacity-60"
              >
                {firewallBusy === 'attacker' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" />
                )}
                Test Spoofed Attacker Wallet
              </button>
            </div>

            {firewallResult && (
              <div
                className={`mt-4 border p-4 text-xs ${
                  firewallResult.allowed
                    ? 'border-[#6E8A6A] bg-[#EAF2E8] text-[#1F1E1C]'
                    : 'border-[#C23B3B] bg-[#FFE4E1] text-[#912727]'
                }`}
              >
                <div className="mono flex items-center justify-between font-bold uppercase">
                  <span>{firewallResult.allowed ? 'ALLOWED — BADGE & CARD VERIFIED' : `BLOCKED — ${firewallResult.reasonCode ?? 'UNVERIFIED'}`}</span>
                  <span>{firewallResult.cardHashMatch ? 'SHA-256 MATCH' : ''}</span>
                </div>
                <p className="mt-1.5 leading-relaxed">{firewallResult.reason}</p>
                <div className="mono mt-2 text-[11px] opacity-80">
                  payTo: {shortHex(firewallResult.payTo, 12, 8)}
                </div>
              </div>
            )}

            {data && (
              <div className="mt-4 border border-[#DAD6CD] bg-[#FBF6ED] p-3 text-xs">
                <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                  Verified Canonical Seller Card
                </div>
                <a
                  href={data.seller.agentCardUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mono mt-1 inline-flex items-center gap-1 break-all text-[11px] text-[#3A4FD1] hover:underline"
                >
                  {data.seller.agentCardUrl}
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              </div>
            )}
          </section>

          {/* Panel 3: Tamper-Evident Audit Chain & Incident Export */}
          <section className="border border-[#DAD6CD] bg-[#FFFFFF] p-6 lg:col-span-12">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DAD6CD] pb-3.5">
              <div>
                <div className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                  03 · Tamper-Evident Ed25519 Forensic Trail
                </div>
                <h2 className="font-display mt-0.5 text-xl font-medium tracking-[-0.02em]">
                  Hash-Chained Audit Verification &amp; Incident Report
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {data?.chainVerification && (
                  <span
                    className={`mono inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold uppercase ${
                      data.chainVerification.valid
                        ? 'bg-[#DEF2DB] text-[#2E402C]'
                        : 'bg-[#FFE4E1] text-[#912727]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {data.chainVerification.valid
                      ? `Chain Valid (${data.chainVerification.totalEvents} events)`
                      : `Tamper Detected (#${data.chainVerification.brokenIndex})`}
                  </span>
                )}
                {data?.fuseId && (
                  <button
                    type="button"
                    onClick={handleExportReport}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#1F1E1C] bg-[#F3F1EC] px-4 py-1.5 text-xs font-semibold text-[#1F1E1C] transition-colors hover:bg-[#1F1E1C] hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Incident Report (JSON)
                  </button>
                )}
              </div>
            </div>

            {data?.events && data.events.length > 0 ? (
              <div className="mt-4 divide-y divide-[#F3F1EC] border border-[#DAD6CD]">
                {data.events.map((evt) => (
                  <div
                    key={evt.payload.eventId}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="mono font-bold text-[#1F1E1C]">
                        #{evt.payload.sequence} · {evt.payload.kind}
                      </span>
                      {evt.payload.reason && (
                        <p className="mt-0.5 text-[#54524E]">{evt.payload.reason}</p>
                      )}
                      {evt.payload.targetUrl && (
                        <p className="mono mt-0.5 truncate text-[11px] text-[#6B6F76]">
                          {evt.payload.targetUrl}
                        </p>
                      )}
                    </div>
                    <div className="mono text-right text-[11px] text-[#6B6F76]">
                      <div>Hash: {shortHex(evt.eventHash, 8, 6)}</div>
                      <div>{new Date(evt.payload.timestamp).toLocaleString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-dashed border-[#DAD6CD] bg-[#FBF6ED] p-5 text-sm text-[#54524E]">
                <span>
                  No forensic events recorded for this guard yet — run a transaction or injection
                  trap inside the Console to generate signed audit receipts.
                </span>
                <Link
                  href="/console"
                  className="rounded-full bg-[#1F1E1C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A4FD1]"
                >
                  Open Console
                </Link>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
