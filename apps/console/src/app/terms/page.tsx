import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ExternalLink, FileCheck2 } from 'lucide-react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';

export const metadata: Metadata = {
  title: 'Terms of Service — Fuse',
  description:
    'Terms governing use of the Fuse spend-policy proxy, Operator Console, fuse-agent SDK, and Concordium Testnet circuit breaker.',
};

const SECTIONS = [
  {
    num: '01',
    title: 'Scope of Service',
    body: [
      'Fuse provides a spend-policy proxy, CIS-8004 counterparty firewall, MCP/SDK integration layer (fuse-agent), Operator Console, and on-chain Concordium circuit breaker (<13230, 0>) designed to constrain and monitor autonomous AI agents.',
      'By connecting a wallet, deploying a guard, or routing requests through the Fuse proxy or documentation interfaces, you agree to these Terms of Service.',
    ],
  },
  {
    num: '02',
    title: 'Testnet & Experimental Status',
    body: [
      'Fuse currently operates on Concordium Testnet using testnet tokens without monetary value. The software, smart contracts, and proxy endpoints remain experimental.',
      'All services are provided "as is" and "as available" without warranties of uninterrupted availability, error-free execution, or suitability for mainnet production custody.',
    ],
  },
  {
    num: '03',
    title: 'Operator Responsibilities',
    body: [
      'You are solely responsible for configuring spend caps, daily budgets, human step-up approval thresholds, and counterparty allowlists appropriate for each AI agent under your control.',
      'You must safeguard your fuse_sk_ API keys and wallet credentials, carefully verify pending step-up payment approvals, and use the Emergency Stop switch immediately if an agent behaves unexpectedly.',
    ],
  },
  {
    num: '04',
    title: 'Non-Custodial Architecture & Irreversibility',
    body: [
      'Fuse enforces policy checks prior to sponsored or delegated execution, but does not act as a bank, broker, money transmitter, or custodian of your wallet keys.',
      'Transactions recorded or settled on the Concordium blockchain—including guard locks, kill-switch states, and approved transfers—are cryptographic and irreversible once finalized.',
    ],
  },
  {
    num: '05',
    title: 'Open-Source MIT License',
    body: [
      'The Fuse console, proxy, smart contracts, and fuse-agent package are made available under the MIT License in our public repository.',
      'Your rights to copy, modify, self-host, or distribute the underlying software are governed by the terms of the MIT License alongside these service terms for hosted endpoints.',
    ],
  },
  {
    num: '06',
    title: 'Acceptable Use',
    body: [
      'You agree not to use hosted Fuse infrastructure to probe, bypass, or interfere with circuit-breaker controls, abuse testnet faucets or sponsored transaction relays, or facilitate unlawful or fraudulent transactions.',
      'We reserve the right to rate-limit or revoke hosted proxy access that threatens relay stability or violates these rules.',
    ],
  },
  {
    num: '07',
    title: 'Limitation of Liability & Updates',
    body: [
      'To the maximum extent permitted by applicable law, the Fuse contributors shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or any loss of funds, data, or uptime resulting from agent behavior, misconfigured spend policies, or third-party network outages.',
      'We may update these Terms of Service as Fuse evolves toward mainnet readiness, updating the effective date at the top of this page.',
    ],
  },
] as const;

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
              Clear rules for using the Fuse Operator Console, spend-policy proxy,{' '}
              <span className="mono text-[#1F1E1C]">fuse-agent</span> package, and on-chain
              circuit breaker on Concordium Testnet.
            </p>

            {/* Architectural Summary Callout */}
            <div className="corner-ticks mt-8 border border-[#DAD6CD] bg-[#FBF6ED] p-5 sm:p-6">
              <div className="corner-ticks-bottom flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center border border-[#DAD6CD] bg-[#FFFFFF] text-[#3A4FD1]">
                    <FileCheck2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="mono text-[11px] font-semibold uppercase tracking-widest text-[#1F1E1C]">
                      AT A GLANCE
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[#6D6C69]">
                      Non-custodial guardrails on Concordium Testnet{' '}
                      <span className="mono text-[#1F1E1C]">&lt;13230, 0&gt;</span>. You own your
                      wallet keys and policy limits; the software is MIT-licensed and provided
                      &ldquo;as is&rdquo; for experimental testing.
                    </p>
                  </div>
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

                    <div className="space-y-3 text-sm leading-relaxed text-[#6D6C69] sm:col-span-8 sm:text-[15px]">
                      {section.body.map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}

                      {section.num === '05' && (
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
                  See how Fuse handles zero-PII proofs, local storage, and on-chain commitments.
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
