'use client';

import { Download, ExternalLink, FileCheck2, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { FuseDetailDto } from '@/lib/types';
import { formatMicroUnits, shortenHash } from '@/lib/wallet';

interface ForensicLedgerPanelProps {
  activeFuse: FuseDetailDto | null;
}

export function ForensicLedgerPanel({ activeFuse }: ForensicLedgerPanelProps) {
  const events = activeFuse?.events ?? [];
  const verification = activeFuse?.chainVerification;

  function handleExportBundle() {
    if (!activeFuse) return;
    const bundle = {
      standard: 'EU_AI_ACT_ARTICLE_12_AND_14',
      exportedAt: new Date().toISOString(),
      fuseId: activeFuse.state.fuseId,
      policyHash: activeFuse.state.signedPolicy.policyHash,
      chainVerification: activeFuse.chainVerification,
      events: activeFuse.events,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fuse-article12-${activeFuse.state.fuseId.slice(0, 12)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-lg border border-slate-800 bg-[#0f1520] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-cyan-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            EU AI Act Art. 12 &amp; 14 Hash-Chained Forensic Ledger
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {verification && (
            <span
              className={`mono inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                verification.valid
                  ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                  : 'border border-rose-500/30 bg-rose-500/15 text-rose-300'
              }`}
            >
              {verification.valid ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              Chain {verification.valid ? 'VALID' : 'TAMPERED'} ({verification.totalEvents} events)
            </span>
          )}
          <button
            type="button"
            disabled={!activeFuse}
            onClick={handleExportBundle}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-500/50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export Art. 12 JSON
          </button>
        </div>
      </div>

      {events.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">
          No forensic events recorded for this fuse yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Kind</th>
                <th className="py-2 pr-3">Detail / Target</th>
                <th className="py-2 pr-3">Amount</th>
                <th className="py-2 pr-3">Proof / Explorer</th>
                <th className="py-2">Event Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {[...events].reverse().map((ev) => (
                <tr key={ev.eventHash} className="hover:bg-slate-900/40">
                  <td className="mono py-2 pr-3 text-slate-400">{ev.payload.sequence}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`mono rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        ev.payload.kind === 'PAYMENT_SETTLED' ||
                        ev.payload.kind === 'ALLOWED_FREE' ||
                        ev.payload.kind === 'AUDIT_ANCHORED'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : ev.payload.kind === 'STEP_UP_REQUIRED' ||
                              ev.payload.kind === 'RESET'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {ev.payload.kind}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-[11px] text-slate-300">
                    <div>{ev.payload.reason || ev.payload.path || '—'}</div>
                    {ev.payload.counterparty?.agentTokenAddress && (
                      <div className="mono text-[10px] text-slate-500">
                        Counterparty: {ev.payload.counterparty.agentTokenAddress}
                      </div>
                    )}
                  </td>
                  <td className="mono py-2 pr-3 text-[11px] text-slate-300">
                    {ev.payload.amount && ev.payload.asset
                      ? formatMicroUnits(ev.payload.amount, ev.payload.asset)
                      : '—'}
                  </td>
                  <td className="mono py-2 pr-3 text-[11px]">
                    {ev.payload.explorerUrl ? (
                      <a
                        href={ev.payload.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                      >
                        ccdexplorer <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : ev.payload.txHash ? (
                      <span className="text-slate-400">{shortenHash(ev.payload.txHash, 10, 6)}</span>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                  <td className="mono py-2 text-[11px] text-slate-400">
                    {shortenHash(ev.eventHash, 10, 6)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
