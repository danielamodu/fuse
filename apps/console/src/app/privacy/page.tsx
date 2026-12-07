import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, ExternalLink, EyeOff, ShieldCheck } from 'lucide-react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';

export const metadata: Metadata = {
  title: 'Privacy Policy — Fuse',
  description:
    'Plain-English privacy policy explaining what data Fuse sees when guarding autonomous AI agents, zero-PII Web3 ID verification, non-custodial wallet keys, and Concordium <13230, 0> audit proofs.',
};

interface LegalSection {
  num: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const FUSE_SEES = [
  'Requested payment amount, asset, and target counterparty address or endpoint URL',
  'Scoped agent identifier (fuse_sk_ prefix) and wallet owner address tied to your guard',
  'Policy evaluation outcome (Allowed, Paused for Human Approval, or Blocked) and timestamp',
  'Public on-chain guard status, emergency lock state, and SHA-256 audit roots on <13230, 0>',
];

const FUSE_NEVER_SEES = [
  'Your Concordium wallet private keys, recovery phrase, or signing secrets',
  'Personal identifiers like email addresses, passwords, phone numbers, or raw ID documents',
  'Full AI chat histories or unrelated workspace files that never touch a payment or guarded tool call',
  'Any model training dataset: Fuse never trains AI models on your prompts, tools, or spending history',
];

const SECTIONS: LegalSection[] = [
  {
    num: '01',
    title: 'What Fuse Is & Who This Policy Covers',
    paragraphs: [
      'Fuse is a security and spending control layer built specifically for autonomous AI agents—such as Claude, Cursor, custom Node/TypeScript scripts, or MCP-connected workflows using the fuse-agent package.',
      'Instead of handing an AI agent raw access to your wallet or unrestricted payment credentials, Fuse sits cleanly between three parties: (1) you, the human operator who owns the wallet and defines the rules; (2) your AI agent, which requests payments or paid tool calls; and (3) external services or x402 sellers that receive those payments.',
      'This Privacy Policy explains in plain English what information moves through that middle guardrail layer, what gets stored permanently on the Concordium blockchain, and what never leaves your device.',
    ],
  },
  {
    num: '02',
    title: 'Zero-PII Human Verification (Concordium Web3 ID)',
    paragraphs: [
      'Most financial dashboards require an email signup, password, phone verification, or uploaded identity documents. Fuse takes the opposite approach using Concordium Web3 ID zero-knowledge proofs and cryptographic wallet signatures.',
      'When you connect your wallet or verify ownership of a guard, Fuse confirms mathematical proof of your wallet control and optional zero-knowledge eligibility checks without ever receiving, collecting, or storing your legal name, email address, home address, or government ID.',
    ],
  },
  {
    num: '03',
    title: 'What Data Your AI Agent Sends Through Fuse',
    paragraphs: [
      'When your AI agent tries to pay for an API call, fetch a paid dataset, or invoke a guarded MCP tool via fuse-agent, it routes only the payment and policy check request through the Fuse proxy—not your full conversation transcript with an LLM.',
      'We inspect the minimum structured fields needed to decide whether a transaction respects your rules before any money can move, and we strictly commit to never using your agent activity or requests to train AI models.',
    ],
    bullets: [
      'Payment metadata: amount requested, asset type, destination Concordium address or x402 URL, and optional agent-supplied memo or reason.',
      'Rule context: which guard policy applies (per-transaction limit, daily cap, human step-up threshold, or allowlist) and current cycle usage.',
      'Execution verdict: whether Fuse approved automatically, paused the agent for your manual approval, or blocked the transfer.',
      'Strict No-Training Guarantee: Fuse is deterministic infrastructure, not an AI model provider. Your prompts, URLs, and policy records are never sold or fed into model training pipelines.',
    ],
  },
  {
    num: '04',
    title: 'Non-Custodial Wallet Keys & Scoped Agent Keys',
    paragraphs: [
      'Your Concordium wallet private keys never leave your browser wallet extension or local signing environment. Fuse never asks for your seed phrase and has zero capability to sweep your wallet or change your rules without your signature.',
      'When you pair an AI agent, you issue a scoped agent key (prefixed with fuse_sk_). That key represents bounded delegated permission—capped by your daily budget, counterparty list, and on-chain pause status—and can be rotated or permanently frozen from the Operator Console in one action.',
    ],
  },
  {
    num: '05',
    title: 'Public On-Chain Data on Concordium (<13230, 0>)',
    paragraphs: [
      'Blockchains are public and permanent by design, so Fuse is carefully engineered to put only verification state and cryptographic commitments on Concordium Testnet contract <13230, 0>, while keeping readable operational details off-chain.',
      'Specifically, if an Emergency Stop (Kill Switch) is triggered or a policy root is anchored, anyone inspecting a Concordium explorer can verify that your guard is locked or verify a SHA-256 hash—without seeing human identity details, prompts, or private workspace context.',
    ],
    bullets: [
      'Visible on-chain: guard registration status, pause/kill-switch state, owner public address, and SHA-256 hashes of audit batches.',
      'Never placed on-chain: emails, personal attributes, full LLM prompts, API payloads, or secret fuse_sk_ tokens.',
    ],
  },
  {
    num: '06',
    title: 'Prompt-Injection & Counterparty Checks (CIS-8004)',
    paragraphs: [
      'One of the biggest risks with AI agents is indirect prompt injection: an external webpage, README, or tool response tricks the AI into sending funds to an attacker-controlled address.',
      'To stop this automatically, Fuse checks destination addresses and domains against your allowlist and the CIS-8004 identity/reputation registry before any transaction is signed. When a suspicious or unverified recipient is caught, Fuse logs the blocked destination and reason so you can audit the attempted attack in your Activity Feed.',
    ],
  },
  {
    num: '07',
    title: 'Audit Logs, Receipts & EU AI Act Article 12 Exports',
    paragraphs: [
      'Every decision Fuse makes—whether an autonomous micro-payment succeeded, paused for human step-up confirmation, or got stopped by a security rule—generates a structured audit receipt tied to your guard.',
      'These records allow engineers, teams, and compliance reviewers to inspect why an AI agent spent funds, trace every tool call chronologically, and export tamper-evident audit logs consistent with EU AI Act Article 12 record-keeping standards.',
    ],
  },
  {
    num: '08',
    title: 'Alerts, Browser Storage & Zero Ad Tracking',
    paragraphs: [
      'If you optionally configure webhook or Telegram alerts for paused step-up approvals or kill-switch triggers, Fuse sends those notifications only to the destination you supply.',
      'In the Operator Console, we use essential session authentication storage so you remain signed in while reviewing approvals, plus browser localStorage for local interface state (such as active dashboard tabs, filter choices, and confirmation settings). Fuse sets zero advertising cookies and loads zero third-party behavioral trackers.',
    ],
  },
  {
    num: '09',
    title: 'Infrastructure, Subprocessors & Self-Hosting Option',
    paragraphs: [
      'Running a request through hosted Fuse infrastructure involves communication with Concordium Testnet gRPC nodes, the CIS-8004 registry endpoints, and cloud application hosting (such as Vercel and proxy API servers) strictly to evaluate policies and relay approved transactions.',
      'If your organization requires strict air-gapped or private network isolation, every core component of Fuse—including the console, spend-policy proxy, and fuse-agent MCP server—is open-source under the MIT License so you can inspect and self-host it entirely on your own servers.',
    ],
  },
  {
    num: '10',
    title: 'Updates & Open-Source Security Contact',
    paragraphs: [
      'As Fuse progresses from Concordium Testnet toward broader production deployments, we may update this Privacy Policy to reflect new protocol capabilities, data export controls, or storage defaults, updating the effective date shown at the top of this document.',
      'Because Fuse is open source, you can verify how data is handled directly in code or reach out regarding privacy questions or security vulnerabilities through our GitHub repository.',
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />

      <main className="flex-1">
        {/* Blueprint Header Band */}
        <section className="blueprint-grid border-b border-[#DAD6CD] bg-[#F3F1EC]">
          <div className="rail-frame px-5 py-12 sm:px-10 sm:py-16">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#3A4FD1]">
                LEGAL · PRIVACY POLICY
              </span>
              <span className="mono border border-[#DAD6CD] bg-[#FFFFFF] px-2.5 py-1 text-[11px] text-[#6D6C69]">
                EFFECTIVE DECEMBER 2026
              </span>
            </div>

            <h1 className="font-display mt-4 max-w-3xl text-3xl font-semibold tracking-[-0.03em] text-[#1F1E1C] sm:text-5xl">
              Privacy Policy
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#6D6C69] sm:text-lg">
              Fuse is built to give AI agents strict financial guardrails without invading your
              privacy. Here is exactly what our proxy inspects to keep your funds safe, what goes
              on Concordium Testnet, and what we never collect or train on.
            </p>

            {/* 2-Column Plain-English Boundary Matrix */}
            <div className="corner-ticks mt-8 border border-[#DAD6CD] bg-[#FFFFFF]">
              <div className="corner-ticks-bottom grid grid-cols-1 divide-y divide-[#DAD6CD] md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="bg-[#FBF6ED] p-6">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center border border-[#DAD6CD] bg-[#FFFFFF] text-[#3A4FD1]">
                      <ShieldCheck className="h-4 w-4" />
                    </span>
                    <h2 className="mono text-[11px] font-semibold uppercase tracking-widest text-[#1F1E1C]">
                      WHAT FUSE SEES (TO GUARD YOUR AGENT)
                    </h2>
                  </div>
                  <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#6D6C69]">
                    {FUSE_SEES.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#3A4FD1]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-[#FFFFFF] p-6">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center border border-[#DAD6CD] bg-[#F3F1EC] text-[#1F1E1C]">
                      <EyeOff className="h-4 w-4" />
                    </span>
                    <h2 className="mono text-[11px] font-semibold uppercase tracking-widest text-[#1F1E1C]">
                      WHAT FUSE NEVER COLLECTS OR DOES
                    </h2>
                  </div>
                  <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#6D6C69]">
                    {FUSE_NEVER_SEES.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <span className="mono mt-0.5 text-xs font-semibold text-[#1F1E1C]">—</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Structured Legal Clauses */}
        <section className="bg-[#F3F1EC]">
          <div className="rail-frame px-5 py-12 sm:px-10 sm:py-16">
            <div className="corner-ticks border border-[#DAD6CD] bg-[#FFFFFF]">
              <div className="corner-ticks-bottom divide-y divide-[#DAD6CD]">
                {SECTIONS.map((section) => (
                  <article
                    key={section.num}
                    className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-12 sm:gap-8 sm:p-8"
                  >
                    <div className="sm:col-span-4">
                      <span className="mono text-[11px] font-semibold tracking-widest text-[#3A4FD1]">
                        SECTION {section.num}
                      </span>
                      <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#1F1E1C]">
                        {section.title}
                      </h2>
                    </div>

                    <div className="space-y-3.5 text-sm leading-relaxed text-[#6D6C69] sm:col-span-8 sm:text-[15px]">
                      {section.paragraphs.map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}

                      {section.bullets && (
                        <ul className="mt-2 space-y-2 border-l-2 border-[#DAD6CD] pl-4 text-sm text-[#1F1E1C]">
                          {section.bullets.map((bullet, idx) => (
                            <li key={idx} className="leading-relaxed">
                              {bullet}
                            </li>
                          ))}
                        </ul>
                      )}

                      {section.num === '10' && (
                        <div className="pt-2">
                          <a
                            href="https://github.com/danielamodu/fuse"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#3A4FD1] hover:underline"
                          >
                            <span>Inspect source &amp; open an issue on GitHub</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>

            {/* Bottom Navigation Card */}
            <div className="mt-8 flex flex-col items-start justify-between gap-4 border border-[#DAD6CD] bg-[#FBF6ED] p-6 sm:flex-row sm:items-center">
              <div>
                <p className="mono text-[11px] font-semibold uppercase tracking-widest text-[#6D6C69]">
                  NEXT DOCUMENT
                </p>
                <p className="mt-1 text-base font-medium text-[#1F1E1C]">
                  Understand how agent caps, step-up approvals, and operator responsibility work.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/terms"
                  className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FFFFFF] px-4 text-sm font-medium text-[#1F1E1C] hover:border-[#3A4FD1] hover:text-[#3A4FD1]"
                >
                  <span>Read Terms of Service</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/console"
                  className="pressable inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1F1E1C] px-4 text-sm font-medium text-[#F3F1EC] hover:bg-[#3A4FD1]"
                >
                  <span>Open Console</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
