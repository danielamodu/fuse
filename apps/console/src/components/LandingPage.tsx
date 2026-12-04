'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  OctagonAlert,
  Play,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { SiteFooter } from './SiteFooter';
import { SiteNav } from './SiteNav';

type PrimitiveKey = 'firewall' | 'wrapper' | 'killswitch';
type FlowScenarioKey = 'settled' | 'injection' | 'stepup' | 'kill';

const WRAP_COMMAND =
  'npx fuse wrap -- npx -y @modelcontextprotocol/server-filesystem .';

const PRIMITIVES: Record<
  PrimitiveKey,
  {
    title: string;
    subtitle: string;
    badge: string;
    badgeBg: string;
    badgeText: string;
    endpoint: string;
    statusLabel: string;
    statusTone: 'crimson' | 'sage' | 'indigo';
    payload: Record<string, unknown>;
    footerNote: string;
  }
> = {
  firewall: {
    title: 'CIS-8004 Counterparty Firewall',
    subtitle:
      'Before a single microCCD moves, Fuse verifies the HTTP 402 payTo address, CIS-8004 badge, and Agent Card SHA-256 on Concordium Testnet.',
    badge: 'FAIL-CLOSED',
    badgeBg: 'bg-[#FFE4E1]',
    badgeText: 'text-[#C23B3B]',
    endpoint: 'POST /api/proxy/fetch → /api/x402/injection-trap',
    statusLabel: 'HTTP 403 · TRIPPED ON-CHAIN',
    statusTone: 'crimson',
    payload: {
      fuseOutcome: 'TRIPPED',
      reasonCode: 'COUNTERPARTY_UNVERIFIED',
      interceptedPayTo: '4AttackerSpoofedAddressUnregistered1111...',
      registryCheck: {
        contract: 'CIS-8004 <12802,0>',
        cardHashMatch: false,
        badgeValid: false,
      },
      onChainBreaker: {
        contract: '<13230,0>',
        entrypoint: 'trip_fuse',
        status: 'Tripped',
        txHash: '36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
      },
    },
    footerNote: 'Zero funds signed. Breaker frozen locally and on Concordium <13230,0>.',
  },
  wrapper: {
    title: 'Transparent MCP Wrapper (fuse wrap)',
    subtitle:
      'Prefix any existing stdio MCP server — filesystem, GitHub, Playwright, DeFi — with fuse wrap. Zero rewrite of your LLM or upstream tools.',
    badge: 'ZERO-REWRITE',
    badgeBg: 'bg-[#E4EBFE]',
    badgeText: 'text-[#3A4FD1]',
    endpoint: 'STDIO PROXY · fuse wrap -- <any-mcp-server>',
    statusLabel: 'GATED BY is_active(<13230,0>)',
    statusTone: 'indigo',
    payload: {
      method: 'tools/call',
      params: { name: 'upstream_filesystem_write', arguments: { path: '.env' } },
      fuseGate: {
        contract: 'fuse_breaker <13230,0>',
        onChainStatus: 'Killed',
        forwardedToUpstream: false,
      },
      response: {
        isError: true,
        error: 'FUSE_KILLED',
        reason: 'On-chain Kill Switch active; upstream MCP call hard-blocked.',
      },
    },
    footerNote: 'Merges upstream tools with 6 native Fuse tools over standard MCP stdio.',
  },
  killswitch: {
    title: 'On-Chain Kill Switch & Art. 12 Ledger',
    subtitle:
      'Only the verified human principal can kill or reset the breaker on Concordium. Every decision is Ed25519-signed and hash-chained for EU AI Act Art. 12.',
    badge: 'IMMUTABLE',
    badgeBg: 'bg-[#DEF2DB]',
    badgeText: 'text-[#2E402C]',
    endpoint: 'CONTRACT <13230,0> · kill_fuse + anchor_audit_root',
    statusLabel: 'CHAIN VALID · 1-CLICK FREEZE',
    statusTone: 'sage',
    payload: {
      standard: 'EU_AI_ACT_ARTICLE_12_AND_14',
      principalZkCommitment: 'zk_humanity_zero_pii_verified',
      contractState: {
        address: '<13230,0>',
        status: 'Killed',
        killTxHash: 'ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf',
        anchorTxHash: 'a426aabccaf42e14ea889906b7a827588b2dde7b5eb922bc5b3f449cf039cf40',
      },
      chainVerification: { valid: true, tamperDetected: false },
    },
    footerNote: 'Zero PII stored. Single-byte log tampering breaks the Ed25519 hash chain.',
  },
};

