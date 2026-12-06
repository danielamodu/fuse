'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { triggerHaptic } from '@/lib/ux';
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  OctagonAlert,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { SiteFooter } from './SiteFooter';
import { SiteNav } from './SiteNav';

function Reveal({
  children,
  className = '',
  delayMs = 0,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.12 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`reveal-base ${visible ? 'reveal-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

/** Counts up to `to` once the number scrolls into view */
function CountUp({
  to,
  suffix = '',
  durationMs = 1400,
}: {
  to: number;
  suffix?: string;
  durationMs?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') {
      setValue(to);
      return;
    }

    let raf = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / durationMs);
          const eased = 1 - Math.pow(1 - t, 3);
          setValue(Math.round(to * eased));
          if (t < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to, durationMs]);

  return (
    <span ref={ref} className="tabular">
      {value.toLocaleString('en-US')}
      {suffix}
    </span>
  );
}

type FeatureKey = 'scams' | 'limits' | 'killswitch';
const FEATURE_KEYS: FeatureKey[] = ['scams', 'limits', 'killswitch'];
type FlowScenarioKey = 'settled' | 'injection' | 'stepup' | 'kill';
type HeroDemoState = 'armed' | 'paid' | 'tripped' | 'killed';

const WRAP_COMMAND = 'npx fuse-agent';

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
    art: string;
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
    art: '/art/crimson-colosseum.webp',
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
    art: '/art/hero-parthenon.webp',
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
    art: '/art/athena-guard.webp',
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
    steps: ['Agent requests data', 'Recipient is verified', 'Under your limit', 'Paid safely'],
    summary:
      'The seller is verified and the price is within your limit. Fuse pays automatically — with zero extra gas fees — and saves a receipt.',
    explorerLabel: 'See live payment receipt',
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
    explorerLabel: 'See live block on-chain',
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
    explorerLabel: 'View live contract',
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
    explorerLabel: 'See live kill switch tx',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf',
  },
};

function GridDividerBand({
  indigoCell = 2,
  coralCell = 9,
  amberCell = 5,
}: {
  indigoCell?: number;
  coralCell?: number;
  amberCell?: number;
}) {
  return (
    <div className="border-y border-[#DAD6CD] bg-[#F3F1EC]">
      <div className="rail-frame grid h-20 grid-cols-6 gap-px bg-[#DAD6CD] sm:h-28 lg:h-32 lg:grid-cols-12">
        {Array.from({ length: 12 }).map((_, idx) => {
          const isIndigo = idx === indigoCell;
          const isCoral = idx === coralCell;
          const isAmber = idx === amberCell;
          return (
            <div
              key={idx}
              className={`${idx >= 6 ? 'hidden lg:block' : ''} ${
                isIndigo
                  ? 'bg-[#3A4FD1]'
                  : isCoral
                    ? 'relative bg-[#EFEBE2]'
                    : isAmber
                      ? 'relative bg-[#FBF6ED]'
                      : 'bg-[#F3F1EC]'
              }`}
            >
              {isCoral && <div className="absolute inset-x-0 bottom-0 h-3.5 bg-[#E2664B]" />}
              {isAmber && <div className="absolute top-0 right-0 h-4 w-4 bg-[#E0A23A]" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Animated pixel horizon: blocks rise into place, sparkles twinkle, a scanner sweeps across */
function PixelHorizonArt() {
  const blocks: Array<[number, number, number, number, string]> = [
    [40, 48, 90, 28, '#3A4FD1'],
    [70, 28, 40, 20, '#3A4FD1'],
    [130, 60, 60, 16, '#4C93C9'],
    [240, 62, 80, 14, '#E2664B'],
    [260, 50, 35, 12, '#E0A23A'],
    [410, 42, 120, 34, '#3A4FD1'],
    [445, 20, 55, 22, '#3A4FD1'],
    [465, 6, 20, 14, '#E0A23A'],
    [650, 56, 110, 20, '#6E8A6A'],
    [680, 38, 50, 18, '#6E8A6A'],
    [760, 64, 60, 12, '#E2664B'],
    [900, 36, 140, 40, '#E2664B'],
    [935, 18, 65, 18, '#E2664B'],
    [955, 6, 24, 12, '#FFE7C7'],
    [1080, 54, 80, 22, '#3A4FD1'],
    [1105, 38, 35, 16, '#4C93C9'],
  ];
  const sparkles: Array<[number, number, string]> = [
    [180, 24, '#3A4FD1'],
    [360, 32, '#E2664B'],
    [605, 22, '#4C93C9'],
    [835, 28, '#E0A23A'],
    [1040, 18, '#6E8A6A'],
  ];

  return (
    <div className="pointer-events-none relative select-none overflow-hidden" aria-hidden="true">
      <svg viewBox="0 0 1200 110" className="h-14 w-full sm:h-24" preserveAspectRatio="none">
        <rect x="0" y="76" width="1200" height="34" fill="#1F1E1C" />
        {blocks.map(([x, y, w, h, fill], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width={w}
            height={h}
            fill={fill}
            className="pixel-rise"
            style={{ animationDelay: `${300 + i * 70}ms` }}
          />
        ))}
        {sparkles.map(([x, y, fill], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width="8"
            height="8"
            fill={fill}
            className="pixel-twinkle"
            style={{ animationDelay: `${i * 450}ms` }}
          />
        ))}
        <rect x="0" y="76" width="60" height="3" fill="#E0A23A" className="pixel-scan" />
      </svg>
    </div>
  );
}

/** Retro pixel-art hardware monitor + locked key illustration */
function RetroVaultIllustration() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="corner-ticks border border-[#1F1E1C] bg-[#FFFFFF] p-6 sm:p-8">
        <div className="corner-ticks-bottom">
          {/* Top mini status bar */}
          <div className="mono mb-5 flex items-center justify-between border-b border-[#DAD6CD] pb-3 text-[10px] font-semibold uppercase tracking-widest text-[#6B6F76]">
            <span>HARDWARE VAULT · KEYS SEALED</span>
            <span className="h-2 w-2 bg-[#6E8A6A]" />
          </div>

          <div className="relative flex items-center justify-between gap-4 py-2">
            {/* Floating Outside AI Cursor */}
            <div className="animate-cursor-float flex flex-col items-center border border-[#DAD6CD] bg-[#F3F1EC] px-3 py-3 text-center">
              <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
                <rect x="4" y="4" width="28" height="28" fill="#EFEBE2" stroke="#1F1E1C" strokeWidth="1.5" />
                <rect x="11" y="13" width="4" height="4" fill="#1F1E1C" />
                <rect x="21" y="13" width="4" height="4" fill="#1F1E1C" />
                <rect x="12" y="22" width="12" height="3" fill="#E2664B" />
              </svg>
              <span className="mono mt-2 text-[9px] font-bold uppercase text-[#6B6F76]">AI AGENT</span>
              <span className="mono mt-0.5 bg-[#FFE4E1] px-1.5 py-0.5 text-[9px] font-bold text-[#C23B3B]">
                NO KEY
              </span>
            </div>

            {/* Wall / Breaker Bar */}
            <div className="flex flex-col items-center gap-1">
              <div className="h-10 w-1 bg-[#3A4FD1]" />
              <div className="mono border border-[#3A4FD1] bg-[#E4EBFE] px-2 py-0.5 text-[9px] font-bold text-[#3A4FD1]">
                WALL
              </div>
              <div className="h-10 w-1 bg-[#3A4FD1]" />
            </div>

            {/* Locked Retro Monitor Holding Wallet Key */}
            <div className="flex flex-col items-center border border-[#1F1E1C] bg-[#FBF6ED] px-4 py-3 text-center shadow-[3px_3px_0px_#3A4FD1]">
              <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
                {/* Monitor shell */}
                <rect x="4" y="4" width="36" height="28" fill="#1F1E1C" />
                <rect x="8" y="8" width="28" height="20" fill="#E4EBFE" />
                {/* Pixel padlock inside screen */}
                <rect x="17" y="13" width="10" height="4" stroke="#3A4FD1" strokeWidth="2" />
                <rect x="15" y="17" width="14" height="8" fill="#3A4FD1" />
                <rect x="21" y="20" width="2" height="3" fill="#FFFFFF" />
                {/* Stand */}
                <rect x="18" y="32" width="8" height="4" fill="#1F1E1C" />
                <rect x="12" y="36" width="20" height="3" fill="#1F1E1C" />
              </svg>
              <span className="mono mt-2 text-[9px] font-bold uppercase text-[#1F1E1C]">FUSE VAULT</span>
              <span className="mono mt-0.5 bg-[#DEF2DB] px-1.5 py-0.5 text-[9px] font-bold text-[#2E402C]">
                KEY SAFE
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const SAFETY_CARDS = [
  {
    title: 'Stops fake payment links',
    desc: 'Checks every seller identity on Concordium before signing.',
    wireframe: (
      <svg viewBox="0 0 180 68" className="h-16 w-full" fill="none" aria-hidden="true">
        <rect x="6" y="10" width="104" height="48" fill="#FFFFFF" stroke="#DAD6CD" />
        <rect x="14" y="20" width="60" height="6" fill="#EFEBE2" />
        <rect x="14" y="32" width="86" height="14" fill="#FFE4E1" />
        <text x="20" y="42" fill="#C23B3B" fontSize="8" fontFamily="monospace" fontWeight="700">
          FAKE PAYTO ×
        </text>
        <rect x="124" y="16" width="48" height="36" fill="#1F1E1C" />
        <path d="M148 24 L158 29 V38 C158 43 148 47 148 47 C148 47 138 43 138 38 V29 L148 24 Z" fill="#3A4FD1" />
      </svg>
    ),
  },
  {
    title: 'Hard spending caps',
    desc: 'Set daily and per-payment limits your AI can never bypass.',
    wireframe: (
      <svg viewBox="0 0 180 68" className="h-16 w-full" fill="none" aria-hidden="true">
        <rect x="10" y="16" width="160" height="36" fill="#FFFFFF" stroke="#DAD6CD" />
        <rect x="20" y="28" width="140" height="8" fill="#EFEBE2" />
        <rect x="20" y="28" width="92" height="8" fill="#3A4FD1" />
        <rect x="110" y="23" width="6" height="18" fill="#E2664B" />
        <text x="20" y="22" fill="#6B6F76" fontSize="7" fontFamily="monospace" fontWeight="700">
          CAP: 50 CCD
        </text>
      </svg>
    ),
  },
  {
    title: 'Stops runaway loops',
    desc: 'Speed limits catch buggy bots before they burn your wallet.',
    wireframe: (
      <svg viewBox="0 0 180 68" className="h-16 w-full" fill="none" aria-hidden="true">
        <rect x="12" y="14" width="38" height="40" fill="#DEF2DB" stroke="#6E8A6A" />
        <rect x="58" y="14" width="38" height="40" fill="#DEF2DB" stroke="#6E8A6A" />
        <rect x="104" y="14" width="64" height="40" fill="#FFE4E1" stroke="#C23B3B" />
        <text x="24" y="37" fill="#2E402C" fontSize="9" fontFamily="monospace" fontWeight="700">
          #1
        </text>
        <text x="70" y="37" fill="#2E402C" fontSize="9" fontFamily="monospace" fontWeight="700">
          #2
        </text>
        <text x="113" y="37" fill="#C23B3B" fontSize="8" fontFamily="monospace" fontWeight="700">
          BURST!
        </text>
      </svg>
    ),
  },
  {
    title: 'Ask-a-human button',
    desc: 'Big payments pause until you click Approve in one tap.',
    wireframe: (
      <svg viewBox="0 0 180 68" className="h-16 w-full" fill="none" aria-hidden="true">
        <rect x="12" y="12" width="156" height="44" fill="#FFFFFF" stroke="#DAD6CD" />
        <rect x="22" y="22" width="64" height="24" rx="12" fill="#DEF2DB" stroke="#6E8A6A" />
        <rect x="94" y="22" width="64" height="24" rx="12" fill="#FFE4E1" stroke="#C23B3B" />
        <text x="34" y="37" fill="#2E402C" fontSize="8" fontFamily="monospace" fontWeight="700">
          APPROVE
        </text>
        <text x="114" y="37" fill="#C23B3B" fontSize="8" fontFamily="monospace" fontWeight="700">
          DENY
        </text>
      </svg>
    ),
  },
  {
    title: 'One-click Kill Switch',
    desc: 'Freeze your agent on Concordium so nothing can restart it.',
    wireframe: (
      <svg viewBox="0 0 180 68" className="h-16 w-full" fill="none" aria-hidden="true">
        <rect x="20" y="14" width="140" height="40" rx="20" fill="#C23B3B" />
        <rect x="26" y="20" width="28" height="28" rx="14" fill="#FFFFFF" />
        <text x="64" y="38" fill="#FFFFFF" fontSize="9" fontFamily="monospace" fontWeight="700">
          KILL ON-CHAIN
        </text>
      </svg>
    ),
  },
  {
    title: 'Tamper-proof receipts',
    desc: 'Exportable audit logs signed after every single action.',
    wireframe: (
      <svg viewBox="0 0 180 68" className="h-16 w-full" fill="none" aria-hidden="true">
        <rect x="14" y="16" width="42" height="36" fill="#E4EBFE" stroke="#3A4FD1" />
        <line x1="56" y1="34" x2="68" y2="34" stroke="#1F1E1C" strokeWidth="2" />
        <rect x="68" y="16" width="42" height="36" fill="#E4EBFE" stroke="#3A4FD1" />
        <line x1="110" y1="34" x2="122" y2="34" stroke="#1F1E1C" strokeWidth="2" />
        <rect x="122" y="16" width="44" height="36" fill="#DEF2DB" stroke="#6E8A6A" />
        <text x="24" y="37" fill="#3A4FD1" fontSize="8" fontFamily="monospace" fontWeight="700">
          #01
        </text>
        <text x="78" y="37" fill="#3A4FD1" fontSize="8" fontFamily="monospace" fontWeight="700">
          #02
        </text>
        <text x="129" y="37" fill="#2E402C" fontSize="8" fontFamily="monospace" fontWeight="700">
          VALID
        </text>
      </svg>
    ),
  },
];

const FEATURE_CYCLE_MS = 6000;

export function LandingPage() {
  const [copiedWrap, setCopiedWrap] = useState(false);
  const [activeFeature, setActiveFeature] = useState<FeatureKey>('scams');
  const [isFeaturePaused, setIsFeaturePaused] = useState(false);
  const [featureProgress, setFeatureProgress] = useState(0);
  const featureElapsedRef = useRef(0);
  const [activeFlow, setActiveFlow] = useState<FlowScenarioKey>('settled');
  const [heroDemo, setHeroDemo] = useState<HeroDemoState>('armed');

  useEffect(() => {
    ['/art/crimson-colosseum.webp', '/art/hero-parthenon.webp', '/art/athena-guard.webp'].forEach(
      (src) => {
        const img = new window.Image();
        img.src = src;
        void img.decode?.().catch(() => {});
      },
    );
  }, []);

  useEffect(() => {
    if (isFeaturePaused) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(now - lastTs, 120);
      lastTs = now;
      featureElapsedRef.current += dt;

      if (featureElapsedRef.current >= FEATURE_CYCLE_MS) {
        featureElapsedRef.current = 0;
        setFeatureProgress(0);
        setActiveFeature((cur) => {
          const idx = FEATURE_KEYS.indexOf(cur);
          return FEATURE_KEYS[(idx + 1) % FEATURE_KEYS.length]!;
        });
      } else {
        setFeatureProgress((featureElapsedRef.current / FEATURE_CYCLE_MS) * 100);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isFeaturePaused]);

  function handleSelectFeature(key: FeatureKey) {
    triggerHaptic('light');
    featureElapsedRef.current = 0;
    setFeatureProgress(0);
    setActiveFeature(key);
  }

  async function handleCopyWrap() {
    await navigator.clipboard.writeText(WRAP_COMMAND);
    setCopiedWrap(true);
    setTimeout(() => setCopiedWrap(false), 1800);
  }

  const flow = FLOW_SCENARIOS[activeFlow];

  const isBreakerClosed = heroDemo === 'armed' || heroDemo === 'paid';

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />

      {/* FULL-SCREEN HERO BAND */}
      <section className="relative border-b border-[#DAD6CD]">
        <div className="rail-frame relative flex min-h-[calc(100svh-3.5rem)] flex-col justify-between overflow-hidden bg-[#F3F1EC] px-5 py-14 sm:px-12 sm:py-20 lg:px-16 lg:py-24">
          {/* Full-bleed Halftone Temple Hero Artwork */}
          <img
            src="/art/hero-parthenon.webp"
            alt="Classical halftone temple artwork representing Fuse on-chain protection"
            fetchPriority="high"
            decoding="sync"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right"
          />
          {/* Layered Atmospheric Paper Scrims for AAA readability on the left while spotlighting the Parthenon on the right */}
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#F3F1EC]/95 via-[#F3F1EC]/88 to-[#F3F1EC]/55 sm:via-[#F3F1EC]/78 sm:to-[#F3F1EC]/15"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#F3F1EC]/75 via-transparent to-transparent"
            aria-hidden="true"
          />

          {/* Vertically Centered Hero Copy */}
          <div className="relative z-10 my-auto max-w-2xl text-left">
            <h1 className="font-display text-[2.35rem] leading-[1.08] font-medium tracking-[-0.035em] text-[#1F1E1C] sm:text-5xl lg:text-[4rem]">
              Spending limits &amp; a kill switch{' '}
              <span className="animate-slab-wipe mt-2 inline-block bg-[#3A4FD1] px-3 py-0.5 text-white sm:px-4 sm:py-1">
                for any AI agent.
              </span>
            </h1>

            <p
              className="animate-hero-rise mt-8 max-w-xl text-base leading-relaxed text-[#3F3E3B] sm:mt-10 sm:text-lg"
              style={{ animationDelay: '120ms' }}
            >
              Stop your AI from overspending, paying scammers, or going rogue. Set your rules once
              — freeze everything in one click.
            </p>

            <div
              className="animate-hero-rise mt-10 flex flex-col items-stretch gap-3 sm:mt-12 sm:flex-row sm:items-center sm:gap-4"
              style={{ animationDelay: '220ms' }}
            >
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
                    <span className="mono">Copied npx fuse-agent</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#3A4FD1]" />
                    <span className="mono">npx fuse-agent</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Bottom Anchor Row with Scroll Cue */}
          <div className="relative z-10 mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[#1F1E1C]/15 pt-5">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#1F1E1C]/75">
              ZERO-KEY CUSTODY · CONCORDIUM SMART CONTRACT
            </span>
            <a
              href="#breaker-demo"
              className="mono group inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-[#1F1E1C] transition-colors hover:text-[#3A4FD1]"
            >
              <span>Scroll to explore</span>
              <ArrowDown className="h-3.5 w-3.5 animate-bounce text-[#3A4FD1]" />
            </a>
          </div>
        </div>
      </section>

      {/* DEDICATED INTERACTIVE CIRCUIT BREAKER SECTION */}
      <section id="breaker-demo" className="border-b border-[#DAD6CD]">
        {/* Pixel horizon opens this section so it never collides with the hero */}
        <div className="rail-frame bg-[#F3F1EC] pt-10 sm:pt-14">
          <PixelHorizonArt />
        </div>
        <div className="rail-frame blueprint-grid px-5 py-24 sm:px-12 sm:py-32 lg:px-16">
          <Reveal>
            <div className="mx-auto max-w-4xl">
              <div className="corner-ticks border border-[#1F1E1C] bg-[#FFFFFF]">
                <div className="corner-ticks-bottom">
                  {/* Control Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DAD6CD] bg-[#FBF6ED] px-4 py-3.5 sm:px-6">
                    <div className="mono flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#1F1E1C]">
                      <Sparkles className="h-3.5 w-3.5 text-[#3A4FD1]" />
                      TRY THE CIRCUIT BREAKER LIVE
                    </div>

                    <div className="snap-strip flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setHeroDemo('paid');
                        }}
                        className="pressable mono inline-flex shrink-0 items-center gap-1 rounded-full border border-[#6E8A6A] bg-[#DEF2DB] px-3 py-1.5 text-[10px] font-bold uppercase text-[#2E402C]"
                      >
                        <Zap className="h-3 w-3" /> Safe Payment
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('warning');
                          setHeroDemo('tripped');
                        }}
                        className="pressable mono inline-flex shrink-0 items-center gap-1 rounded-full border border-[#C23B3B] bg-[#FFE4E1] px-3 py-1.5 text-[10px] font-bold uppercase text-[#C23B3B]"
                      >
                        <OctagonAlert className="h-3 w-3" /> Scam Attack
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(heroDemo === 'killed' ? 'light' : 'warning');
                          setHeroDemo(heroDemo === 'killed' ? 'armed' : 'killed');
                        }}
                        className="pressable mono inline-flex shrink-0 items-center gap-1 rounded-full border border-[#1F1E1C] bg-[#1F1E1C] px-3 py-1.5 text-[10px] font-bold uppercase text-white transition-colors hover:bg-[#C23B3B]"
                      >
                        {heroDemo === 'killed' ? (
                          <>
                            <RotateCcw className="h-3 w-3" /> Reset Switch
                          </>
                        ) : (
                          'Flip Kill Switch'
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Live Wire + Physical Switch Visual */}
                  <div
                    key={heroDemo}
                    className={`grid grid-cols-1 items-center gap-6 bg-[#FFFFFF] px-5 py-8 sm:grid-cols-12 sm:px-8 sm:py-10 ${
                      heroDemo === 'tripped' || heroDemo === 'killed' ? 'animate-breaker-snap' : ''
                    }`}
                  >
                    {/* Left: Agent */}
                    <div className="border border-[#DAD6CD] bg-[#F3F1EC] p-4 text-center sm:col-span-3">
                      <div className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                        YOUR AI AGENT
                      </div>
                      <div className="font-display mt-1 text-base font-semibold text-[#1F1E1C]">
                        {heroDemo === 'paid'
                          ? 'Asks: Pay 0.01 CCD'
                          : heroDemo === 'tripped'
                            ? 'Hacked: Pay Scammer'
                            : heroDemo === 'killed'
                              ? 'Blocked Globally'
                              : 'Ready & Guarded'}
                      </div>
                    </div>

                    {/* Center: Breaker Switch & Animated Wire */}
                    <div className="flex flex-col items-center gap-3 sm:col-span-6">
                      <div className="relative flex w-full items-center">
                        {/* Left Wire */}
                        <div className="relative h-1 flex-1 overflow-hidden bg-[#DAD6CD]">
                          {isBreakerClosed && (
                            <div
                              className={`animate-packet absolute top-0 left-0 h-1 w-8 ${
                                heroDemo === 'paid' ? 'bg-[#6E8A6A]' : 'bg-[#3A4FD1]'
                              }`}
                            />
                          )}
                        </div>

                        {/* Tactile Breaker Core Box */}
                        <button
                          type="button"
                          onClick={() => setHeroDemo(isBreakerClosed ? 'killed' : 'armed')}
                          title="Click to flip breaker"
                          className={`mx-2 flex items-center gap-2.5 border-2 px-4 py-2 transition-all duration-300 ${
                            heroDemo === 'paid'
                              ? 'border-[#6E8A6A] bg-[#DEF2DB] text-[#2E402C]'
                              : isBreakerClosed
                                ? 'border-[#3A4FD1] bg-[#E4EBFE] text-[#3A4FD1]'
                                : 'border-[#C23B3B] bg-[#FFE4E1] text-[#C23B3B]'
                          }`}
                        >
                          <span
                            className={`h-3 w-3 ${
                              heroDemo === 'paid'
                                ? 'bg-[#6E8A6A]'
                                : isBreakerClosed
                                  ? 'bg-[#3A4FD1]'
                                  : 'bg-[#C23B3B]'
                            }`}
                          />
                          <span className="mono text-xs font-bold uppercase tracking-wider">
                            {heroDemo === 'paid'
                              ? 'CLEARED'
                              : heroDemo === 'tripped'
                                ? 'TRIPPED!'
                                : heroDemo === 'killed'
                                  ? 'KILLED!'
                                  : 'FUSE ARMED'}
                          </span>
                        </button>

                        {/* Right Wire */}
                        <div
                          className={`h-1 flex-1 transition-colors duration-300 ${
                            heroDemo === 'paid'
                              ? 'bg-[#6E8A6A]'
                              : isBreakerClosed
                                ? 'bg-[#DAD6CD]'
                                : 'bg-[#FFE4E1]'
                          }`}
                        />
                      </div>

                      <p className="mono text-center text-[11px] text-[#6B6F76]">
                        {heroDemo === 'paid' && 'Verified seller & under budget → Paid 0.01 CCD safely.'}
                        {heroDemo === 'tripped' &&
                          'Unknown address spotted → Fuse snapped shut. 0.00 CCD lost.'}
                        {heroDemo === 'killed' &&
                          'Emergency Stop flipped → All tools & payments frozen until you reset.'}
                        {heroDemo === 'armed' &&
                          'Click Safe Payment, Scam Attack, or flip the breaker switch.'}
                      </p>
                    </div>

                    {/* Right: Wallet */}
                    <div
                      className={`border p-4 text-center transition-colors duration-300 sm:col-span-3 ${
                        heroDemo === 'paid'
                          ? 'border-[#6E8A6A] bg-[#DEF2DB]'
                          : heroDemo === 'tripped' || heroDemo === 'killed'
                            ? 'border-[#C23B3B] bg-[#FFE4E1]'
                            : 'border-[#DAD6CD] bg-[#FBF6ED]'
                      }`}
                    >
                      <div className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                        YOUR WALLET
                      </div>
                      <div className="font-display mt-1 text-base font-semibold text-[#1F1E1C]">
                        {heroDemo === 'paid'
                          ? 'Receipt Saved'
                          : heroDemo === 'tripped' || heroDemo === 'killed'
                            ? '100% Protected'
                            : 'Keys Sealed'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* REAL ON-CHAIN PROOFS */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame bg-[#DAD6CD]">
          <Reveal>
            <div className="grid grid-cols-1 gap-px sm:grid-cols-2 lg:grid-cols-4">
              <a
                href="https://ccdexplorer.io/testnet/contract/13230/0"
                target="_blank"
                rel="noreferrer"
                className="group flex flex-col justify-between bg-[#FBF6ED] p-8 transition-colors duration-300 hover:bg-[#EFEBE2] sm:p-10"
              >
                <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                  <span>SMART CONTRACT</span>
                  <ExternalLink className="h-3.5 w-3.5 text-[#3A4FD1] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
                <div className="font-display mt-5 text-xl font-semibold text-[#1F1E1C] sm:text-2xl">
                  Live on Concordium
                </div>
                <div className="mono mt-2 text-xs text-[#3A4FD1]">Contract &lt;13230, 0&gt;</div>
              </a>

              <a
                href="https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6"
                target="_blank"
                rel="noreferrer"
                className="group flex flex-col justify-between bg-[#FBF6ED] p-8 transition-colors duration-300 hover:bg-[#EFEBE2] sm:p-10"
              >
                <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                  <span>VERIFIED PAYMENT</span>
                  <ExternalLink className="h-3.5 w-3.5 text-[#6E8A6A] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
                <div className="font-display mt-5 text-xl font-semibold text-[#1F1E1C] sm:text-2xl">
                  Zero gas for AI
                </div>
                <div className="mono mt-2 text-xs text-[#6E8A6A]">Tx 714a5845...cdb6</div>
              </a>

              <a
                href="https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf"
                target="_blank"
                rel="noreferrer"
                className="group flex flex-col justify-between bg-[#FBF6ED] p-8 transition-colors duration-300 hover:bg-[#EFEBE2] sm:p-10"
              >
                <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                  <span>KILL SWITCH TEST</span>
                  <ExternalLink className="h-3.5 w-3.5 text-[#C23B3B] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
                <div className="font-display mt-5 text-xl font-semibold text-[#1F1E1C] sm:text-2xl">
                  Instant freeze
                </div>
                <div className="mono mt-2 text-xs text-[#C23B3B]">Tx ce84dcce...eedf</div>
              </a>

              <Link
                href="/console"
                className="group flex flex-col justify-between bg-[#FBF6ED] p-8 transition-colors duration-300 hover:bg-[#EFEBE2] sm:p-10"
              >
                <div className="mono flex items-center justify-between text-[11px] text-[#6B6F76]">
                  <span>VERIFIED DIRECTORY</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#4C93C9] transition-transform duration-300 group-hover:translate-x-1" />
                </div>
                <div className="font-display mt-5 text-xl font-semibold text-[#1F1E1C] sm:text-2xl">
                  <CountUp to={1722} suffix="+ Agents" />
                </div>
                <div className="mono mt-2 text-xs text-[#4C93C9]">Checked before every pay</div>
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* INTERACTIVE 1/3 + 2/3 FEATURE BREAKDOWN */}
      <section id="how-it-works" className="border-b border-[#DAD6CD]">
        <div className="rail-frame">
          <div className="border-b border-[#DAD6CD] px-6 py-24 sm:px-12 sm:py-36 lg:px-16">
            <Reveal>
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                HOW IT PROTECTS YOU
              </span>
              <h2 className="font-display mt-5 max-w-2xl text-3xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-5xl">
                Clear rules that AI{' '}
                <span className="text-[#3A4FD1]">cannot talk its way past.</span>
              </h2>
            </Reveal>
          </div>

          <Reveal delayMs={100}>
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left Selector */}
              <div className="divide-y divide-[#DAD6CD] border-b border-[#DAD6CD] lg:col-span-5 lg:border-r lg:border-b-0">
                {FEATURE_KEYS.map((key) => {
                  const item = FEATURES[key];
                  const isSelected = activeFeature === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectFeature(key)}
                      className={`group pressable relative w-full cursor-pointer overflow-hidden p-8 text-left transition-colors duration-500 ease-out sm:p-11 lg:p-12 ${
                        isSelected ? 'bg-[#FFFFFF]' : 'bg-[#F3F1EC] hover:bg-[#FBF6ED]'
                      }`}
                    >
                      <span
                        className="pointer-events-none absolute top-0 left-0 h-full w-[3px] bg-[#DAD6CD]/60"
                        aria-hidden="true"
                      />
                      <span
                        className={`pointer-events-none absolute top-0 left-0 h-full w-[3px] origin-top bg-[#3A4FD1] transition-opacity duration-500 ease-out ${
                          isSelected ? 'opacity-100' : 'opacity-0'
                        }`}
                        style={{ transform: `scaleY(${isSelected ? featureProgress / 100 : 0})` }}
                        aria-hidden="true"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`mono inline-block px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${item.badgeBg} ${item.badgeText}`}
                        >
                          {item.badge}
                        </span>
                        <ChevronRight
                          className={`h-4 w-4 shrink-0 transition-all duration-200 ${
                            isSelected
                              ? 'translate-x-0.5 text-[#3A4FD1] opacity-100'
                              : 'text-[#6B6F76] opacity-40 group-hover:translate-x-0.5 group-hover:text-[#3A4FD1] group-hover:opacity-100'
                          }`}
                        />
                      </div>
                      <h3 className="font-display mt-4 text-lg font-medium text-[#1F1E1C] sm:text-xl">
                        {item.title}
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-[#6B6F76]">
                        {item.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Right Spacious Human-Readable Live Receipt */}
              <div className="flex flex-col justify-center bg-[#EFEBE2] p-6 sm:p-14 lg:col-span-7 lg:p-20">
                <div
                  className="corner-ticks border border-[#1F1E1C] bg-[#FFFFFF]"
                  onMouseEnter={() => setIsFeaturePaused(true)}
                  onMouseLeave={() => setIsFeaturePaused(false)}
                  onFocusCapture={() => setIsFeaturePaused(true)}
                  onBlurCapture={() => setIsFeaturePaused(false)}
                >
                  <div className="corner-ticks-bottom grid overflow-hidden">
                    {FEATURE_KEYS.map((key, idx) => {
                      const item = FEATURES[key];
                      const isCurrent = activeFeature === key;
                      return (
                        <div
                          key={key}
                          aria-hidden={!isCurrent}
                          className={`col-start-1 row-start-1 flex flex-col justify-between bg-[#FFFFFF] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isCurrent
                              ? 'pointer-events-auto z-10 translate-y-0 scale-100 opacity-100'
                              : 'pointer-events-none z-0 translate-y-1.5 scale-[0.992] opacity-0'
                          }`}
                        >
                          {/* Framed halftone art strip */}
                          <div className="relative h-24 overflow-hidden border-b border-[#DAD6CD] sm:h-28">
                            <img
                              src={item.art}
                              alt={item.title}
                              decoding="sync"
                              className={`h-full w-full object-cover object-center transition-transform duration-1000 ease-out ${
                                isCurrent ? 'scale-100' : 'scale-105'
                              }`}
                            />
                            <div
                              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1F1E1C]/20 via-transparent to-[#1F1E1C]/20"
                              aria-hidden="true"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] bg-[#FBF6ED] px-5 py-4 sm:px-7">
                            <div className="flex items-center gap-2.5">
                              <span className="mono text-xs font-semibold uppercase tracking-wider text-[#1F1E1C]">
                                FUSE RECEIPT
                              </span>
                              <span className="mono tabular border border-[#DAD6CD] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#6B6F76]">
                                0{idx + 1} / 0{FEATURE_KEYS.length}
                              </span>
                            </div>
                            <span
                              className={`mono px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                item.statusTone === 'crimson'
                                  ? 'bg-[#FFE4E1] text-[#C23B3B]'
                                  : item.statusTone === 'sage'
                                    ? 'bg-[#DEF2DB] text-[#2E402C]'
                                    : 'bg-[#E4EBFE] text-[#3A4FD1]'
                              }`}
                            >
                              {item.statusLabel}
                            </span>
                          </div>

                          <div className="divide-y divide-[#DAD6CD] px-5 sm:px-7">
                            {item.rows.map((row) => (
                              <div
                                key={row.label}
                                className="flex flex-col gap-1 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-6"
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

                          <div className="flex flex-col items-start justify-between gap-3 border-t border-[#DAD6CD] bg-[#F3F1EC] px-5 py-4 text-xs text-[#6B6F76] sm:flex-row sm:items-center sm:px-7">
                            <span>{item.footerNote}</span>
                            <Link
                              href="/console"
                              className="mono inline-flex shrink-0 items-center gap-1 font-semibold text-[#3A4FD1] hover:underline"
                            >
                              Try this in Console <Play className="h-3 w-3" />
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <GridDividerBand indigoCell={1} coralCell={10} amberCell={6} />

      {/* ZERO-KEY SECTION WITH SUBTLE HALFTONE BACKDROP + RETRO HARDWARE ILLUSTRATION */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame grid grid-cols-1 lg:grid-cols-12">
          <div className="border-b border-[#DAD6CD] px-6 py-24 sm:p-16 sm:py-36 lg:col-span-6 lg:border-r lg:border-b-0 lg:px-20 lg:py-36">
            <Reveal>
              <h2 className="font-display text-2xl leading-[1.2] font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl">
                <span className="bg-[#FFE7C7] px-2.5 py-1">
                  Your AI never holds your wallet.
                </span>
              </h2>
              <p className="mt-8 max-w-md text-sm leading-relaxed text-[#54524E] sm:text-base">
                Even the smartest AI can be tricked by a malicious website. Keeping your signing
                keys out of the AI makes wallet theft impossible.
              </p>

              <ul className="mt-10 space-y-5 text-sm font-medium text-[#1F1E1C]">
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
            </Reveal>
          </div>

          <div className="relative flex items-center justify-center overflow-hidden bg-[#FBF6ED] px-6 py-24 sm:p-16 sm:py-36 lg:col-span-6 lg:p-20 lg:py-36">
            <img
              src="/art/athena-guard.webp"
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-20 mix-blend-multiply"
            />
            <Reveal delayMs={120} className="relative z-10 w-full">
              <RetroVaultIllustration />
            </Reveal>
          </div>
        </div>
      </section>

      {/* PLAYFUL 6-CARD MICRO-WIREFRAME BENTO GRID */}
      <section className="border-b border-[#DAD6CD]">
        <div className="rail-frame">
          <div className="border-b border-[#DAD6CD] px-6 py-24 sm:px-12 sm:py-36 lg:px-16">
            <Reveal>
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#E2664B]">
                EVERY GUARDRAIL INCLUDED
              </span>
              <h2 className="font-display mt-5 max-w-2xl text-3xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-5xl">
                Built for real-world AI safety.
              </h2>
            </Reveal>
          </div>

          <Reveal delayMs={100}>
            <div className="grid grid-cols-1 gap-px bg-[#DAD6CD] sm:grid-cols-2 lg:grid-cols-3">
              {SAFETY_CARDS.map((card) => (
                <div
                  key={card.title}
                  className="group flex flex-col justify-between bg-[#F3F1EC] p-9 transition-colors duration-300 hover:bg-[#FFFFFF] sm:p-12"
                >
                  <div className="mb-9 origin-left transition-transform duration-500 ease-out group-hover:-translate-y-1 group-hover:scale-[1.04]">
                    {card.wireframe}
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-medium text-[#1F1E1C]">
                      {card.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#6B6F76]">{card.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* INTERACTIVE SCENARIOS */}
      <section id="scenarios" className="border-b border-[#DAD6CD]">
        <div className="rail-frame px-6 py-24 sm:px-12 sm:py-36 lg:px-16">
          <Reveal>
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div>
                <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                  LIVE EXAMPLES
                </span>
                <h2 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-4xl">
                  See how Fuse reacts in real time.
                </h2>
              </div>

              <div className="snap-strip flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
                {(Object.keys(FLOW_SCENARIOS) as FlowScenarioKey[]).map((k) => {
                  const active = activeFlow === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setActiveFlow(k);
                      }}
                      className={`pressable shrink-0 rounded-full border px-4 py-2 text-xs font-medium ${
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
          </Reveal>

          <Reveal delayMs={100}>
            <div className="mt-12 border border-[#DAD6CD] bg-[#FBF6ED] p-6 sm:p-12 lg:p-14">
              <div key={activeFlow} className="animate-panel-enter">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {flow.steps.map((label, idx) => (
                    <div
                      key={label}
                      className="animate-panel-enter border border-[#3A4FD1] bg-[#FFFFFF] p-6 shadow-[3px_3px_0px_#3A4FD1] transition-all duration-300 hover:-translate-y-1 hover:shadow-[5px_5px_0px_#3A4FD1]"
                      style={{ animationDelay: `${idx * 110}ms` }}
                    >
                      <div className="mono text-[11px] font-bold text-[#3A4FD1]">0{idx + 1}</div>
                      <div className="font-display mt-2.5 text-base font-semibold text-[#1F1E1C]">
                        {label}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-10 flex flex-col items-start justify-between gap-6 border-t border-[#DAD6CD] pt-8 lg:flex-row lg:items-center">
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
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <GridDividerBand indigoCell={4} coralCell={8} amberCell={1} />

      {/* STAT TILES & CLOSING CTA */}
      <section id="proofs" className="border-b border-[#DAD6CD]">
        <div className="rail-frame">
          <Reveal>
            <div className="grid grid-cols-1 gap-px bg-[#DAD6CD] sm:grid-cols-2 lg:grid-cols-4">
              <div className="bg-[#E4EBFE] p-9 sm:p-12">
                <div className="font-display text-3xl font-semibold tracking-tight text-[#1F1E1C] sm:text-4xl">
                  &lt;13230,0&gt;
                </div>
                <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#3245AC]">
                  ON-CHAIN SMART CONTRACT
                </div>
              </div>

              <div className="bg-[#DEF2DB] p-9 sm:p-12">
                <div className="font-display text-3xl font-semibold tracking-tight text-[#1F1E1C] sm:text-4xl">
                  <CountUp to={37} suffix=" / 37" />
                </div>
                <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#2E402C]">
                  ATTACK TESTS PASSED
                </div>
              </div>

              <div className="bg-[#FFE7C7] p-9 sm:p-12">
                <div className="font-display text-3xl font-semibold tracking-tight text-[#1F1E1C] sm:text-4xl">
                  <CountUp to={1722} suffix="+" />
                </div>
                <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#6F4A03]">
                  VERIFIED TESTNET AGENTS
                </div>
              </div>

              <div className="bg-[#FFE4E1] p-9 sm:p-12">
                <div className="font-display text-3xl font-semibold tracking-tight text-[#1F1E1C] sm:text-4xl">
                  0 Keys
                </div>
                <div className="mono mt-3 text-[11px] font-semibold uppercase tracking-widest text-[#912727]">
                  EXPOSED TO THE AI
                </div>
              </div>
            </div>
          </Reveal>

          <div className="blueprint-grid relative overflow-hidden border-t border-[#DAD6CD] bg-[#F3F1EC] px-6 py-24 text-center sm:px-12 sm:py-36">
            <img
              src="/art/hero-temple-coast.webp"
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-35"
            />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#F3F1EC]/95 via-[#F3F1EC]/80 to-[#F3F1EC]/90"
              aria-hidden="true"
            />

            <Reveal className="relative z-10">
              <div className="mono inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-[#6B6F76]">
                <ShieldCheck className="h-4 w-4 text-[#3A4FD1]" />
                TRY IT LIVE RIGHT NOW
              </div>
              <h2 className="font-display mx-auto mt-6 max-w-xl text-3xl font-medium tracking-[-0.03em] text-[#1F1E1C] sm:text-5xl">
                Put a safety switch on your AI in 30 seconds.
              </h2>
              <div className="mt-11 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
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
            </Reveal>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
