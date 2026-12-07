import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Bot, ExternalLink, Shield, UserCheck } from 'lucide-react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';

export const metadata: Metadata = {
  title: 'Terms of Service — Fuse',
  description:
    'Plain-English terms for running autonomous AI agents behind Fuse spend caps, step-up human approvals, CIS-8004 firewalling, and the Concordium <13230, 0> circuit breaker.',
};

interface LegalSection {
  num: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const ROLES = [
  {
    icon: Bot,
    kicker: 'YOUR AI AGENT',
    title: 'Proposes actions & spends',
    copy: 'Models can hallucinate, loop, or follow untrusted instructions. Your agent suggests payments and paid API calls via fuse-agent, never unsupervised.',
  },
  {
    icon: Shield,
    kicker: 'FUSE GUARDRAIL',
    title: 'Enforces hard rules on every call',
    copy: 'Checks per-tx caps, daily budgets, and CIS-8004 counterparty reputation—and locks hard on Concordium <13230, 0> if you pull the plug.',
  },
  {
    icon: UserCheck,
    kicker: 'YOU (OPERATOR)',
    title: 'Owns wallet keys & final authority',
    copy: 'You set policy thresholds, protect API/wallet keys, approve or reject paused step-up requests, and retain sole power to lock or unlock.',
  },
];

const SECTIONS: LegalSection[] = [
  {
    num: '01',
    title: 'What Fuse Does (and Does Not Do)',
    paragraphs: [
      'Fuse provides a cryptographic guardrail suite for autonomous AI agents: a spend-policy proxy, a CIS-8004 counterparty firewall, an MCP and TypeScript integration wrapper (fuse-agent), the Operator Console web dashboard, and an on-chain circuit breaker smart contract (<13230, 0>) on Concordium.',
      'By connecting a wallet, creating an agent guard, registering a policy, or routing agent tool calls through Fuse endpoints, you agree to these Terms of Service.',
      'To be completely clear about boundaries: Fuse is safety and policy infrastructure. Fuse is not an AI model provider, investment advisor, bank, money transmitter, or custodian of your digital assets.',
    ],
  },
  {
    num: '02',
    title: 'Experimental & Concordium Testnet Status',
    paragraphs: [
      'Fuse currently operates on Concordium Testnet using testnet tokens that carry no real-world monetary value. Smart contracts, x402 relays, CIS-8004 integrations, and proxy endpoints are actively evolving.',
      'All Fuse software and hosted endpoints are provided on an "as is" and "as available" basis without warranties of continuous uptime, bug-free operation, or suitability for holding live mainnet funds.',
    ],
  },
  {
    num: '03',
    title: 'AI Agent Autonomy & Probabilistic Risk',
    paragraphs: [
      'Autonomous AI agents—whether powered by Claude, Cursor, GPT, or custom frameworks—are probabilistic systems. They can misunderstand instructions, retry failed loops rapidly, accept unreliable external inputs, or become targets of prompt injection attacks.',
      'Fuse exists specifically to bound the financial blast radius of those mistakes by forcing every payment through hard deterministic code and on-chain checks. However, Fuse cannot evaluate whether an AI agent produced accurate research, wrote safe code, or selected a task that makes sense for your workflow outside your configured payment rules.',
    ],
    bullets: [
      'Hard caps stop excessive spend, not poor reasoning on allowed micro-payments.',
      'Counterparty checks filter unverified addresses, not flawed business logic inside an allowed tool.',
      'Non-financial side effects triggered locally by your AI agent outside Fuse remain under your control.',
    ],
  },
  {
    num: '04',
    title: 'Human Operator Responsibilities',
    paragraphs: [
      'Because Fuse enforces the boundaries you configure, safe deployment starts with sensible operator limits. You are responsible for reviewing every agent rule before letting an automated workflow run unattended.',
    ],
    bullets: [
      'Configure conservative per-transaction caps, daily spending budgets, and human step-up confirmation thresholds appropriate for the task.',
      'Keep counterparty allowlists up to date so unknown external URLs or addresses cannot silently trigger payouts.',
      'Safeguard your fuse_sk_ agent credentials and wallet signing environment—anyone holding an active key inside an unlocked guard can initiate requests up to your policy limits.',
      'Carefully inspect paused step-up requests (amount, recipient, and context) before clicking Approve in the Operator Console.',
      'Trigger the Emergency Stop kill switch immediately if an agent loops, leaks credentials, or behaves unexpectedly.',
    ],
  },
  {
    num: '05',
    title: 'Spend Caps, Step-Up Approvals & On-Chain Kill Switch',
    paragraphs: [
      'Every payment or x402 request routed through Fuse passes through three clear enforcement outcomes based on the policy you publish:',
    ],
    bullets: [
      'Auto-Approved Within Policy: Payments strictly inside your per-tx limit, remaining daily budget, and verified recipient list execute cleanly without interrupting your agent.',
      'Paused for Human Approval: Requests exceeding your step-up threshold halt cleanly until you explicitly sign or approve them in the Operator Console.',
      'Blocked & Emergency Locked: Attempts targeting untrusted addresses or arriving while your Emergency Stop is active are rejected before signing. Locking the kill switch records state on Concordium contract <13230, 0> so neither the AI agent nor a compromised proxy server can re-enable spending without your owner signature.',
    ],
  },
  {
    num: '06',
    title: 'Non-Custodial Execution & Irreversible Transactions',
    paragraphs: [
      'Fuse never holds your Concordium wallet private keys or recovery phrase. Policy evaluation happens prior to delegated or sponsored execution strictly within parameters you authorized.',
      'Once a transaction is submitted and finalized on the Concordium blockchain—whether an approved transfer, a guard state update, or an emergency freeze—it is irreversible by protocol design. Fuse cannot cancel, reverse, or refund finalized on-chain transfers.',
    ],
  },
  {
    num: '07',
    title: 'Third-Party Tools, MCP Servers & Counterparties',
    paragraphs: [
      'Your AI agent may connect to third-party MCP servers, paid APIs, and x402 sellers operated outside Fuse. While CIS-8004 verification and domain allowlists help detect unverified or malicious actors, presence in a registry or successful payment settlement does not constitute an endorsement, audit, or quality guarantee by Fuse.',
      'You assume responsibility for evaluating any third-party tool, API response, or seller your AI agent interacts with.',
    ],
  },
  {
    num: '08',
    title: 'Open-Source MIT License (fuse-agent & Console)',
    paragraphs: [
      'The Fuse codebase—including the smart contract, Operator Console, proxy server, and fuse-agent npm package—is published under the MIT License on GitHub.',
      'You are free to inspect, fork, modify, or self-host the software in accordance with the MIT License. When using Fuse-hosted web dashboards, endpoints, or sponsored testnet relays, these Terms of Service apply in addition to the MIT License.',
    ],
  },
  {
    num: '09',
    title: 'Acceptable Use & Relay Fair Use',
    paragraphs: [
      'You agree not to misuse hosted Fuse services or infrastructure. Prohibited behavior includes attempting to bypass circuit-breaker controls, flooding sponsored relays or testnet faucets, probing for unauthorized access to other operators’ guards, or using Fuse to facilitate unlawful activity.',
      'To preserve reliable execution for legitimate builders and AI agent evaluations, we may rate-limit, throttle, or suspend hosted proxy keys that exhibit abusive traffic patterns.',
    ],
  },
  {
    num: '10',
    title: 'Disclaimers, Limitation of Liability & Updates',
    paragraphs: [
      'To the maximum extent permitted by applicable law, the Fuse contributors and maintainers shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or any loss of tokens, data, revenue, or service availability resulting from AI agent mistakes, prompt injections, misconfigured spend caps, smart contract risks, or third-party blockchain outages.',
      'As Fuse matures toward mainnet readiness and expanded agent protocols, we may revise these Terms of Service by posting the updated version here with a new effective date. Continued use of hosted Fuse tools after an update indicates acceptance of the revised terms.',
    ],
  },
];

export default function TermsOfServicePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />

