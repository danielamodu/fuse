import Link from 'next/link';
import { ExternalLink } from 'lucide-react';

export function SiteFooter() {
  return (
    <footer className="border-t border-[#3245AC] bg-[#3A4FD1] text-white">
      <div className="mx-auto max-w-[1320px] border-x border-white/20 px-6 py-16 sm:px-10">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Brand Lockup */}
          <div className="lg:col-span-4">
            <Link href="/" className="inline-flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center bg-white font-display text-2xl font-bold text-[#3A4FD1]">
                F
              </span>
              <span className="font-display text-3xl font-semibold tracking-[-0.03em] text-white">
                Fuse
              </span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/80">
              On-chain cryptographic circuit breaker, CIS-8004 counterparty firewall, and sponsored
              x402 custody proxy for autonomous AI agents on Concordium.
            </p>
            <div className="mono mt-6 inline-flex items-center gap-2 border border-white/25 bg-white/10 px-3 py-1.5 text-[11px] uppercase tracking-wider text-white">
              <span className="h-2 w-2 bg-[#DEF2DB]" />
              Contract &lt;13230, 0&gt; Verified
            </div>
          </div>

          {/* Navigation Columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8">
            <div>
              <h3 className="mono mb-4 text-[11px] font-semibold uppercase tracking-widest text-white/70">
                Primitives
              </h3>
              <ul className="space-y-2.5 text-sm text-white/95">
                <li>
                  <Link href="/#primitives" className="hover:underline">
                    CIS-8004 Firewall
                  </Link>
                </li>
                <li>
                  <Link href="/#primitives" className="hover:underline">
                    fuse wrap MCP
                  </Link>
                </li>
                <li>
                  <Link href="/#primitives" className="hover:underline">
                    On-Chain Kill Switch
                  </Link>
                </li>
                <li>
                  <Link href="/#architecture" className="hover:underline">
                    Step-Up 202 Queue
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mono mb-4 text-[11px] font-semibold uppercase tracking-widest text-white/70">
                Concordium
              </h3>
              <ul className="space-y-2.5 text-sm text-white/95">
                <li>
                  <a
                    href="https://ccdexplorer.io/testnet/contract/13230/0"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    Contract &lt;13230,0&gt; <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    x402 Sponsored Tx <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    On-Chain Kill Tx <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <span className="text-white/80">CIS-8004 &lt;12802,0&gt;</span>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mono mb-4 text-[11px] font-semibold uppercase tracking-widest text-white/70">
                Developers
              </h3>
              <ul className="space-y-2.5 text-sm text-white/95">
                <li>
                  <Link href="/console" className="hover:underline">
                    Operator Console
                  </Link>
                </li>
                <li>
                  <Link href="/docs" className="hover:underline">
                    Documentation
                  </Link>
                </li>
                <li>
                  <Link href="/api/well-known/agent-card/fuse-seller" className="hover:underline">
                    Seller Agent Card
                  </Link>
                </li>
                <li>
                  <a
                    href="https://github.com/danielamodu/fuse"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    GitHub Repository <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mono mb-4 text-[11px] font-semibold uppercase tracking-widest text-white/70">
                Compliance
              </h3>
              <ul className="space-y-2.5 text-sm text-white/95">
                <li>
                  <Link href="/docs#article-12" className="hover:underline">
                    EU AI Act Art. 12
                  </Link>
                </li>
                <li>
                  <Link href="/docs#article-14" className="hover:underline">
                    EU AI Act Art. 14
                  </Link>
                </li>
                <li>
                  <Link href="/docs#zk" className="hover:underline">
                    Verify &amp; Access ZK
                  </Link>
                </li>
                <li>
                  <span className="text-white/80">MIT License</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-white/20 pt-6 text-xs text-white/75">
          <span className="mono">
            © 2026 FUSE PROTOCOL · BUILT FOR CONCORDIUM TRUSTED AGENTS HACKATHON
          </span>
          <span className="mono">ZERO SIGNING KEYS IN LLM · HASH-CHAINED FORENSICS</span>
        </div>
      </div>
    </footer>
  );
}
