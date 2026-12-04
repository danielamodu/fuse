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
} from 'lucide-react';
import { SiteFooter } from './SiteFooter';
import { SiteNav } from './SiteNav';

type FeatureKey = 'scams' | 'limits' | 'killswitch';
type FlowScenarioKey = 'settled' | 'injection' | 'stepup' | 'kill';

const WRAP_COMMAND =
  'npx fuse wrap -- npx -y @modelcontextprotocol/server-filesystem .';

const FEATURES: Record<
  FeatureKey,
  {
    badge: string;
    badgeBg: string;
    badgeText: string;
    title: string;
    subtitle: string;
    statusLabel: string;
    statusTone: 'crimson' | 'sage' | 'indigo';
    rows: Array<{ label: string; value: string; highlight?: boolean }>;
    footerNote: string;
  }
> = {
  scams: {
    badge: 'ANTI-SCAM',
    badgeBg: 'bg-[#FFE4E1]',
    badgeText: 'text-[#C23B3B]',
    title: 'Stops fake payment requests',
    subtitle:
      'If a rogue website tricks your AI into paying an unknown address, Fuse catches it before money leaves your account.',
    statusLabel: 'BLOCKED & FROZEN',
    statusTone: 'crimson',
    rows: [
      { label: 'What happened', value: 'AI tried paying an unverified address', highlight: true },
      { label: 'Fuse decision', value: 'Payment blocked before signing' },
      { label: 'Money lost', value: '0.00 CCD (Saved)' },
      { label: 'Public proof', value: 'Recorded on Concordium <13230, 0>' },
    ],
    footerNote: 'Your rules automatically freeze the agent when someone tries to trick it.',
  },
  limits: {
    badge: 'SPEND CAPS',
    badgeBg: 'bg-[#E4EBFE]',
    badgeText: 'text-[#3A4FD1]',
    title: 'Hard budgets your AI cannot break',
    subtitle:
      'Set a daily limit, max per payment, or ask-me-first amount. Works with Claude, Cursor, or any existing AI tool.',
    statusLabel: 'ASKING HUMAN',
    statusTone: 'indigo',
    rows: [
      { label: 'Payment requested', value: '50.00 CCD', highlight: true },
      { label: 'Your auto-limit', value: '10.00 CCD max without asking' },
      { label: 'Fuse decision', value: 'Paused until you click Approve' },
      { label: 'Works with', value: 'Any AI agent in 1 command' },
    ],
    footerNote: 'You approve or reject big purchases right from your dashboard.',
  },
  killswitch: {
    badge: 'EMERGENCY STOP',
    badgeBg: 'bg-[#DEF2DB]',
    badgeText: 'text-[#2E402C]',
    title: 'One-click stop that nobody can override',
    subtitle:
      'Hit the Kill Switch once and it locks on the Concordium blockchain. Neither the AI nor a hacked server can turn it back on.',
    statusLabel: 'LOCKED BY OWNER',
    statusTone: 'sage',
    rows: [
      { label: 'Triggered by', value: 'You (Verified account owner)', highlight: true },
      { label: 'Effect speed', value: 'All tools & payments stop immediately' },
      { label: 'Audit log', value: 'Tamper-proof receipt exported for compliance' },
      { label: 'Who can unlock', value: 'Only you' },
    ],
    footerNote: 'Keeps a permanent receipt of every action your agent took.',
  },
};

const FLOW_SCENARIOS: Record<
  FlowScenarioKey,
  {
    tab: string;
    badge: string;
    badgeBg: string;
    badgeText: string;
    steps: string[];
    summary: string;
    explorerLabel: string;
    explorerUrl: string;
  }
