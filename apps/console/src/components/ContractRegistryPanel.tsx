'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { FuseDetailDto, RegistryAgentDto, SandboxInfoResponse } from '@/lib/types';
import { shortenHash } from '@/lib/wallet';

interface ContractRegistryPanelProps {
  sandboxInfo: SandboxInfoResponse | null;
  activeFuse: FuseDetailDto | null;
  registryAgents: RegistryAgentDto[];
  onRefreshRegistry: (tokenQuery?: string) => Promise<void>;
  onUseAgentToken: (tokenAddress: string) => void;
}

export function ContractRegistryPanel({
  sandboxInfo,
  activeFuse,
  registryAgents,
  onRefreshRegistry,
  onUseAgentToken,
}: ContractRegistryPanelProps) {
  const [tokenQuery, setTokenQuery] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyOutput, setVerifyOutput] = useState<Record<string, unknown> | null>(null);
  const [loadingRegistry, setLoadingRegistry] = useState(false);

  const onChainStatus = activeFuse?.state.onChainStatus ?? '—';

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLoadingRegistry(true);
    try {
      await onRefreshRegistry(tokenQuery.trim() || undefined);
    } finally {
      setLoadingRegistry(false);
    }
  }

  async function handleVerifySample(agent: RegistryAgentDto) {
    const payTo = agent.agent_wallet || agent.owner_account || '';
    if (!payTo || !agent.token_address) return;
    setVerifying(true);
    try {
      const res = await fetch('/api/registry/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payTo,
          agentTokenAddress: agent.token_address,
          bypassCache: true,
        }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      setVerifyOutput(json);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <section className="rounded-lg border border-slate-800 bg-[#0f1520] p-4">
      <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-cyan-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            On-Chain Breaker &amp; CIS-8004 Inspector
          </h2>
        </div>
        <span className="mono rounded bg-slate-900 px-2 py-0.5 text-[11px] text-slate-400">
          {sandboxInfo?.mode.contract === 'testnet' ? 'Testnet gRPC' : 'Local Contract Sim'}
        </span>
      </div>

      {/* Contract Card */}
      <div className="mb-4 rounded border border-slate-800 bg-[#0a0f18] p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-slate-400">Contract: </span>
            {sandboxInfo?.contractAddress ? (
              <a
                href={sandboxInfo.contractAddress.explorerUrl ?? '#'}
                target="_blank"
                rel="noreferrer"
                className="mono inline-flex items-center gap-1 text-cyan-300 hover:underline"
              >
                &lt;{sandboxInfo.contractAddress.index},{sandboxInfo.contractAddress.subindex}&gt;
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <span className="mono text-amber-300">
                LocalFuseContractSimulator (set CONCORDIUM_FUSE_CONTRACT_INDEX for Testnet)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-400">is_active:</span>
            <span
              className={`mono rounded px-2 py-0.5 text-[11px] font-medium ${
                onChainStatus === 'Active'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : onChainStatus === 'Killed' || onChainStatus === 'Tripped'
                    ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                    : 'bg-slate-800 text-slate-300'
              }`}
            >
              {onChainStatus}
            </span>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-1 gap-1.5 text-[11px] text-slate-400 sm:grid-cols-2">
          <div>
            Policy Hash:{' '}
            <span className="mono text-slate-200">
              {shortenHash(activeFuse?.state.signedPolicy.policyHash, 12, 8)}
            </span>
          </div>
          <div>
            Audit Root:{' '}
            <span className="mono text-slate-200">
              {shortenHash(activeFuse?.chainVerification.latestRoot, 12, 8)}
            </span>
          </div>
        </div>
      </div>

      {/* Live CIS-8004 Testnet Inspector */}
      <form onSubmit={handleLookup} className="mb-3 flex gap-2">
        <input
          type="text"
          value={tokenQuery}
          onChange={(e) => setTokenQuery(e.target.value)}
          placeholder="Token address e.g. 12802,0:1 (blank = live Testnet agents)"
          className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loadingRegistry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
        >
          <Search className="h-3.5 w-3.5" />
          {loadingRegistry ? 'Querying...' : 'Inspect CIS-8004'}
        </button>
      </form>

      <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
        {registryAgents.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-500">
            Click &ldquo;Inspect CIS-8004&rdquo; to query live{' '}
            <span className="mono">agent-registry-mcp.concordium.com</span> Testnet agents.
          </p>
        ) : (
          registryAgents.map((ag, idx) => (
            <div
              key={ag.token_address ?? idx}
              className="flex flex-col gap-1.5 rounded border border-slate-800 bg-[#0a0f18] p-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="mono font-medium text-slate-100">
                    {ag.token_address ?? 'unknown'}
                  </span>
                  <span
                    className={`mono rounded px-1.5 py-0.5 text-[10px] ${
                      (ag.status ?? '').toLowerCase() === 'active'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {ag.status ?? 'Unknown'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => handleVerifySample(ag)}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200"
                  >
                    Firewall Check
                  </button>
                  {ag.token_address && (
                    <button
                      type="button"
                      onClick={() => onUseAgentToken(ag.token_address!)}
                      className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
                    >
                      Bind
                    </button>
                  )}
                </div>
              </div>
              <div className="mono truncate text-[11px] text-slate-400">
                Wallet: {ag.agent_wallet || ag.owner_account || 'none'}
              </div>
              {ag.agent_uri && (
                <div className="mono truncate text-[11px] text-slate-500">URI: {ag.agent_uri}</div>
              )}
            </div>
          ))
        )}
      </div>

      {verifyOutput && (
        <div className="mt-3 rounded border border-slate-800 bg-[#080b10] p-2.5 text-[11px]">
          <div className="mb-1 flex items-center gap-1.5 font-medium">
            {verifyOutput.allowed ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Counterparty Firewall: ALLOWED</span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                <span className="text-rose-300">
                  Counterparty Firewall: BLOCKED ({String(verifyOutput.reasonCode ?? 'UNKNOWN')})
                </span>
              </>
            )}
            <CheckCircle2 className="ml-auto h-3 w-3 text-slate-500" />
          </div>
          <p className="text-slate-400">{String(verifyOutput.reason ?? '')}</p>
        </div>
      )}
    </section>
  );
}
