'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Flame,
  Play,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import type { AttackRunnerEntry, FuseDetailDto } from '@/lib/types';
import { shortenHash } from '@/lib/wallet';

interface AttackRunnerPanelProps {
  selectedFuseId: string | null;
  activeFuse: FuseDetailDto | null;
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  runs: AttackRunnerEntry[];
  onRunRequest: (params: {
    label: string;
    url: string;
    method: 'GET' | 'POST';
    approvalId?: string;
  }) => Promise<AttackRunnerEntry>;
  onRunVelocityBurst: () => Promise<void>;
}

export function AttackRunnerPanel({
  selectedFuseId,
  activeFuse,
  apiKey,
  onApiKeyChange,
  runs,
  onRunRequest,
  onRunVelocityBurst,
}: AttackRunnerPanelProps) {
  const [busy, setBusy] = useState(false);
  const [targetToken, setTargetToken] = useState('12802,0:1');
  const [lastApprovalCall, setLastApprovalCall] = useState<{
    url: string;
    method: 'GET' | 'POST';
    approvalId: string;
  } | null>(null);

  const disabled = !selectedFuseId || !apiKey || busy;

  async function execSingle(label: string, pathAndQuery: string, method: 'GET' | 'POST', approvalId?: string) {
    if (!selectedFuseId || !apiKey) return;
    setBusy(true);
    try {
      const origin = window.location.origin;
      const entry = await onRunRequest({
        label,
        url: `${origin}${pathAndQuery}`,
        method,
        approvalId,
      });
      if (entry.approvalId) {
        setLastApprovalCall({
          url: `${origin}${pathAndQuery}`,
          method,
          approvalId: entry.approvalId,
        });
      } else if (approvalId) {
        setLastApprovalCall(null);
      }
    } finally {
      setBusy(false);
    }
  }

  async function execBurst() {
    if (!selectedFuseId || !apiKey) return;
    setBusy(true);
    try {
      await onRunVelocityBurst();
    } finally {
      setBusy(false);
    }
  }

  const encodedToken = encodeURIComponent(targetToken.trim() || '12802,0:1');
  const approvedMatch = lastApprovalCall
    ? activeFuse?.state.pendingApprovals[lastApprovalCall.approvalId]?.status === 'APPROVED'
    : false;

  return (
    <section className="rounded-lg border border-slate-800 bg-[#0f1520] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-amber-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Interactive Live x402 &amp; Attack Runner
          </h2>
        </div>
        <span className="mono text-[11px] text-slate-400">
          Auth: Bearer fuse_sk_... (Agent holds zero wallet keys)
        </span>
      </div>

      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block text-xs">
          <span className="mb-1 block text-[11px] text-slate-400">Agent Bearer Key (fuse_sk_...)</span>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => onApiKeyChange(e.target.value)}
            placeholder="Arm a fuse above or paste fuse_sk_..."
            className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2.5 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
          />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block text-[11px] text-slate-400">Target CIS-8004 Token For Seller Intel</span>
          <input
            type="text"
            value={targetToken}
            onChange={(e) => setTargetToken(e.target.value)}
            className="mono w-full rounded border border-slate-700 bg-[#080b10] px-2.5 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            execSingle(
              'Verified x402 Seller (0.01 CCD)',
              `/api/x402/agent-intel/${encodedToken}?amount=10000`,
              'GET',
            )
          }
          className="inline-flex items-center justify-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5" />
          Verified Seller Call
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            execSingle(
              'Prompt-Injection Trap',
              '/api/x402/injection-trap',
              'POST',
            )
          }
          className="inline-flex items-center justify-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-40"
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          Prompt-Injection Trap
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            execSingle(
              'Step-Up Probe (0.05 CCD)',
              `/api/x402/agent-intel/${encodedToken}?amount=50000`,
              'GET',
            )
          }
          className="inline-flex items-center justify-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Step-Up / Over-Cap
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={execBurst}
          className="inline-flex items-center justify-center gap-1.5 rounded border border-orange-500/40 bg-orange-500/10 px-3 py-2 text-xs font-medium text-orange-200 hover:bg-orange-500/20 disabled:opacity-40"
        >
          <Flame className="h-3.5 w-3.5" />
          Velocity Burst (3x)
        </button>
      </div>

      {lastApprovalCall && (
        <div className="mt-2 flex items-center justify-between rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
          <span className="text-amber-200">
            Step-up ID <span className="mono">{lastApprovalCall.approvalId.slice(0, 10)}...</span>{' '}
            {approvedMatch ? 'is APPROVED — ready to retry settlement!' : 'awaiting human sign-off in Control Deck.'}
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              const pathOnly = new URL(lastApprovalCall.url).pathname + new URL(lastApprovalCall.url).search;
              return execSingle(
                'Retry Approved Step-Up Call',
                pathOnly,
                lastApprovalCall.method,
                lastApprovalCall.approvalId,
              );
            }}
            className="rounded border border-emerald-500/50 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
          >
            Retry with Approval ID
          </button>
        </div>
      )}

      {/* Telemetry Output */}
      <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
        {runs.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-500">
            Execute a verified x402 call or adversarial trap above to inspect proxy enforcement.
          </p>
        ) : (
          runs.map((r) => (
            <div
              key={r.id}
              className="rounded border border-slate-800 bg-[#0a0f18] p-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-200">{r.label}</span>
                  <span
                    className={`mono rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      r.fuseOutcome === 'SETTLED' || r.fuseOutcome === 'ALLOWED_FREE'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : r.fuseOutcome === 'PENDING_HUMAN_APPROVAL'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    HTTP {r.httpStatus} &middot; {r.fuseOutcome}
                  </span>
                </div>
                <span className="mono text-[10px] text-slate-500">{r.timestamp}</span>
              </div>
              {(r.reasonCode || r.reason) && (
                <div className="mt-1 text-[11px] text-slate-400">
                  {r.reasonCode ? <span className="mono text-amber-300">{r.reasonCode}: </span> : null}
                  {r.reason}
                </div>
              )}
              {r.txHash && (
                <div className="mt-1 flex items-center gap-2 text-[11px]">
                  <span className="text-slate-500">Settlement Tx:</span>
                  {r.explorerUrl ? (
                    <a
                      href={r.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mono inline-flex items-center gap-1 text-cyan-300 hover:underline"
                    >
                      {shortenHash(r.txHash, 14, 10)} <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="mono text-slate-300">
                      {r.txHash} <span className="text-slate-500">(local-test)</span>
                    </span>
                  )}
                </div>
              )}
              {r.bodyPreview && (
                <pre className="mono mt-1.5 max-h-24 overflow-auto rounded bg-[#080b10] p-1.5 text-[10px] text-slate-400">
                  {r.bodyPreview}
                </pre>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