> = {
  settled: {
    tab: 'Safe payment',
    badge: 'PAID · 0.01 CCD',
    badgeBg: 'bg-[#DEF2DB]',
    badgeText: 'text-[#2E402C]',
    steps: ['Agent requests data', 'Recipient is verified', 'Under your $ limit', 'Paid safely'],
    summary:
      'The seller is verified and the price is within your limit. Fuse pays automatically — with zero extra gas fees — and saves a receipt.',
    explorerLabel: 'See live payment receipt ↗',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6',
  },
  injection: {
    tab: 'Scam blocked',
    badge: 'STOPPED · SCAM',
    badgeBg: 'bg-[#FFE4E1]',
    badgeText: 'text-[#C23B3B]',
    steps: ['Fake prompt attacks AI', 'Seller check fails', 'Circuit breaker trips', 'Zero CCD spent'],
    summary:
      'A malicious webpage told your AI to pay a scammer. Fuse checks the seller, rejects the request before signing, and locks the agent.',
    explorerLabel: 'See live block on-chain ↗',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
  },
  stepup: {
    tab: 'Ask human first',
    badge: 'PAUSED · NEEDS YOU',
    badgeBg: 'bg-[#FFE7C7]',
    badgeText: 'text-[#6F4A03]',
    steps: ['Big purchase requested', 'Exceeds quick-pay limit', 'Sent to your inbox', 'Waits for Approve'],
    summary:
      'Whenever an agent asks for more than your quick-pay amount, Fuse holds it in your approval queue until you say yes or no.',
    explorerLabel: 'View live contract ↗',
    explorerUrl: 'https://ccdexplorer.io/testnet/contract/13230/0',
  },
  kill: {
    tab: 'Emergency stop',
    badge: 'KILLED · LOCKED',
    badgeBg: 'bg-[#FFE4E1]',
    badgeText: 'text-[#C23B3B]',
    steps: ['You hit Kill Switch', 'Saved to Concordium', 'Agent & tools frozen', 'Safe until you reset'],
    summary:
      'One click writes your stop order directly to the Concordium blockchain so every tool and wallet connected to the agent stops cold.',
    explorerLabel: 'See live kill switch tx ↗',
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
      <div className="rail-frame grid h-14 grid-cols-6 gap-px bg-[#DAD6CD] sm:h-20 lg:h-24 lg:grid-cols-12">
        {Array.from({ length: 12 }).map((_, idx) => {
          const isIndigo = idx === indigoCell;
          const isCoral = idx === coralCell;
          return (
            <div
              key={idx}
              className={`${idx >= 6 ? 'hidden lg:block' : ''} ${
                isIndigo
                  ? 'bg-[#3A4FD1]'
                  : isCoral
                    ? 'relative bg-[#EFEBE2]'
                    : 'bg-[#F3F1EC]'
              }`}
            >
              {isCoral && <div className="absolute inset-x-0 bottom-0 h-3 bg-[#E2664B]" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LandingPage() {
  const [copiedWrap, setCopiedWrap] = useState(false);
  const [activeFeature, setActiveFeature] = useState<FeatureKey>('scams');
  const [activeFlow, setActiveFlow] = useState<FlowScenarioKey>('settled');

  async function handleCopyWrap() {
    await navigator.clipboard.writeText(WRAP_COMMAND);
    setCopiedWrap(true);
    setTimeout(() => setCopiedWrap(false), 1800);
  }

  const feature = FEATURES[activeFeature];
  const flow = FLOW_SCENARIOS[activeFlow];

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />

      {/* HERO BAND */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame blueprint-grid bg-gradient-to-b from-[#EFEBE2]/80 via-[#F4F7FF]/60 to-[#EFEBE2]/90 px-4 pt-14 pb-14 sm:px-10 sm:pt-24 sm:pb-20 lg:px-14 lg:pt-28 lg:pb-24">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mono mb-6 inline-flex items-center gap-2 border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-1 text-[10px] font-medium uppercase tracking-widest text-[#1F1E1C] sm:mb-8 sm:px-3.5 sm:py-1.5 sm:text-[11px]">
              <span className="h-2 w-2 shrink-0 bg-[#6E8A6A]" />
              <span>LIVE ON CONCORDIUM TESTNET · &lt;13230, 0&gt;</span>
            </div>

            <h1 className="font-display text-[2rem] leading-[1.12] font-medium tracking-[-0.035em] text-[#1F1E1C] sm:text-5xl lg:text-6xl">
              Spending limits &amp; a kill switch{' '}
              <span className="mt-2 inline-block bg-[#3A4FD1] px-2.5 py-0.5 text-white sm:px-4 sm:py-1">
                for any AI agent.
              </span>
            </h1>

            <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#54524E] sm:mt-8 sm:text-lg">
              Stop your AI from overspending, paying scammers, or running out of control. Set your
              rules once — freeze everything in one click.
            </p>

            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:mt-10 sm:flex-row sm:items-center sm:gap-4">
              <Link
                href="/console"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#1F1E1C] px-7 text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1]"
              >
                Launch Console
                <ChevronRight className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={handleCopyWrap}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#C9D6FE] bg-[#E4EBFE] px-6 text-sm font-medium text-[#1F1E1C] transition-colors hover:border-[#3A4FD1] hover:bg-[#DBEEFE]"
              >
                {copiedWrap ? (
                  <>
                    <Check className="h-4 w-4 text-[#6E8A6A]" />
                    Copied command
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#3A4FD1]" />
                    Copy agent setup
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Clean 4-Step Visual Flow Strip */}
          <div className="mx-auto mt-14 max-w-5xl sm:mt-20">
            <div className="corner-ticks border border-[#1F1E1C] bg-[#DAD6CD]">
              <div className="corner-ticks-bottom grid grid-cols-1 gap-px sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { num: '01', title: 'Agent asks to pay', desc: 'Your AI never holds your keys.' },
                  { num: '02', title: 'Fuse checks your rules', desc: 'Budget, speed, and limits.' },
                  { num: '03', title: 'Verifies the seller', desc: 'Blocks fake or rogue addresses.' },
                  { num: '04', title: 'Pays safely or stops', desc: 'Instant stop on any red flag.' },
                ].map((step, i) => (
                  <div
                    key={step.num}
                    className={`p-5 sm:p-6 ${i === 1 ? 'bg-[#F4F7FF]' : 'bg-[#FFFFFF]'}`}
                  >
                    <div className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                      {step.num}
                    </div>
                    <div className="font-display mt-2 text-base font-semibold text-[#1F1E1C]">
                      {step.title}
                    </div>
                    <p className="mt-1.5 text-sm text-[#6B6F76]">{step.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* REAL ON-CHAIN PROOFS */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame bg-[#DAD6CD]">
          <div className="grid grid-cols-1 gap-px sm:grid-cols-2 lg:grid-cols-4">
            <a
              href="https://ccdexplorer.io/testnet/contract/13230/0"
              target="_blank"
              rel="noreferrer"
              className="group flex flex-col justify-between bg-[#FBF6ED] p-6 transition-colors hover:bg-[#EFEBE2] sm:p-8"
            >
              <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                <span>SMART CONTRACT</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#3A4FD1]" />
              </div>
              <div className="font-display mt-3 text-xl font-semibold text-[#1F1E1C] sm:mt-4 sm:text-2xl">
                Live on Concordium
              </div>
              <div className="mono mt-2 text-xs text-[#3A4FD1]">Contract &lt;13230, 0&gt;</div>
            </a>

            <a
              href="https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6"
              target="_blank"
              rel="noreferrer"
              className="group flex flex-col justify-between bg-[#FBF6ED] p-6 transition-colors hover:bg-[#EFEBE2] sm:p-8"
            >
              <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                <span>VERIFIED PAYMENT</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#6E8A6A]" />
              </div>
              <div className="font-display mt-3 text-xl font-semibold text-[#1F1E1C] sm:mt-4 sm:text-2xl">
                Zero gas for AI
              </div>
              <div className="mono mt-2 text-xs text-[#6E8A6A]">Tx 714a5845...cdb6</div>
            </a>

            <a
              href="https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf"
              target="_blank"
              rel="noreferrer"
              className="group flex flex-col justify-between bg-[#FBF6ED] p-6 transition-colors hover:bg-[#EFEBE2] sm:p-8"
            >
              <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                <span>KILL SWITCH TEST</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#C23B3B]" />
              </div>
              <div className="font-display mt-3 text-xl font-semibold text-[#1F1E1C] sm:mt-4 sm:text-2xl">
                Instant freeze
              </div>
              <div className="mono mt-2 text-xs text-[#C23B3B]">Tx ce84dcce...eedf</div>
            </a>

            <Link
              href="/console"
              className="group flex flex-col justify-between bg-[#FBF6ED] p-6 transition-colors hover:bg-[#EFEBE2] sm:p-8"
            >
              <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                <span>VERIFIED DIRECTORY</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#4C93C9] transition-transform group-hover:translate-x-0.5" />
              </div>
              <div className="font-display mt-3 text-xl font-semibold text-[#1F1E1C] sm:mt-4 sm:text-2xl">
                1,722+ Agents
              </div>
              <div className="mono mt-2 text-xs text-[#4C93C9]">Checked before every pay</div>
            </Link>
          </div>
        </div>
      </section>

      {/* INTERACTIVE 1/3 + 2/3 FEATURE BREAKDOWN */}
      <section id="how-it-works" className="border-b border-[#DAD6CD]">
        <div className="rail-frame">
          <div className="border-b border-[#DAD6CD] px-5 py-14 sm:px-10 sm:py-20 lg:px-14">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              HOW IT PROTECTS YOU
            </span>
            <h2 className="font-display mt-3 max-w-2xl text-2xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl lg:text-5xl">
              Clear rules that AI{' '}
              <span className="text-[#3A4FD1]">cannot talk its way past.</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Selector */}
            <div className="divide-y divide-[#DAD6CD] border-b border-[#DAD6CD] lg:col-span-5 lg:border-r lg:border-b-0">
              {(Object.keys(FEATURES) as FeatureKey[]).map((key) => {
                const item = FEATURES[key];
                const isSelected = activeFeature === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveFeature(key)}
                    className={`w-full p-6 text-left transition-colors sm:p-8 lg:p-10 ${
                      isSelected ? 'bg-[#FFFFFF]' : 'bg-[#F3F1EC] hover:bg-[#FBF6ED]'
                    }`}
                  >
                    <span
                      className={`mono inline-block px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${item.badgeBg} ${item.badgeText}`}
                    >
                      {item.badge}
                    </span>
                    <h3 className="font-display mt-3.5 text-lg font-medium text-[#1F1E1C] sm:mt-4 sm:text-xl">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#6B6F76] sm:mt-2.5">
                      {item.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Right Spacious Human-Readable Live Receipt */}
            <div className="flex flex-col justify-center bg-[#EFEBE2] p-5 sm:p-10 lg:col-span-7 lg:p-14">
              <div className="corner-ticks border border-[#1F1E1C] bg-[#FFFFFF]">
                <div className="corner-ticks-bottom">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] bg-[#FBF6ED] px-4 py-3 sm:px-6 sm:py-3.5">
                    <span className="mono text-xs font-semibold uppercase tracking-wider text-[#1F1E1C]">
                      FUSE RECEIPT
                    </span>
                    <span
                      className={`mono px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        feature.statusTone === 'crimson'
                          ? 'bg-[#FFE4E1] text-[#C23B3B]'
                          : feature.statusTone === 'sage'
                            ? 'bg-[#DEF2DB] text-[#2E402C]'
                            : 'bg-[#E4EBFE] text-[#3A4FD1]'
                      }`}
                    >
                      {feature.statusLabel}
                    </span>
                  </div>

                  <div className="divide-y divide-[#DAD6CD] px-4 sm:px-6">
                    {feature.rows.map((row) => (
                      <div
                        key={row.label}
                        className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-5"
                      >
                        <span className="text-xs text-[#6B6F76] sm:text-sm">{row.label}</span>
                        <span
                          className={`text-sm font-semibold ${
                            row.highlight ? 'text-[#1F1E1C]' : 'mono text-[#1F1E1C]'
                          }`}
                        >
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col items-start justify-between gap-3 border-t border-[#DAD6CD] bg-[#F3F1EC] px-4 py-4 text-xs text-[#6B6F76] sm:flex-row sm:items-center sm:px-6">
                    <span>{feature.footerNote}</span>
                    <Link
                      href="/console"
                      className="mono inline-flex shrink-0 items-center gap-1 font-semibold text-[#3A4FD1] hover:underline"
                    >
                      Try this in Console <Play className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <GridDividerBand indigoCell={1} coralCell={10} />

      {/* SIMPLE ZERO-KEY SECTION */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame grid grid-cols-1 lg:grid-cols-12">
          <div className="border-b border-[#DAD6CD] px-5 py-14 sm:p-12 lg:col-span-6 lg:border-r lg:border-b-0 lg:p-16">
            <h2 className="font-display text-2xl leading-[1.2] font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-3xl lg:text-4xl">
              <span className="bg-[#FFE7C7] px-2 py-0.5 sm:px-2.5 sm:py-1">
                Your AI never holds your wallet.
              </span>
            </h2>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-[#54524E] sm:mt-6 sm:text-base">
              Even the smartest AI can be tricked by a malicious link or website. Keeping your
              signing keys out of the AI makes wallet theft impossible.
            </p>

            <ul className="mt-7 space-y-4 text-sm font-medium text-[#1F1E1C] sm:mt-9">
              {[
                'Your wallet stays safely inside Fuse, never inside the AI prompt.',
                'Works with Claude, Cursor, or custom bots without rewriting your code.',
                'Every action leaves a permanent, verifiable audit receipt.',
              ].map((line) => (
                <li key={line} className="flex items-start gap-3">
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 bg-[#E2664B]" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-center bg-[#FBF6ED] px-5 py-14 sm:p-12 lg:col-span-6 lg:p-16">
            <div className="w-full max-w-md space-y-4 sm:space-y-5">
              <div className="border border-[#DAD6CD] bg-[#FFFFFF] p-5 sm:p-6">
                <div className="mono flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-widest text-[#6B6F76]">
                  <span>OUTSIDE · YOUR AI AGENT</span>
                  <span className="bg-[#FFE4E1] px-2 py-0.5 text-[#C23B3B]">NO WALLET ACCESS</span>
                </div>
                <div className="font-display mt-3 text-base font-medium text-[#1F1E1C] sm:text-lg">
                  Can only ask Fuse for permission
                </div>
              </div>

              <div className="flex justify-center">
                <span className="mono border border-[#3A4FD1] bg-[#E4EBFE] px-3.5 py-1.5 text-center text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1] sm:px-4 sm:text-[11px]">
                  ↓ FUSE CHECKS YOUR RULES ↓
                </span>
              </div>

              <div className="border border-[#1F1E1C] bg-[#FFFFFF] p-5 sm:p-6">
                <div className="mono flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-widest text-[#6B6F76]">
                  <span>INSIDE · ON-CHAIN BREAKER</span>
                  <span className="bg-[#DEF2DB] px-2 py-0.5 text-[#2E402C]">CONTROLLED BY YOU</span>
                </div>
                <div className="font-display mt-3 text-base font-medium text-[#1F1E1C] sm:text-lg">
                  Signs safe payments · Blocks everything else
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE SCENARIOS */}
      <section id="scenarios" className="border-b border-[#DAD6CD]">
        <div className="rail-frame px-5 py-16 sm:px-10 sm:py-20 lg:px-14 lg:py-24">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                LIVE EXAMPLES
              </span>
              <h2 className="font-display mt-3 text-2xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl">
                See how Fuse reacts in real time.
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {(Object.keys(FLOW_SCENARIOS) as FlowScenarioKey[]).map((k) => {
                const active = activeFlow === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setActiveFlow(k)}
                    className={`rounded-full border px-3.5 py-2 text-xs font-medium transition-colors sm:px-4 ${
                      active
                        ? 'border-[#1F1E1C] bg-[#1F1E1C] text-[#F3F1EC]'
                        : 'border-[#DAD6CD] bg-[#FFFFFF] text-[#1F1E1C] hover:border-[#3A4FD1]'
                    }`}
                  >
                    {FLOW_SCENARIOS[k].tab}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-8 border border-[#DAD6CD] bg-[#FBF6ED] p-5 sm:mt-10 sm:p-8 lg:p-10">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
              {flow.steps.map((label, idx) => (
                <div
                  key={label}
                  className="border border-[#3A4FD1] bg-[#FFFFFF] p-4 shadow-[3px_3px_0px_#3A4FD1] sm:p-5"
                >
                  <div className="mono text-[11px] font-bold text-[#3A4FD1]">0{idx + 1}</div>
                  <div className="font-display mt-1.5 text-base font-semibold text-[#1F1E1C] sm:mt-2">
                    {label}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-7 flex flex-col items-start justify-between gap-5 border-t border-[#DAD6CD] pt-6 sm:mt-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <span
                  className={`mono inline-block px-2.5 py-0.5 text-[11px] font-bold uppercase ${flow.badgeBg} ${flow.badgeText}`}
                >
                  {flow.badge}
                </span>
                <p className="mt-3 text-sm leading-relaxed text-[#54524E]">{flow.summary}</p>
              </div>

              <a
                href={flow.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="mono inline-flex w-full items-center justify-center gap-1.5 border border-[#1F1E1C] bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#1F1E1C] transition-colors hover:bg-[#3A4FD1] hover:text-white lg:w-auto"
              >
                {flow.explorerLabel}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 3 SIMPLE STEPS */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame px-5 py-16 sm:px-10 sm:py-20 lg:px-14 lg:py-24">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4 sm:mb-12">
            <div>
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#E2664B]">
                SIMPLE SETUP
              </span>
              <h2 className="font-display mt-3 text-2xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl">
                Ready in three steps.
              </h2>
            </div>
            <Link
              href="/docs"
              className="mono inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-[#3A4FD1] hover:underline"
            >
              Read full guide <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] md:grid-cols-3">
            <div className="bg-[#FFFFFF] p-6 sm:p-8 lg:p-10">
              <div className="mono inline-block bg-[#E4EBFE] px-2.5 py-0.5 text-[11px] font-bold text-[#3A4FD1]">
                01 · SET LIMITS
              </div>
              <h3 className="font-display mt-4 text-lg font-medium text-[#1F1E1C] sm:mt-5 sm:text-xl">
                Pick your spending rules
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#6B6F76] sm:mt-3">
                Sign in with Concordium or Sandbox mode and choose your daily budget.
              </p>
            </div>

            <div className="bg-[#FFFFFF] p-6 sm:p-8 lg:p-10">
              <div className="mono inline-block bg-[#FFE7C7] px-2.5 py-0.5 text-[11px] font-bold text-[#6F4A03]">
                02 · CONNECT AGENT
              </div>
              <h3 className="font-display mt-4 text-lg font-medium text-[#1F1E1C] sm:mt-5 sm:text-xl">
                Plug into any AI tool
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#6B6F76] sm:mt-3">
                Copy one command to wrap your existing AI assistant — no code rewrite needed.
              </p>
            </div>

            <div className="bg-[#FFFFFF] p-6 sm:p-8 lg:p-10">
              <div className="mono inline-block bg-[#FFE4E1] px-2.5 py-0.5 text-[11px] font-bold text-[#C23B3B]">
                03 · STAY IN CONTROL
              </div>
              <h3 className="font-display mt-4 text-lg font-medium text-[#1F1E1C] sm:mt-5 sm:text-xl">
                Watch, approve, or stop
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#6B6F76] sm:mt-3">
                Monitor every payment live, approve big requests, or hit Kill Switch anytime.
              </p>
            </div>
          </div>
        </div>
      </section>

      <GridDividerBand indigoCell={4} coralCell={8} />

      {/* STAT TILES & CLOSING CTA */}
      <section id="proofs" className="border-b border-[#DAD6CD]">
        <div className="rail-frame">
          <div className="grid grid-cols-1 gap-px bg-[#DAD6CD] sm:grid-cols-2 lg:grid-cols-4">
            <div className="bg-[#E4EBFE] p-7 sm:p-10">
              <div className="font-display text-3xl font-semibold tracking-tight text-[#1F1E1C] sm:text-4xl">
                &lt;13230,0&gt;
              </div>
              <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#3245AC]">
                ON-CHAIN SMART CONTRACT
              </div>
            </div>

            <div className="bg-[#DEF2DB] p-7 sm:p-10">
              <div className="font-display text-3xl font-semibold tracking-tight text-[#1F1E1C] sm:text-4xl">
                37 / 37
              </div>
              <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#2E402C]">
                ATTACK TESTS PASSED
              </div>
            </div>

            <div className="bg-[#FFE7C7] p-7 sm:p-10">
              <div className="font-display text-3xl font-semibold tracking-tight text-[#1F1E1C] sm:text-4xl">
                1,722+
              </div>
              <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#6F4A03]">
                VERIFIED TESTNET AGENTS
              </div>
            </div>

            <div className="bg-[#FFE4E1] p-7 sm:p-10">
              <div className="font-display text-3xl font-semibold tracking-tight text-[#1F1E1C] sm:text-4xl">
                0 Keys
              </div>
              <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#912727]">
                EXPOSED TO THE AI
              </div>
            </div>
          </div>

          <div className="blueprint-grid border-t border-[#DAD6CD] bg-[#F3F1EC] px-5 py-20 text-center sm:px-10 sm:py-28">
            <div className="mono inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-[#6B6F76]">
              <ShieldCheck className="h-4 w-4 text-[#3A4FD1]" />
              TRY IT LIVE RIGHT NOW
            </div>
            <h2 className="font-display mx-auto mt-4 max-w-xl text-2xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl lg:text-5xl">
              Put a safety switch on your AI in 30 seconds.
            </h2>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:mt-10 sm:flex-row sm:items-center sm:gap-4">
              <Link
                href="/console"
                className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-[#1F1E1C] px-7 text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1]"
              >
                Open Console
                <ChevronRight className="h-4 w-4" />
              </Link>
              <Link
                href="/console"
                className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full border border-[#FFC8C3] bg-[#FFE4E1] px-6 text-sm font-medium text-[#C23B3B] transition-colors hover:bg-[#C23B3B] hover:text-white"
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
