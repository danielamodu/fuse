import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ExternalLink, ShieldCheck } from 'lucide-react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';

export const metadata: Metadata = {
  title: 'Privacy Policy — Fuse',
  description:
    'How Fuse handles zero-PII Web3 ID verification, non-custodial wallet ownership, on-chain audit roots, and proxy telemetry.',
};

const SECTIONS = [
  {
    num: '01',
    title: 'Zero-PII Identity & Authentication',
    body: [
      'Fuse uses Concordium Web3 ID zero-knowledge proofs and wallet-signed sessions to establish operator control.',
      'We do not collect, request, or store email addresses, passwords, phone numbers, government identification numbers, or raw identity documents.',
    ],
  },
  {
    num: '02',
    title: 'Non-Custodial Wallet Ownership',
    body: [
      'Your Concordium wallet private keys remain exclusively inside your browser wallet extension or local signing environment.',
      'Fuse cannot sign transactions on your behalf or move funds outside the spend caps, allowlists, and on-chain guard rules you explicitly authorize.',
    ],
  },
  {
    num: '03',
    title: 'Public On-Chain State',
    body: [
      'Guard registrations, emergency kill-switch lock states, and SHA-256 audit log roots submitted to Concordium Testnet contract <13230, 0> are public and immutable by protocol design.',
      'No personal data or human identity attributes are written on-chain; only cryptographic commitments, agent identifiers, and policy enforcement states appear on the ledger.',
    ],
  },
  {
    num: '04',
    title: 'Proxy Telemetry & Audit Logs',
    body: [
      'When an AI agent routes tool calls or x402 payments through the Fuse spend-policy proxy, the proxy records policy evaluation decisions, timestamps, asset amounts, counterparty addresses, and rule outcomes.',
      'These records exist solely to enforce your spend limits, surface pending human step-up approvals, and generate tamper-evident compliance exports aligned with EU AI Act Article 12.',
    ],
  },
  {
    num: '05',
    title: 'Browser Storage & Essential Sessions',
    body: [
      'The Operator Console uses essential session storage and cookies strictly to keep your authenticated wallet session active across page reloads.',
      'Local UI preferences—such as selected filters, expanded inspection drawers, and dashboard state—are stored locally in browser localStorage. Fuse does not run third-party advertising trackers or behavioral analytics cookies.',
    ],
  },
  {
    num: '06',
    title: 'Infrastructure & Network Dependencies',
    body: [
      'Processing requests may transit Concordium Testnet gRPC nodes, the CIS-8004 counterparty registry, and cloud hosting infrastructure (including Vercel and proxy servers) strictly as required to validate policies and execute approved transactions.',
    ],
  },
  {
    num: '07',
    title: 'Open Source & Contact',
    body: [
      'Fuse and the fuse-agent SDK are published openly under the MIT License so operators can inspect every byte of telemetry and policy logic.',
      'If you have questions about privacy practices, data retention, or wish to report a security issue, please open an issue or security advisory in the GitHub repository.',
    ],
  },
] as const;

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
              Fuse is engineered to minimize trust and minimize personal data. Identity checks run
              through Concordium zero-knowledge proofs, keys remain non-custodial, and audit trails
              record cryptographic commitments rather than personal profiles.
            </p>

            {/* Architectural Summary Callout */}
            <div className="corner-ticks mt-8 border border-[#DAD6CD] bg-[#FBF6ED] p-5 sm:p-6">
              <div className="corner-ticks-bottom flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center border border-[#DAD6CD] bg-[#FFFFFF] text-[#3A4FD1]">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="mono text-[11px] font-semibold uppercase tracking-widest text-[#1F1E1C]">
                      AT A GLANCE
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[#6D6C69]">
                      Zero email signups. Zero third-party ad trackers. Only spend-policy metadata
                      required to guard your agent and anchor proofs on Concordium Testnet contract{' '}
                      <span className="mono text-[#1F1E1C]">&lt;13230, 0&gt;</span>.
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

                      {section.num === '07' && (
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
                  Review the rules governing testnet usage, spend policies, and operator control.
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
