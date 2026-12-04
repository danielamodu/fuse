'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, PlusCircle, Terminal } from 'lucide-react';
import type { SandboxInfoResponse } from '@/lib/types';

interface PolicyCreatorPanelProps {
  sandboxInfo: SandboxInfoResponse | null;
  boundAgentToken: string;
  zkCommitmentId: string;
  sessionMode: 'sandbox' | 'wallet';
  onCreateFuse: (form: {
    agentTokenAddress: string;
    asset: string;
    maxPerTxAmount: string;
    maxTotalBudget: string;
    stepUpThresholdAmount: string;
    maxTxCount: number;
    windowSeconds: number;
    allowedOrigin: string;
    tripOnScopeViolation: boolean;
  }) => Promise<{ fuseId: string; apiKey: string; onChainTxHash?: string }>;
}

export function PolicyCreatorPanel({
  sandboxInfo,
  boundAgentToken,
  zkCommitmentId,
  sessionMode,
  onCreateFuse,
}: PolicyCreatorPanelProps) {
  const [agentTokenAddress, setAgentTokenAddress] = useState(
    sandboxInfo?.agentDefault.tokenAddress || '12802,0:1',
  );
  const [asset, setAsset] = useState('CCD');
  const [maxPerTxAmount, setMaxPerTxAmount] = useState('100000'); // 0.1 CCD
  const [maxTotalBudget, setMaxTotalBudget] = useState('500000'); // 0.5 CCD
  const [stepUpThresholdAmount, setStepUpThresholdAmount] = useState('40000'); // 0.04 CCD
  const [maxTxCount, setMaxTxCount] = useState(2);
  const [windowSeconds, setWindowSeconds] = useState(60);
  const [allowedOrigin, setAllowedOrigin] = useState('http://127.0.0.1:3000');
  const [tripOnScopeViolation, setTripOnScopeViolation] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    fuseId: string;
    apiKey: string;
    onChainTxHash?: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setAllowedOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    if (boundAgentToken) {
      setAgentTokenAddress(boundAgentToken);
    }
  }, [boundAgentToken]);

  async function handleCopy(label: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1500);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await onCreateFuse({
        agentTokenAddress,
        asset,
        maxPerTxAmount,
        maxTotalBudget,
        stepUpThresholdAmount,
        maxTxCount,
        windowSeconds,
        allowedOrigin,
        tripOnScopeViolation,
      });
      setCreatedResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create fuse');
    } finally {
      setSubmitting(false);
    }
  }

  const proxyBaseUrl = typeof window !== 'undefined' ? `${window.location.origin}/api` : 'http://127.0.0.1:3000/api';
  const wrapCommand = createdResult
    ? `FUSE_PROXY_URL=${proxyBaseUrl} FUSE_ID=${createdResult.fuseId} FUSE_API_KEY=${createdResult.apiKey} fuse wrap -- npx -y @modelcontextprotocol/server-filesystem .`
    : '';

  const claudeConfig = createdResult
    ? JSON.stringify(
        {
          mcpServers: {
            'filesystem-guarded': {
              command: 'fuse',
              args: ['wrap', '--', 'npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
              env: {
                FUSE_PROXY_URL: proxyBaseUrl,
                FUSE_ID: createdResult.fuseId,
                FUSE_API_KEY: createdResult.apiKey,
              },
            },
          },
        },
        null,
        2,
      )
    : '';

  return (
    <section className="rounded-lg border border-slate-800 bg-[#0f1520] p-4">
      <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <PlusCircle className="h-4 w-4 text-emerald-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Issue Human-Bound Fuse Policy
          </h2>
        </div>
        <span className="mono rounded bg-slate-900 px-2 py-0.5 text-[11px] text-slate-400">
          {sessionMode === 'wallet' ? 'Wallet Sign' : 'Sandbox Ed25519'}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5 text-xs">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-400">Agent CIS-8004 Token</span>
            <input
              type="text"
              value={agentTokenAddress}
              onChange={(e) => setAgentTokenAddress(e.target.value)}
              className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2.5 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
              required
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-400">Asset (CCD / USDR)</span>
            <select
              value={asset}
              onChange={(e) => setAsset(e.target.value)}
              className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2.5 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              <option value="CCD">CCD (microCCD, 6 decimals)</option>
              <option value="USDR">USDR PLT (microUSDR, 6 decimals)</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-400">Max Per-Tx (atomic)</span>
            <input
              type="text"
              value={maxPerTxAmount}
              onChange={(e) => setMaxPerTxAmount(e.target.value)}
              className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
              required
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-400">Total Budget</span>
            <input
              type="text"
              value={maxTotalBudget}
              onChange={(e) => setMaxTotalBudget(e.target.value)}
              className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
              required
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-400">Step-Up Threshold</span>
            <input
              type="text"
              value={stepUpThresholdAmount}
              onChange={(e) => setStepUpThresholdAmount(e.target.value)}
              className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-400">Velocity Max Txs</span>
            <input
              type="number"
              min={1}
              max={100}
              value={maxTxCount}
              onChange={(e) => setMaxTxCount(Number(e.target.value))}
              className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
              required
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-400">Window (sec)</span>
            <input
              type="number"
              min={5}
              max={86400}
              value={windowSeconds}
              onChange={(e) => setWindowSeconds(Number(e.target.value))}
              className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
              required
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-400">Allowed Origin</span>
            <input
              type="text"
              value={allowedOrigin}
              onChange={(e) => setAllowedOrigin(e.target.value)}
              className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
              required
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="flex items-center gap-2 text-[11px] text-slate-400">
            <input
              type="checkbox"
              checked={tripOnScopeViolation}
              onChange={(e) => setTripOnScopeViolation(e.target.checked)}
              className="rounded border-slate-700 bg-[#080b10]"
            />
            Trip fuse on scope violation (default: stateless 403 block)
          </label>
          <span className="mono text-[10px] text-slate-500">
            ZK: {zkCommitmentId.slice(0, 14)}...
          </span>
        </div>

        {error && (
          <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
        >
          {submitting ? 'Signing Policy & Registering Fuse...' : 'Arm Fuse Policy & Issue Agent Key'}
        </button>
      </form>

      {createdResult && (
        <div className="mt-3 space-y-2 rounded border border-emerald-500/30 bg-[#080b10] p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-emerald-300">Agent Key Issued (Zero Signing Keys)</span>
            <button
              type="button"
              onClick={() => handleCopy('key', createdResult.apiKey)}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
            >
              {copiedField === 'key' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              Copy fuse_sk
            </button>
          </div>
          <div className="mono break-all rounded bg-[#0f1520] p-1.5 text-[11px] text-cyan-300">
            {createdResult.apiKey}
          </div>

          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Terminal className="h-3 w-3" /> Transparent MCP Wrapper
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => handleCopy('wrap', wrapCommand)}
                className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 hover:text-white"
              >
                {copiedField === 'wrap' ? 'Copied CLI' : 'Copy fuse wrap'}
              </button>
              <button
                type="button"
                onClick={() => handleCopy('claude', claudeConfig)}
                className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 hover:text-white"
              >
                {copiedField === 'claude' ? 'Copied JSON' : 'Copy Claude MCP JSON'}
              </button>
            </div>
          </div>
          <pre className="mono overflow-x-auto rounded bg-[#0f1520] p-2 text-[10px] text-slate-300">
            {wrapCommand}
          </pre>
        </div>
      )}
    </section>
  );
}