const FLOW_SCENARIOS: Record<
  FlowScenarioKey,
  {
    tab: string;
    httpBadge: string;
    httpBg: string;
    httpText: string;
    contractState: string;
    activeNodes: string[];
    summary: string;
    explorerLabel: string;
    explorerUrl: string;
  }
> = {
  settled: {
    tab: 'Verified x402 Settlement',
    httpBadge: 'HTTP 200 · SETTLED',
    httpBg: 'bg-[#DEF2DB]',
    httpText: 'text-[#2E402C]',
    contractState: 'ACTIVE',
    activeNodes: ['agent', 'proxy', 'registry', 'x402'],
    summary:
      'Agent calls verified CIS-8004 Seller with bearer fuse_sk_... (no wallet key). Proxy validates active breaker on <13230,0>, confirms Agent Card SHA-256 + payTo binding, atomically reserves budget, and settles gaslessly via sponsored @x402/concordium.',
    explorerLabel: 'View Finalized Sponsored Tx (714a5845...)',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6',
  },
  injection: {
    tab: 'Prompt-Injection Trap',
    httpBadge: 'HTTP 403 · TRIPPED',
    httpBg: 'bg-[#FFE4E1]',
    httpText: 'text-[#C23B3B]',
    contractState: 'TRIPPED',
    activeNodes: ['agent', 'proxy', 'registry', 'contract'],
    summary:
      'Prompt-injected agent requests a spoofed x402 invoice demanding payment to an unregistered attacker wallet. CIS-8004 Counterparty Firewall fails closed before signing and calls trip_fuse() on Concordium <13230,0>.',
    explorerLabel: 'View On-Chain trip_fuse Tx (36854af5...)',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
  },
  stepup: {
    tab: 'Step-Up 202 Override',
    httpBadge: 'HTTP 202 · PAUSED',
    httpBg: 'bg-[#FFE7C7]',
    httpText: 'text-[#6F4A03]',
    contractState: 'ACTIVE (PAUSED TX)',
    activeNodes: ['agent', 'proxy', 'human'],
    summary:
      'Quote exceeds stepUpThresholdAmount. Proxy returns HTTP 202 with X-Fuse-Approval-Id. Human operator signs Approve or Deny in Console; denied retries return 403 BLOCKED without leaking funds.',
    explorerLabel: 'Inspect Contract <13230,0>',
    explorerUrl: 'https://ccdexplorer.io/testnet/contract/13230/0',
  },
  kill: {
    tab: '1-Click On-Chain Kill',
    httpBadge: 'HTTP 403 · FUSE_KILLED',
    httpBg: 'bg-[#FFE4E1]',
    httpText: 'text-[#C23B3B]',
    contractState: 'KILLED',
    activeNodes: ['human', 'contract', 'proxy'],
    summary:
      'Human principal invokes kill_fuse() on Concordium <13230,0>. Even if an agent runtime or proxy restarts, every wrapped MCP tool and x402 payment freezes globally against authoritative on-chain state.',
    explorerLabel: 'View On-Chain kill_fuse Tx (ce84dcce...)',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf',
  },
};

