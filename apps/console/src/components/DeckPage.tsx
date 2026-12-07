'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';

interface SlideMeta {
  num: string;
  tag: string;
  title: string;
}

const SLIDES: SlideMeta[] = [
  { num: '01', tag: 'FUSE · CONCORDIUM', title: 'Circuit Breaker for AI Agents' },
  { num: '02', tag: 'THE PROBLEM', title: 'Keys Inside AI Is a Trap' },
  { num: '03', tag: 'THE SOLUTION', title: 'Rules Check Before Money Moves' },
  { num: '04', tag: '30-SECOND SETUP', title: 'One Command Links Your AI' },
  { num: '05', tag: 'WHY CONCORDIUM', title: 'Verifiable Trust, Not Promises' },
  { num: '06', tag: 'LIVE PROOFS', title: 'Running On Testnet Right Now' },
  { num: '07', tag: 'PATH TO MAINNET', title: 'Lean 6-Week Launch Plan' },
];

export function DeckPage() {
  const [idx, setIdx] = useState(0);

  const prev = useCallback(() => setIdx((i) => Math.max(0, i - 1)), []);
  const next = useCallback(() => setIdx((i) => Math.min(SLIDES.length - 1, i + 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        prev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev]);

  const current = SLIDES[idx]!;

  return (
    <div className="blueprint-grid min-h-screen bg-[#F3F1EC] text-[#1F1E1C] flex flex-col print:min-h-0">
      {/* Top Deck Bar (hidden when printing to PDF) */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[#DAD6CD] bg-[#F3F1EC]/95 px-4 backdrop-blur-sm sm:px-8 print:hidden">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 hover:opacity-80">
            <img src="/logo.png" alt="Fuse" className="h-7 w-7 object-cover" />
            <span className="font-display text-base font-semibold tracking-[-0.02em]">Fuse</span>
          </Link>
          <span className="mono hidden rounded-full border border-[#DAD6CD] bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#54524E] sm:inline-block">
            Slide {current.num} / 0{SLIDES.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="mono inline-flex h-8 items-center gap-1.5 rounded-full border border-[#1F1E1C] bg-white px-3.5 text-[11px] font-semibold text-[#1F1E1C] transition-colors hover:bg-[#EFEBE2]"
          >
            <Printer className="h-3.5 w-3.5" />
            Save PDF
          </button>
          <Link
            href="/verify"
            className="mono hidden h-8 items-center gap-1.5 rounded-full border border-[#C9D6FE] bg-[#E4EBFE] px-3.5 text-[11px] font-semibold text-[#3A4FD1] hover:bg-[#3A4FD1] hover:text-white sm:inline-flex"
          >
            Public Verifier
          </Link>
          <Link
            href="/console"
            className="inline-flex h-8 items-center rounded-full bg-[#3A4FD1] px-4 text-xs font-semibold text-white hover:bg-[#1F1E1C]"
          >
            Open Console
          </Link>
        </div>
      </header>

      {/* Main 16:9 Stage */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-6 sm:px-8 print:hidden">
        <div className="relative overflow-hidden border border-[#1F1E1C] bg-[#FFFFFF] shadow-[6px_6px_0px_#1F1E1C] print:hidden">
          <SlideHeader meta={current} />
          <SlideBody idx={idx} />
        </div>

        {/* Bottom Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <button
            type="button"
            disabled={idx === 0}
            onClick={prev}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[#1F1E1C] bg-white px-5 text-xs font-semibold text-[#1F1E1C] transition-colors hover:bg-[#EFEBE2] disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Previous
          </button>

          <div className="flex items-center gap-2">
            {SLIDES.map((s, i) => (
              <button
                key={s.num}
                type="button"
                onClick={() => setIdx(i)}
                aria-label={`Go to slide ${i + 1}: ${s.title}`}
                className={`mono h-8 rounded-full border px-3 text-[11px] font-semibold transition-colors ${
                  i === idx
                    ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                    : 'border-[#DAD6CD] bg-white text-[#54524E] hover:border-[#1F1E1C]'
                }`}
              >
                {s.num}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={idx === SLIDES.length - 1}
            onClick={next}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[#3A4FD1] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1F1E1C] disabled:opacity-40"
          >
            Next
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </main>

      {/* Print-only deck: every slide on its own landscape page */}
      <div className="hidden print:block">
        {SLIDES.map((meta, i) => (
          <section key={meta.num} className="deck-print-slide bg-white">
            <SlideHeader meta={meta} />
            <SlideBody idx={i} />
          </section>
        ))}
      </div>
    </div>
  );
}

function SlideHeader({ meta }: { meta: SlideMeta }) {
  return (
    <div className="flex items-center justify-between border-b border-[#DAD6CD] bg-[#FBF6ED] px-6 py-3">
      <span className="mono text-[11px] font-bold uppercase tracking-widest text-[#3A4FD1]">
        {meta.num} · {meta.tag}
      </span>
      <span className="mono text-[11px] text-[#6B6F76]">app.fuse.rent</span>
    </div>
  );
}

function SlideBody({ idx }: { idx: number }) {
  return (
    <>
          {/* Slide 1: Cover */}
          {idx === 0 && (
            <div className="grid min-h-[480px] grid-cols-1 lg:grid-cols-12 print:grid-cols-12">
              <div className="flex flex-col justify-between p-8 sm:p-10 lg:col-span-7 print:col-span-7">
                <div>
                  <div className="inline-flex items-center gap-2.5 border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-1.5">
                    <img src="/logo.png" alt="Fuse" className="h-5 w-5 object-cover" />
                    <span className="mono text-[11px] font-bold uppercase tracking-wider">
                      FUSE · ON CONCORDIUM
                    </span>
                  </div>
                  <h1 className="font-display mt-6 text-4xl font-semibold leading-[1.08] tracking-[-0.03em] sm:text-5xl">
                    Spending guardrails &amp; a kill switch for AI agents.
                  </h1>
                  <p className="mt-4 max-w-xl text-base leading-relaxed text-[#54524E]">
                    Let Claude, Antigravity, Cursor, or OpenCode pay for APIs safely — without ever putting wallet keys inside your AI.
                  </p>
                </div>

                <div className="mt-8 flex flex-wrap gap-2">
                  {[
                    'Zero Keys in AI',
                    'CIS-8004 Seller Firewall',
                    'Gasless x402 Payments',
                    'Contract <13230, 0>',
                  ].map((pill) => (
                    <span
                      key={pill}
                      className="mono border border-[#1F1E1C] bg-[#F3F1EC] px-3 py-1 text-[11px] font-semibold"
                    >
                      {pill}
                    </span>
                  ))}
                </div>
              </div>

              <div className="relative min-h-[260px] overflow-hidden border-t border-[#DAD6CD] bg-[#FBF6ED] lg:col-span-5 print:col-span-5 lg:border-t-0 lg:border-l print:border-t-0 print:border-l">
                <img
                  src="/art/hero-parthenon.webp"
                  alt="Fuse circuit breaker temple illustration"
                  className="h-full w-full object-cover object-center"
                />
              </div>
            </div>
          )}

          {/* Slide 2: The Problem */}
          {idx === 1 && (
            <div className="grid min-h-[480px] grid-cols-1 lg:grid-cols-12 print:grid-cols-12">
              <div className="flex flex-col justify-between p-8 sm:p-10 lg:col-span-7 print:col-span-7">
                <div>
                  <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                    Giving an AI your wallet key is a trap.
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#54524E]">
                    AI assistants now call paid tools and HTTP 402 endpoints autonomously. Prompt rules (&ldquo;please be careful&rdquo;) fail under real attacks:
                  </p>

                  <div className="mt-6 space-y-3">
                    {[
                      {
                        title: '1. Hidden Trick Prompts Drain Wallets',
                        desc: 'One malicious webpage or tool output can hijack the AI into paying an attacker wallet.',
                      },
                      {
                        title: '2. Runaway Loops Burn Budgets Fast',
                        desc: 'A buggy retry loop can fire 50 paid calls in seconds unless speed limits stop it outside the AI.',
                      },
                      {
                        title: '3. Soft Kill Switches Fail',
                        desc: 'If an AI holds raw keys directly, clicking "stop" in a local UI does not stop an active script.',
                      },
                    ].map((item) => (
                      <div
                        key={item.title}
                        className="border border-[#C23B3B]/40 bg-[#FFE4E1]/40 p-3.5"
                      >
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#912727]">
                          <ShieldAlert className="h-4 w-4 shrink-0" />
                          {item.title}
                        </div>
                        <p className="mt-1 text-xs text-[#54524E]">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="relative min-h-[260px] overflow-hidden border-t border-[#DAD6CD] bg-[#1F1E1C] lg:col-span-5 print:col-span-5 lg:border-t-0 lg:border-l print:border-t-0 print:border-l">
                <img
                  src="/art/crimson-colosseum.webp"
                  alt="Adversarial risk illustration"
                  className="h-full w-full object-cover object-center"
                />
              </div>
            </div>
          )}

          {/* Slide 3: The Solution */}
          {idx === 2 && (
            <div className="grid min-h-[480px] grid-cols-1 lg:grid-cols-12 print:grid-cols-12">
              <div className="flex flex-col justify-between p-8 sm:p-10 lg:col-span-7 print:col-span-7">
                <div>
                  <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                    A real circuit breaker before any payment leaves.
                  </h2>
                  <p className="mt-3 text-sm text-[#54524E]">
                    Fuse sits between your AI tool and the blockchain. Every request passes four simple gates:
                  </p>

                  <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
                    {[
                      {
                        step: 'GATE 01',
                        title: 'Guard Key Only',
                        desc: 'AI holds a revocable fuse_sk_... key — never your seed or wallet key.',
                        tone: 'border-[#1F1E1C] bg-[#FBF6ED]',
                      },
                      {
                        step: 'GATE 02',
                        title: 'Budget & Speed Caps',
                        desc: 'Hard per-tx limit, total cap, speed limit, pause threshold & 30d auto-lock.',
                        tone: 'border-[#3A4FD1] bg-[#E4EBFE]/55',
                      },
                      {
                        step: 'GATE 03',
                        title: 'Scam Seller Firewall',
                        desc: 'Verifies seller wallet & Agent Card SHA-256 on Concordium CIS-8004 first.',
                        tone: 'border-[#6E8A6A] bg-[#DEF2DB]/60',
                      },
                      {
                        step: 'GATE 04',
                        title: 'Instant Emergency Stop',
                        desc: 'Fake sellers auto-trip. One human click locks everything on <13230, 0>.',
                        tone: 'border-[#C23B3B] bg-[#FFE4E1]/55',
                      },
                    ].map((g) => (
                      <div key={g.step} className={`border p-4 ${g.tone}`}>
                        <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#54524E]">
                          {g.step}
                        </div>
                        <div className="mt-1 text-sm font-semibold">{g.title}</div>
                        <p className="mt-1 text-xs leading-relaxed text-[#54524E]">{g.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden border-t border-[#DAD6CD] bg-[#FBF6ED] p-6 lg:col-span-5 print:col-span-5 lg:border-t-0 lg:border-l print:border-t-0 print:border-l">
                <img
                  src="/art/athena-guard.webp"
                  alt="Athena Guard illustration"
                  className="max-h-[380px] w-auto object-contain"
                />
              </div>
            </div>
          )}

          {/* Slide 4: 30-Second Setup */}
          {idx === 3 && (
            <div className="grid min-h-[480px] grid-cols-1 lg:grid-cols-12 print:grid-cols-12">
              <div className="flex flex-col justify-between p-8 sm:p-10 lg:col-span-7 print:col-span-7">
                <div>
                  <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                    Connect Antigravity, Claude, or Cursor in 30 seconds.
                  </h2>
                  <p className="mt-3 text-sm text-[#54524E]">
                    No manual JSON editing required. Run one command and approve in your browser:
                  </p>

                  <div className="mt-5 border border-[#1F1E1C] bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                    <div className="mono flex items-center gap-2 text-[10px] uppercase tracking-wider text-[#C9D6FE]">
                      <Terminal className="h-3.5 w-3.5" />
                      Terminal
                    </div>
                    <pre className="mono mt-2 overflow-x-auto text-sm font-semibold text-white">
                      npx fuse-agent
                    </pre>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-sm text-[#1F1E1C]">
                    {[
                      'Auto-detects Antigravity, Claude Desktop, Claude Code, Cursor, Windsurf, OpenCode & Zed',
                      'Supports 1-click browser pairing or pasting an account-bound fuse_sk_... key',
                      'Shows live linked AI clients inside your guard and syncs open console tabs automatically',
                    ].map((line) => (
                      <li key={line} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2E402C]" />
                        <span className="text-xs leading-relaxed text-[#54524E]">{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="relative min-h-[260px] overflow-hidden border-t border-[#DAD6CD] bg-[#FBF6ED] lg:col-span-5 print:col-span-5 lg:border-t-0 lg:border-l print:border-t-0 print:border-l">
                <img
                  src="/art/console-arch.webp"
                  alt="Fuse console architecture artwork"
                  className="h-full w-full object-cover object-center"
                />
              </div>
            </div>
          )}

          {/* Slide 5: Why Concordium */}
          {idx === 4 && (
            <div className="flex min-h-[480px] flex-col justify-between p-8 sm:p-10">
              <div>
                <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                  Why Concordium makes Fuse unforgeable.
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-[#54524E]">
                  Every piece of Concordium&rsquo;s trust stack carries real security weight — not decorative badges.
                </p>

                <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
                  {[
                    {
                      tag: '1 · SMART CONTRACT <13230, 0>',
                      title: 'Zero-Fund On-Chain Breaker',
                      desc: 'Holds no user funds (cannot be drained), stores Active/Tripped/Killed state + SHA-256 audit roots permanently on-chain.',
                    },
                    {
                      tag: '2 · CIS-8004 & AGENT REGISTRY MCP',
                      title: 'Live Seller Identity Firewall',
                      desc: 'Verifies Verified-by-Concordium badges, A2A Agent Card hashes, and payTo wallet bindings before signing any payment.',
                    },
                    {
                      tag: '3 · @x402/concordium + PLTs',
                      title: 'Gasless Agent Settlements',
                      desc: 'Agents pay verified APIs in CCD or USDR via protocol-level sponsored transactions — agents hold zero CCD gas.',
                    },
                    {
                      tag: '4 · VERIFY & ACCESS + WALLET AUTH',
                      title: 'Zero-PII Human Accountability',
                      desc: 'Human owners sign policies, approve pause requests, generate guard API keys, and trigger Kill Switch with wallet signatures.',
                    },
                  ].map((card) => (
                    <div
                      key={card.tag}
                      className="border border-[#DAD6CD] bg-[#FBF6ED] p-5"
                    >
                      <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1]">
                        {card.tag}
                      </div>
                      <div className="font-display mt-1.5 text-lg font-semibold">{card.title}</div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#54524E]">{card.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Slide 6: Proven Live */}
          {idx === 5 && (
            <div className="flex min-h-[480px] flex-col justify-between p-8 sm:p-10">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                    Built, tested &amp; live on Concordium Testnet.
                  </h2>
                  <span className="mono rounded-full border border-[#6E8A6A] bg-[#DEF2DB] px-3 py-1 text-[11px] font-bold text-[#2E402C]">
                    46/46 TESTS PASSING
                  </span>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12 print:grid-cols-12">
                  <div className="space-y-2.5 lg:col-span-7 print:col-span-7">
                    {[
                      {
                        label: 'Smart Contract Init & State',
                        value: 'fuse-breaker <13230, 0>',
                        href: 'https://ccdexplorer.io/testnet/contract/13230/0',
                      },
                      {
                        label: 'Gasless x402 Payment',
                        value: '714a5845...1cdb6',
                        href: 'https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6',
                      },
                      {
                        label: 'Firewall Auto-Trip (trip_fuse)',
                        value: '36854af5...4e576',
                        href: 'https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
                      },
                      {
                        label: 'Emergency Kill Switch (kill_fuse)',
                        value: 'ce84dcce...8eedf',
                        href: 'https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf',
                      },
                    ].map((row) => (
                      <a
                        key={row.label}
                        href={row.href}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-4 py-3 transition-colors hover:border-[#3A4FD1]"
                      >
                        <div>
                          <div className="text-xs font-semibold">{row.label}</div>
                          <div className="mono text-[11px] text-[#3A4FD1]">{row.value}</div>
                        </div>
                        <ExternalLink className="h-4 w-4 text-[#6B6F76]" />
                      </a>
                    ))}
                  </div>

                  <div className="flex flex-col justify-between border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-white lg:col-span-5 print:col-span-5">
                    <div>
                      <div className="mono text-[10px] font-bold uppercase tracking-widest text-[#C9D6FE]">
                        FOR JUDGES · NO WALLET NEEDED
                      </div>
                      <h3 className="font-display mt-2 text-2xl font-semibold">
                        Zero-Wallet Public Verifier
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-white/75">
                        Inspect live contract state, verify Ed25519 hash-chained forensic logs, and test the CIS-8004 Seller Firewall directly at:
                      </p>
                      <div className="mono mt-3 border border-white/20 bg-white/5 px-3 py-2 text-xs text-[#C9D6FE]">
                        https://app.fuse.rent/verify
                      </div>
                    </div>

                    <div className="mt-5 flex gap-2">
                      <Link
                        href="/verify"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#3A4FD1] px-4 py-2 text-xs font-semibold text-white hover:bg-white hover:text-[#1F1E1C]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Open /verify
                      </Link>
                      <Link
                        href="/console"
                        className="inline-flex items-center justify-center gap-1.5 rounded-full border border-white/30 px-4 py-2 text-xs font-semibold text-white hover:bg-white hover:text-[#1F1E1C]"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        Console
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Slide 7: Path to Mainnet */}
          {idx === 6 && (
            <div className="grid min-h-[480px] grid-cols-1 lg:grid-cols-12 print:grid-cols-12">
              <div className="flex flex-col justify-between p-8 sm:p-10 lg:col-span-7 print:col-span-7">
                <div>
                  <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                    Path to Mainnet: 6-Week Launch (~$18k Grant Scope)
                  </h2>
                  <p className="mt-2 text-sm text-[#54524E]">
                    Core contracts, proxy, CLI, Postgres &amp; console already work live on Testnet. Three focused upgrades take Fuse to real users on Mainnet:
                  </p>

                  <div className="mt-5 space-y-3">
                    {[
                      {
                        phase: '1 · KMS / HSM Custody (~$6,000)',
                        desc: 'Upgrade per-guard encrypted keypairs into cloud KMS/HSM enclaves with user-funded CCD & USDR allowances.',
                      },
                      {
                        phase: '2 · Contract Audit & Mainnet Deploy (~$7,500)',
                        desc: 'Third-party security audit of the ~200-line fuse-breaker contract, multi-sig reset controls & Mainnet launch.',
                      },
                      {
                        phase: '3 · Mainnet Nodes, Sponsor Pool & SDKs (~$4,500)',
                        desc: 'Dedicated Mainnet gRPC node, initial gas-sponsor liquidity & native templates for AI coding and fintech teams.',
                      },
                    ].map((row) => (
                      <div key={row.phase} className="border border-[#DAD6CD] bg-[#FBF6ED] p-3.5">
                        <div className="mono text-xs font-bold text-[#3A4FD1]">{row.phase}</div>
                        <p className="mt-1 text-xs text-[#54524E]">{row.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-5 text-xs text-[#6B6F76]">
                  Built for AI agent builders, enterprise compliance teams (EU AI Act Art. 12/14), and x402 API sellers.
                </div>
              </div>

              <div className="relative min-h-[260px] overflow-hidden border-t border-[#DAD6CD] bg-[#FBF6ED] lg:col-span-5 print:col-span-5 lg:border-t-0 lg:border-l print:border-t-0 print:border-l">
                <img
                  src="/art/hero-temple-coast.webp"
                  alt="Concordium Mainnet horizon illustration"
                  className="h-full w-full object-cover object-center"
                />
              </div>
            </div>
          )}
    </>
  );
}
