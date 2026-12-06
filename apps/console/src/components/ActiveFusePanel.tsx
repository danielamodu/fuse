'use client';

import { useState } from 'react';
import {
  Activity,
  Anchor,
  CheckCircle2,
  OctagonAlert,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { FuseDetailDto, FuseSummaryDto } from '@/lib/types';
import { formatMicroUnits, shortenHash } from '@/lib/wallet';

interface ActiveFusePanelProps {
  fuses: FuseSummaryDto[];
  selectedFuseId: string | null;
  activeFuse: FuseDetailDto | null;
  onSelectFuse: (fuseId: string) => void;
  onKillFuse: (fuseId: string) => Promise<void>;
  onAnchorAudit: (fuseId: string) => Promise<void>;
  onResetFuse: (fuseId: string) => Promise<void>;
  onApproveStepUp: (fuseId: string, approvalId: string) => Promise<void>;
  onDenyStepUp: (fuseId: string, approvalId: string) => Promise<void>;
}

export function ActiveFusePanel({
  fuses,
  selectedFuseId,
  activeFuse,
  onSelectFuse,
  onKillFuse,
  onAnchorAudit,
  onResetFuse,
  onApproveStepUp,
  onDenyStepUp,
}: ActiveFusePanelProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const state = activeFuse?.state;
  const policy = state?.signedPolicy.payload;

  const spentBig = state ? BigInt(state.spentAmount) : 0n;
  const reservedBig = state ? BigInt(state.reservedAmount) : 0n;
  const maxBig = policy ? BigInt(policy.maxTotalBudget) : 1n;
  const usedPct =
    maxBig > 0n ? Math.min(100, Number(((spentBig + reservedBig) * 100n) / maxBig)) : 0;

  const pendingApprovals = state
    ? Object.values(state.pendingApprovals).filter((a) => a.status === 'PENDING')
    : [];

  async function runAction(name: string, fn: () => Promise<void>) {
    setBusyAction(name);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <section className="rounded-lg border border-slate-800 bg-[#0f1520] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-cyan-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Active Fuse Control Deck
          </h2>
        </div>

        <select
          value={selectedFuseId ?? ''}
          onChange={(e) => onSelectFuse(e.target.value)}
          className="mono max-w-[260px] rounded border border-slate-700 bg-[#080b10] px-2 py-1 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
        >
          {fuses.length === 0 && <option value="">No armed fuses yet</option>}
          {fuses.map((f) => (
            <option key={f.fuseId} value={f.fuseId}>
              {f.fuseId.slice(0, 12)}... [{f.status}]
            </option>
          ))}
        </select>
      </div>

      {!state || !policy ? (
        <div className="rounded border border-dashed border-slate-800 bg-[#0a0f18] p-6 text-center text-xs text-slate-500">
          Arm a Fuse policy on the left to inspect live budget telemetry, step-up approvals, and
          the 1-Click On-Chain Kill Switch.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Status Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#0a0f18] p-3">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`mono rounded px-2 py-0.5 text-xs font-bold ${
                    state.status === 'ACTIVE'
                      ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : state.status === 'TRIPPED'
                        ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border border-rose-500/40 bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {state.status}
                </span>
                <span className="mono text-xs text-slate-400">
                  {shortenHash(state.fuseId, 12, 8)}
                </span>
              </div>
              {state.tripReason && (
                <p className="mt-1 text-xs text-amber-300">
                  {state.tripCode}: {state.tripReason}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyAction !== null || state.status === 'KILLED'}
                onClick={() => runAction('kill', () => onKillFuse(state.fuseId))}
                className="inline-flex items-center gap-1.5 rounded border border-rose-500/60 bg-rose-600/20 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-600/35 disabled:opacity-40"
              >
                <OctagonAlert className="h-3.5 w-3.5" />
                {busyAction === 'kill' ? 'Killing...' : 'ON-CHAIN KILL SWITCH'}
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => runAction('anchor', () => onAnchorAudit(state.fuseId))}
                className="inline-flex items-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40"
              >
                <Anchor className="h-3.5 w-3.5" />
                {busyAction === 'anchor' ? 'Anchoring...' : 'Anchor Root'}
              </button>

              {(state.status === 'TRIPPED' || state.status === 'KILLED') && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => runAction('reset', () => onResetFuse(state.fuseId))}
                  className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {busyAction === 'reset' ? 'Resetting...' : 'Reset'}
                </button>
              )}
            </div>
          </div>

          {actionError && (
            <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {actionError}
            </div>
          )}

          {/* Budget & Velocity Gauges */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded border border-slate-800 bg-[#0a0f18] p-3">
              <div className="mb-1.5 flex justify-between text-[11px] text-slate-400">
                <span>Spend Budget</span>
                <span className="mono text-slate-200">
                  {formatMicroUnits(state.spentAmount, policy.asset)} /{' '}
                  {formatMicroUnits(policy.maxTotalBudget, policy.asset)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all ${
                    usedPct > 85 ? 'bg-rose-500' : usedPct > 50 ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${usedPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                <span>Reserved: {formatMicroUnits(state.reservedAmount, policy.asset)}</span>
                <span>Per-Tx Cap: {formatMicroUnits(policy.maxPerTxAmount, policy.asset)}</span>
              </div>
            </div>

            <div className="rounded border border-slate-800 bg-[#0a0f18] p-3 text-xs">
              <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                <span>Rolling Velocity Window</span>
                <span className="mono text-slate-200">
                  {(state.velocityEntries ?? []).length} / {policy.velocityWindow.maxTxCount} txs
                </span>
              </div>
              <div className="mono mt-2 text-[11px] text-slate-300">
                Window: {policy.velocityWindow.windowSeconds}s &middot; Lifetime Txs: {state.txCount}
              </div>
              <div className="mono mt-1 text-[11px] text-slate-500">
                Step-Up Threshold:{' '}
                {policy.stepUpThresholdAmount
                  ? formatMicroUnits(policy.stepUpThresholdAmount, policy.asset)
                  : 'Disabled'}
              </div>
            </div>
          </div>

          {/* Step-Up Queue */}
          <div className="rounded border border-slate-800 bg-[#0a0f18] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Step-Up Human Approval Queue (EU AI Act Art. 14)
              </span>
              <span className="mono text-[11px] text-slate-400">
                {pendingApprovals.length} pending
              </span>
            </div>

            {pendingApprovals.length === 0 ? (
              <p className="text-xs text-slate-500">
                No queued high-value settlements awaiting human sign-off.
              </p>
            ) : (
              <div className="space-y-2">
                {pendingApprovals.map((app) => (
                  <div
                    key={app.approvalId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-500/30 bg-amber-500/5 p-2.5 text-xs"
                  >
                    <div>
                      <div className="mono font-medium text-amber-200">
                        {formatMicroUnits(app.amount, app.asset)} &rarr; {shortenHash(app.payTo, 10, 6)}
                      </div>
                      <div className="mono text-[11px] text-slate-400">
                        {app.method} {app.targetUrl} (ID: {app.approvalId.slice(0, 8)}...)
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          runAction(`approve-${app.approvalId}`, () =>
                            onApproveStepUp(state.fuseId, app.approvalId),
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          runAction(`deny-${app.approvalId}`, () =>
                            onDenyStepUp(state.fuseId, app.approvalId),
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Deny
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