      <main className="flex-1">
        {/* Blueprint Header Band */}
        <section className="blueprint-grid border-b border-[#DAD6CD] bg-[#F3F1EC]">
          <div className="rail-frame px-5 py-12 sm:px-10 sm:py-16">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#3A4FD1]">
                LEGAL · TERMS OF SERVICE
              </span>
              <span className="mono border border-[#DAD6CD] bg-[#FFFFFF] px-2.5 py-1 text-[11px] text-[#6D6C69]">
                EFFECTIVE DECEMBER 2026
              </span>
            </div>

            <h1 className="font-display mt-4 max-w-3xl text-3xl font-semibold tracking-[-0.03em] text-[#1F1E1C] sm:text-5xl">
              Terms of Service
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#6D6C69] sm:text-lg">
              Plain-English terms explaining how responsibility is shared between your AI agent,
              Fuse&apos;s spend-policy firewall, and you as the human operator on Concordium Testnet.
            </p>

            {/* 3-Column Responsibility Matrix */}
            <div className="corner-ticks mt-8 border border-[#DAD6CD] bg-[#FFFFFF]">
              <div className="corner-ticks-bottom grid grid-cols-1 divide-y divide-[#DAD6CD] md:grid-cols-3 md:divide-x md:divide-y-0">
                {ROLES.map((role) => {
                  const Icon = role.icon;
                  return (
                    <div key={role.kicker} className="bg-[#FBF6ED] p-6">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 items-center justify-center border border-[#DAD6CD] bg-[#FFFFFF] text-[#3A4FD1]">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                          {role.kicker}
                        </span>
                      </div>
                      <h2 className="mt-3 text-base font-semibold text-[#1F1E1C]">{role.title}</h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#6D6C69]">{role.copy}</p>
                    </div>
                  );
                })}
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

                      {section.num === '08' && (
                        <div className="pt-2">
                          <a
                            href="https://github.com/danielamodu/fuse"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#3A4FD1] hover:underline"
                          >
                            <span>View MIT License &amp; source on GitHub</span>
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
                  RELATED DOCUMENT
                </p>
                <p className="mt-1 text-base font-medium text-[#1F1E1C]">
                  See exactly what Fuse logs, what stays local, and how zero-PII proofs work.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/privacy"
                  className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FFFFFF] px-4 text-sm font-medium text-[#1F1E1C] hover:border-[#3A4FD1] hover:text-[#3A4FD1]"
                >
                  <span>Read Privacy Policy</span>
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
