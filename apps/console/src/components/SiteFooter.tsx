import Link from 'next/link';
import { ExternalLink } from 'lucide-react';

export function SiteFooter() {
  return (
    <footer className="border-t border-[#3245AC] bg-[#3A4FD1] text-white">
      <div className="rail-frame border-white/20 px-5 py-16 sm:px-10 sm:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Link href="/" className="inline-flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center bg-white p-1">
                <img
                  src="/logo.png"
                  alt="Fuse"
                  className="h-full w-full object-contain"
                />
              </span>
              <span className="font-display text-3xl font-semibold tracking-[-0.03em] text-white">
                Fuse
              </span>
            </Link>
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/85">
              Spending limits, scam protection, and a real emergency stop button for AI agents on
              Concordium.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 lg:col-span-7">
            <div>
              <h3 className="mono mb-3 text-[11px] font-semibold uppercase tracking-widest text-white/70">
                Product
              </h3>
              <ul className="space-y-2.5 text-sm text-white/95">
                <li>
                  <Link href="/console" className="hover:underline">
                    Operator Console
                  </Link>
                </li>
                <li>
                  <Link href="/verify" className="hover:underline">
                    Public Verifier
                  </Link>
                </li>
                <li>
                  <Link href="/changelog" className="hover:underline">
                    Changelog
                  </Link>
                </li>
                <li>
                  <Link href="/deck" className="hover:underline">
                    Pitch Deck
                  </Link>
                </li>
                <li>
                  <Link href="/#how-it-works" className="hover:underline">
                    How it works
                  </Link>
                </li>
                <li>
                  <a href="https://docs.fuse.rent" className="hover:underline">
                    Docs
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mono mb-3 text-[11px] font-semibold uppercase tracking-widest text-white/70">
                Live Proofs
              </h3>
              <ul className="space-y-2.5 text-sm text-white/95">
                <li>
                  <a
                    href="https://ccdexplorer.io/testnet/contract/13230/0"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    Smart Contract <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    Live Payment <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    Live Kill Switch <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9UuXw1zJ82Dvvozd1f"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    Verified Agent (#1846) <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mono mb-3 text-[11px] font-semibold uppercase tracking-widest text-white/70">
                Legal &amp; Code
              </h3>
              <ul className="space-y-2.5 text-sm text-white/95">
                <li>
                  <a
                    href="https://github.com/danielamodu/fuse"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    GitHub <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.npmjs.com/package/fuse-agent"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    npm (fuse-agent) <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <Link href="/privacy" className="hover:underline">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="hover:underline">
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-2 border-t border-white/20 pt-6 text-xs text-white/75 sm:flex-row sm:items-center sm:justify-between">
          <span className="mono">FUSE · CONCORDIUM TESTNET CONTRACT &lt;13230, 0&gt;</span>
          <span className="mono">BUILT FOR HUMANS OVERSEEING AI</span>
        </div>
      </div>
    </footer>
  );
}