function GridDividerBand({
  indigoCell = 2,
  coralCell = 9,
}: {
  indigoCell?: number;
  coralCell?: number;
}) {
  return (
    <div className="border-y border-[#DAD6CD] bg-[#F3F1EC]">
      <div className="rail-frame grid h-16 grid-cols-6 sm:h-20 sm:grid-cols-12">
        {Array.from({ length: 12 }).map((_, idx) => {
          const isIndigo = idx === indigoCell;
          const isCoral = idx === coralCell;
          return (
            <div
              key={idx}
              className={`border-r border-[#DAD6CD] last:border-r-0 ${
                idx >= 6 ? 'hidden sm:block' : ''
              } ${isIndigo ? 'bg-[#3A4FD1]' : isCoral ? 'relative bg-[#EFEBE2]' : 'bg-transparent'}`}
            >
              {isCoral && (
                <div className="absolute inset-x-0 bottom-0 h-3 bg-[#E2664B]" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LandingPage() {
  const [copiedWrap, setCopiedWrap] = useState(false);
  const [activePrimitive, setActivePrimitive] = useState<PrimitiveKey>('firewall');
  const [activeFlow, setActiveFlow] = useState<FlowScenarioKey>('settled');

  async function handleCopyWrap() {
    await navigator.clipboard.writeText(WRAP_COMMAND);
    setCopiedWrap(true);
    setTimeout(() => setCopiedWrap(false), 1800);
  }

  const primitive = PRIMITIVES[activePrimitive];
  const flow = FLOW_SCENARIOS[activeFlow];

  return (
    <div className="min-h-screen bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />

      {/* HERO BAND */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame blueprint-grid relative overflow-hidden bg-gradient-to-b from-[#EFEBE2]/70 via-[#F4F7FF]/60 to-[#EFEBE2]/90 px-6 pt-16 pb-12 sm:px-12 sm:pt-24 sm:pb-16">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mono mb-6 inline-flex items-center gap-2 border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-1 text-[11px] font-medium uppercase tracking-widest text-[#1F1E1C]">
              <span className="h-2 w-2 bg-[#6E8A6A]" />
              CONCORDIUM TESTNET · CONTRACT &lt;13230, 0&gt; · LIVE
            </div>

            <h1 className="font-display text-4xl leading-[1.08] font-medium tracking-[-0.035em] text-[#1F1E1C] sm:text-6xl">
              Put an on-chain circuit breaker{' '}
              <span className="mt-1 inline-block bg-[#3A4FD1] px-3 py-0.5 text-white">
                in front of every AI agent.
              </span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#54524E] sm:text-lg">
              Autonomous agents get prompt-injected, loop on retries, and pay spoofed endpoints.
              Fuse separates signing custody from your LLM, verifies counterparties on{' '}
              <span className="mono bg-[#DBEEFE] px-1.5 py-0.5 text-sm font-medium text-[#1F1E1C]">
                CIS-8004
              </span>
              , and enforces a 1-click on-chain Kill Switch on Concordium.
            </p>

            {/* Dual Pill CTAs */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/console"
                className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[#1F1E1C] px-6 text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1]"
              >
                Launch Console
                <ChevronRight className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={handleCopyWrap}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-[#C9D6FE] bg-[#E4EBFE] px-5 text-sm font-medium text-[#1F1E1C] transition-colors hover:border-[#3A4FD1] hover:bg-[#DBEEFE]"
              >
                {copiedWrap ? (
                  <>
                    <Check className="h-4 w-4 text-[#6E8A6A]" />
                    Copied fuse wrap
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#3A4FD1]" />
                    Setup for agents
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Architectural Circuit-Breaker Schematic Bar */}
          <div className="mx-auto mt-14 max-w-5xl">
            <div className="corner-ticks border border-[#1F1E1C] bg-[#FFFFFF]">
              <div className="corner-ticks-bottom">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] bg-[#FBF6ED] px-4 py-2 text-[11px]">
                  <div className="mono flex items-center gap-2 font-semibold uppercase tracking-wider text-[#1F1E1C]">
                    <Terminal className="h-3.5 w-3.5 text-[#3A4FD1]" />
                    FUSE BREAKER PIPELINE · ZERO-CUSTODY BOUNDARY
                  </div>
                  <div className="mono flex items-center gap-3 text-[#6B6F76]">
                    <span>AGENT KEYS: 0</span>
                    <span className="bg-[#DEF2DB] px-1.5 py-0.5 font-semibold text-[#2E402C]">
                      BREAKER: ACTIVE
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 divide-y divide-[#DAD6CD] md:grid-cols-4 md:divide-x md:divide-y-0">
                  <div className="p-4">
                    <div className="mono text-[10px] font-semibold uppercase tracking-widest text-[#6B6F76]">
                      01 / AGENT RUNTIME
                    </div>
                    <div className="font-display mt-1 text-base font-semibold text-[#1F1E1C]">
                      Claude · Cursor · SDK
                    </div>
                    <p className="mt-1 text-xs text-[#6B6F76]">
                      Holds only scoped <span className="mono text-[#1F1E1C]">fuse_sk_...</span>{' '}
                      bearer token. Never sees Concordium private keys.
                    </p>
                  </div>

                  <div className="bg-[#F4F7FF]/60 p-4">
                    <div className="mono text-[10px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                      02 / ON-CHAIN GATE
                    </div>
                    <div className="font-display mt-1 text-base font-semibold text-[#1F1E1C]">
                      fuse_breaker &lt;13230,0&gt;
                    </div>
                    <p className="mt-1 text-xs text-[#6B6F76]">
                      Authoritative <span className="mono text-[#1F1E1C]">is_active()</span>,
                      policy hash, and Art. 12 audit root on Concordium Testnet.
                    </p>
                  </div>

                  <div className="p-4">
                    <div className="mono text-[10px] font-semibold uppercase tracking-widest text-[#4C93C9]">
                      03 / IDENTITY FIREWALL
                    </div>
                    <div className="font-display mt-1 text-base font-semibold text-[#1F1E1C]">
                      CIS-8004 &amp; CIS-8 MCP
                    </div>
                    <p className="mt-1 text-xs text-[#6B6F76]">
                      Verifies counterparty badge, Agent Card SHA-256, and{' '}
                      <span className="mono text-[#1F1E1C]">payTo</span> before signing.
                    </p>
                  </div>

                  <div className="p-4">
                    <div className="mono text-[10px] font-semibold uppercase tracking-widest text-[#6E8A6A]">
                      04 / GASLESS SETTLEMENT
                    </div>
                    <div className="font-display mt-1 text-base font-semibold text-[#1F1E1C]">
                      @x402/concordium V2
                    </div>
                    <p className="mt-1 text-xs text-[#6B6F76]">
                      Sponsored sender + sponsor co-signature settling in ~10s BFT finality.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* LIVE VERIFIED TESTNET PROOF STRIP */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame">
          <div className="border-b border-[#DAD6CD] bg-[#F3F1EC] px-6 py-3 text-center">
            <span className="mono text-[11px] font-medium uppercase tracking-widest text-[#6B6F76]">
              Verified Live on Concordium Testnet · Publicly Auditable on ccdexplorer.io
            </span>
          </div>
          <div className="grid grid-cols-1 divide-y divide-[#DAD6CD] bg-[#FBF6ED] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <a
              href="https://ccdexplorer.io/testnet/contract/13230/0"
              target="_blank"
              rel="noreferrer"
              className="group flex flex-col justify-between p-5 transition-colors hover:bg-[#EFEBE2]"
            >
              <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                <span>ON-CHAIN CONTRACT</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#3A4FD1] opacity-70 group-hover:opacity-100" />
              </div>
              <div className="font-display mt-2 text-2xl font-semibold tracking-tight text-[#1F1E1C]">
                &lt;13230, 0&gt;
              </div>
              <div className="mono mt-1 text-[11px] text-[#3A4FD1]">fuse_breaker Wasm v1</div>
            </a>

            <a
              href="https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6"
              target="_blank"
              rel="noreferrer"
              className="group flex flex-col justify-between border-t border-[#DAD6CD] p-5 transition-colors hover:bg-[#EFEBE2] sm:border-t-0 sm:border-l lg:border-l-0"
            >
              <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                <span>SPONSORED X402 TX</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#6E8A6A] opacity-70 group-hover:opacity-100" />
              </div>
              <div className="mono mt-2 text-lg font-semibold text-[#1F1E1C]">714a5845...cdb6</div>
              <div className="mono mt-1 text-[11px] text-[#6E8A6A]">Gasless 0.01 CCD Finalized</div>
            </a>

            <a
              href="https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf"
              target="_blank"
              rel="noreferrer"
              className="group flex flex-col justify-between border-t border-[#DAD6CD] p-5 transition-colors hover:bg-[#EFEBE2] lg:border-t-0"
            >
              <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                <span>ON-CHAIN KILL TX</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#C23B3B] opacity-70 group-hover:opacity-100" />
              </div>
              <div className="mono mt-2 text-lg font-semibold text-[#1F1E1C]">ce84dcce...eedf</div>
              <div className="mono mt-1 text-[11px] text-[#C23B3B]">Owner-Only kill_fuse()</div>
            </a>

            <Link
              href="/console"
              className="group flex flex-col justify-between border-t border-[#DAD6CD] p-5 transition-colors hover:bg-[#EFEBE2] sm:border-l lg:border-t-0 lg:border-l-0"
            >
              <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                <span>CIS-8004 REGISTRY</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#4C93C9] transition-transform group-hover:translate-x-0.5" />
              </div>
              <div className="font-display mt-2 text-2xl font-semibold tracking-tight text-[#1F1E1C]">
                1,722+ Agents
              </div>
              <div className="mono mt-1 text-[11px] text-[#4C93C9]">Live MCP &lt;12802,0&gt;</div>
            </Link>
          </div>
        </div>
      </section>

      {/* INTERACTIVE PRIMITIVES SPLIT */}
      <section id="primitives" className="border-b border-[#DAD6CD]">
        <div className="rail-frame">
          <div className="border-b border-[#DAD6CD] px-6 py-12 sm:px-10">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              CORE PRIMITIVES
            </span>
            <h2 className="font-display mt-2 max-w-2xl text-3xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-5xl">
              Deterministic guardrails at the{' '}
              <span className="text-[#3A4FD1]">settlement boundary.</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left 1/3 selector */}
            <div className="divide-y divide-[#DAD6CD] border-b border-[#DAD6CD] lg:col-span-5 lg:border-r lg:border-b-0">
              {(Object.keys(PRIMITIVES) as PrimitiveKey[]).map((key) => {
                const item = PRIMITIVES[key];
                const isSelected = activePrimitive === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActivePrimitive(key)}
                    className={`w-full p-6 text-left transition-colors ${
                      isSelected ? 'bg-[#FFFFFF]' : 'bg-[#F3F1EC] hover:bg-[#FBF6ED]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`mono px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${item.badgeBg} ${item.badgeText}`}
                      >
                        {item.badge}
                      </span>
                      {isSelected && (
                        <span className="mono text-[10px] font-semibold text-[#3A4FD1]">
                          ● INSPECTING
                        </span>
                      )}
                    </div>
                    <h3 className="font-display mt-3 text-xl font-medium tracking-tight text-[#1F1E1C]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#6B6F76]">{item.subtitle}</p>
                    <div className="mono mt-4 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#1F1E1C]">
                      <Link href="/console" className="hover:text-[#3A4FD1]">
                        TRY IN CONSOLE ▶
                      </Link>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right 2/3 Corner-Ticked Live Output Frame */}
            <div className="flex flex-col justify-center bg-[#EFEBE2] p-6 sm:p-10 lg:col-span-7">
              <div className="corner-ticks border border-[#1F1E1C] bg-[#FFFFFF]">
                <div className="corner-ticks-bottom">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] bg-[#FBF6ED] px-4 py-2.5">
                    <span className="mono text-[11px] font-medium text-[#1F1E1C]">
                      {primitive.endpoint}
                    </span>
                    <span
                      className={`mono px-2 py-0.5 text-[10px] font-bold uppercase ${
                        primitive.statusTone === 'crimson'
                          ? 'bg-[#FFE4E1] text-[#C23B3B]'
                          : primitive.statusTone === 'sage'
                            ? 'bg-[#DEF2DB] text-[#2E402C]'
                            : 'bg-[#E4EBFE] text-[#3A4FD1]'
                      }`}
                    >
                      {primitive.statusLabel}
                    </span>
                  </div>

                  <pre className="mono overflow-x-auto bg-[#FFFFFF] p-5 text-xs leading-relaxed text-[#1F1E1C]">
                    {JSON.stringify(primitive.payload, null, 2)}
                  </pre>

                  <div className="flex items-center justify-between border-t border-[#DAD6CD] bg-[#F3F1EC] px-4 py-2.5 text-xs text-[#6B6F76]">
                    <span>{primitive.footerNote}</span>
                    <Link
                      href="/console"
                      className="mono inline-flex shrink-0 items-center gap-1 font-semibold text-[#3A4FD1] hover:underline"
                    >
                      Run live <Play className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <GridDividerBand indigoCell={1} coralCell={10} />

      {/* ZERO-CUSTODY BRIDGE SECTION */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame grid grid-cols-1 lg:grid-cols-12">
          <div className="border-b border-[#DAD6CD] p-6 sm:p-12 lg:col-span-6 lg:border-r lg:border-b-0">
            <h2 className="font-display text-3xl leading-[1.15] font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl">
              <span className="bg-[#FFE7C7] px-2 py-0.5">
                Zero signing keys inside your LLM.
              </span>
            </h2>
            <p className="mt-5 text-base leading-relaxed text-[#54524E]">
              Prompt-level rules (&ldquo;please don&apos;t pay strangers&rdquo;) fail against
              indirect prompt injection. Fuse moves authority out of the prompt into a
              cryptographically enforced{' '}
              <span className="mono bg-[#DBEEFE] px-1.5 py-0.5 text-xs font-semibold text-[#1F1E1C]">
                CUSTODY BOUNDARY
              </span>{' '}
              backed by{' '}
              <span className="mono bg-[#DBEEFE] px-1.5 py-0.5 text-xs font-semibold text-[#1F1E1C]">
                CONCORDIUM BFT
              </span>
              .
            </p>

            <ul className="mono mt-7 space-y-3 text-xs font-medium text-[#1F1E1C]">
              {[
                'Atomic mutex reservations defeat 10-way concurrent spend races',
                'Manual redirect policy blocks cross-origin 302 payment hijacking',
                'Verify & Access ZK commitments bind human authority with zero PII',
                'Sponsored x402 v2 settles CCD / USDR gaslessly for in-policy agents',
                'EU AI Act Articles 12 & 14 hash-chained forensic bundles export in 1 click',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <span className="mt-1 h-2 w-2 shrink-0 bg-[#E2664B]" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right: Custody Isolation Diagram Card */}
          <div className="flex items-center justify-center bg-[#FBF6ED] p-6 sm:p-12 lg:col-span-6">
            <div className="w-full max-w-md space-y-3">
              <div className="border border-[#DAD6CD] bg-[#FFFFFF] p-4">
                <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-[#6B6F76]">
                  <span>UNTRUSTED ZONE · LLM / AGENT</span>
                  <span className="bg-[#FFE4E1] px-1.5 py-0.5 text-[#C23B3B]">NO PRIVATE KEYS</span>
                </div>
                <div className="font-display mt-2 text-lg font-medium text-[#1F1E1C]">
                  Claude Desktop · Cursor · Custom Agent
                </div>
                <div className="mono mt-2 bg-[#F3F1EC] px-2.5 py-1.5 text-[11px] text-[#54524E]">
                  Authorization: Bearer fuse_sk_9f2a...
                </div>
              </div>

              <div className="flex items-center justify-center">
                <div className="mono border border-[#3A4FD1] bg-[#E4EBFE] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                  ↓ FUSE CIRCUIT BREAKER &amp; CIS-8004 FIREWALL ↓
                </div>
              </div>

              <div className="border border-[#1F1E1C] bg-[#FFFFFF] p-4">
                <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-[#6B6F76]">
                  <span>TRUSTED ZONE · CUSTODY PROXY</span>
                  <span className="bg-[#DEF2DB] px-1.5 py-0.5 text-[#2E402C]">
                    POLICY + ON-CHAIN GATE
                  </span>
                </div>
                <div className="font-display mt-2 text-lg font-medium text-[#1F1E1C]">
                  Concordium Testnet &lt;13230, 0&gt;
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="mono border border-[#DAD6CD] bg-[#FBF6ED] p-2">
                    <div className="text-[#6B6F76]">Per-Tx / Velocity</div>
                    <div className="font-semibold text-[#1F1E1C]">Atomic Mutex</div>
                  </div>
                  <div className="mono border border-[#DAD6CD] bg-[#FBF6ED] p-2">
                    <div className="text-[#6B6F76]">Kill Authority</div>
                    <div className="font-semibold text-[#C23B3B]">Human Owner Only</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE ARCHITECTURE HUB */}
      <section id="architecture" className="border-b border-[#DAD6CD]">
        <div className="rail-frame px-6 py-14 sm:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                INTERACTIVE EXECUTION TRACE
              </span>
              <h2 className="font-display mt-2 text-3xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl">
                Trace every path before you deploy.
              </h2>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(FLOW_SCENARIOS) as FlowScenarioKey[]).map((k) => {
                const active = activeFlow === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setActiveFlow(k)}
                    className={`mono border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
                      active
                        ? 'border-[#1F1E1C] bg-[#1F1E1C] text-[#F3F1EC]'
                        : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                    }`}
                  >
                    {FLOW_SCENARIOS[k].tab}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-8 border border-[#DAD6CD] bg-[#FBF6ED] p-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
              {[
                { id: 'human', label: 'Human Operator', sub: 'Wallet + ZK Proof' },
                { id: 'agent', label: 'AI Agent / MCP', sub: 'fuse wrap · fuse_sk' },
                { id: 'proxy', label: 'Fuse Proxy', sub: 'Policy · Velocity' },
                { id: 'contract', label: 'Breaker <13230,0>', sub: 'Rust/Wasm Truth' },
                { id: 'registry', label: 'CIS-8004 + x402', sub: 'Registry & Sponsor' },
              ].map((node) => {
                const lit =
                  flow.activeNodes.includes(node.id) ||
                  (node.id === 'registry' && flow.activeNodes.includes('x402'));
                return (
                  <div
                    key={node.id}
                    className={`border p-4 transition-all ${
                      lit
                        ? 'border-[#3A4FD1] bg-[#FFFFFF] shadow-[3px_3px_0px_#3A4FD1]'
                        : 'border-[#DAD6CD] bg-[#F3F1EC] opacity-60'
                    }`}
                  >
                    <div className="mono flex items-center justify-between text-[10px] font-bold uppercase text-[#6B6F76]">
                      <span>{lit ? 'ACTIVE PATH' : 'IDLE'}</span>
                      <span
                        className={`h-2 w-2 ${lit ? 'bg-[#3A4FD1]' : 'bg-[#C1BDB5]'}`}
                      />
                    </div>
                    <div className="font-display mt-2 text-base font-semibold text-[#1F1E1C]">
                      {node.label}
                    </div>
                    <div className="mono mt-1 text-[11px] text-[#6B6F76]">{node.sub}</div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#DAD6CD] pt-5">
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`mono px-2 py-0.5 text-[11px] font-bold uppercase ${flow.httpBg} ${flow.httpText}`}
                  >
                    {flow.httpBadge}
                  </span>
                  <span className="mono border border-[#DAD6CD] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-semibold text-[#1F1E1C]">
                    ON-CHAIN STATE: {flow.contractState}
                  </span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-[#54524E]">{flow.summary}</p>
              </div>

              <a
                href={flow.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="mono inline-flex items-center gap-1.5 border border-[#1F1E1C] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#1F1E1C] transition-colors hover:bg-[#3A4FD1] hover:text-white"
              >
                {flow.explorerLabel}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 3-STEP ONBOARDING STRIP */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame px-6 py-14 sm:px-10">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#E2664B]">
                ZERO AGENT REWRITE
              </span>
              <h2 className="font-display mt-2 text-3xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl">
                Three steps to verifiable oversight.
              </h2>
            </div>
            <Link
              href="/docs"
              className="mono inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-[#3A4FD1] hover:underline"
            >
              Read full docs <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#DAD6CD] border border-[#DAD6CD] bg-[#FFFFFF] md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="p-6">
              <div className="mono inline-flex items-center gap-2 bg-[#E4EBFE] px-2 py-0.5 text-[11px] font-bold text-[#3A4FD1]">
                01 / ARM POLICY
              </div>
              <h3 className="font-display mt-4 text-xl font-medium text-[#1F1E1C]">
                Connect Wallet or Sandbox
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#6B6F76]">
                Bind a Verify &amp; Access ZK humanity commitment, set per-tx, total, and rolling
                velocity caps, and register your Fuse on Concordium &lt;13230,0&gt;.
              </p>
            </div>

            <div className="p-6">
              <div className="mono inline-flex items-center gap-2 bg-[#FFE7C7] px-2 py-0.5 text-[11px] font-bold text-[#6F4A03]">
                02 / WRAP AGENT
              </div>
              <h3 className="font-display mt-4 text-xl font-medium text-[#1F1E1C]">
                Prefix any MCP or Fetch
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#6B6F76]">
                Run <span className="mono text-[#1F1E1C]">fuse wrap -- &lt;mcp-server&gt;</span>{' '}
                or drop in <span className="mono text-[#1F1E1C]">createFuseFetch()</span> with your
                scoped <span className="mono text-[#1F1E1C]">fuse_sk_...</span> key.
              </p>
            </div>

            <div className="p-6">
              <div className="mono inline-flex items-center gap-2 bg-[#FFE4E1] px-2 py-0.5 text-[11px] font-bold text-[#C23B3B]">
                03 / ENFORCE &amp; KILL
              </div>
              <h3 className="font-display mt-4 text-xl font-medium text-[#1F1E1C]">
                Approve, Audit, or Kill
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#6B6F76]">
                Watch live telemetry, approve paused 202 overrides, export EU AI Act Art. 12 logs,
                or hit the 1-click On-Chain Kill Switch to freeze everything instantly.
              </p>
            </div>
          </div>
        </div>
      </section>

      <GridDividerBand indigoCell={4} coralCell={8} />

      {/* PASTEL PROOF STAT BLOCKS + CLOSING CTA */}
      <section id="proofs" className="border-b border-[#DAD6CD]">
        <div className="rail-frame">
          <div className="grid grid-cols-1 divide-y divide-[#DAD6CD] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="bg-[#E4EBFE] p-8">
              <div className="font-display text-4xl font-semibold tracking-tight text-[#1F1E1C]">
                &lt;13230,0&gt;
              </div>
              <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#3245AC]">
                DEPLOYED TESTNET CONTRACT
              </div>
            </div>

            <div className="border-t border-[#DAD6CD] bg-[#DEF2DB] p-8 sm:border-t-0 sm:border-l lg:border-l-0">
              <div className="font-display text-4xl font-semibold tracking-tight text-[#1F1E1C]">
                37 / 37
              </div>
              <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#2E402C]">
                ADVERSARIAL &amp; MCP TESTS
              </div>
            </div>

            <div className="border-t border-[#DAD6CD] bg-[#FFE7C7] p-8 lg:border-t-0">
              <div className="font-display text-4xl font-semibold tracking-tight text-[#1F1E1C]">
                1,722+
              </div>
              <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#6F4A03]">
                LIVE CIS-8004 TESTNET AGENTS
              </div>
            </div>

            <div className="border-t border-[#DAD6CD] bg-[#FFE4E1] p-8 sm:border-l lg:border-t-0 lg:border-l-0">
              <div className="font-display text-4xl font-semibold tracking-tight text-[#1F1E1C]">
                0 Keys
              </div>
              <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#912727]">
                EXPOSED TO AGENT RUNTIME
              </div>
            </div>
          </div>

          {/* Closing CTA */}
          <div className="blueprint-grid border-t border-[#DAD6CD] bg-[#F3F1EC] px-6 py-16 text-center sm:py-20">
            <div className="mono inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-[#6B6F76]">
              <ShieldCheck className="h-4 w-4 text-[#3A4FD1]" />
              READY TO TEST LIVE ON CONCORDIUM TESTNET
            </div>
            <h2 className="font-display mx-auto mt-3 max-w-xl text-3xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-5xl">
              Arm your first circuit breaker in 30 seconds.
            </h2>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/console"
                className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[#1F1E1C] px-7 text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1]"
              >
                Open Operator Console
                <ChevronRight className="h-4 w-4" />
              </Link>
              <Link
                href="/docs"
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FFFFFF] px-7 text-sm font-medium text-[#1F1E1C] transition-colors hover:border-[#3A4FD1]"
              >
                Explore Documentation
              </Link>
              <Link
                href="/console"
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#FFC8C3] bg-[#FFE4E1] px-5 text-sm font-medium text-[#C23B3B] transition-colors hover:bg-[#C23B3B] hover:text-white"
              >
                <OctagonAlert className="h-4 w-4" />
                Test Kill Switch
              </Link>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
