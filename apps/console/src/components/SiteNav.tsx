'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export function SiteNav() {
  return (
    <header className="sticky top-0 z-50 h-14 border-b border-[#DAD6CD] bg-[#F3F1EC]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1320px] items-center justify-between border-x border-[#DAD6CD] px-6 sm:px-10">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="flex h-6 w-6 items-center justify-center bg-[#3A4FD1] font-display text-sm font-bold tracking-tight text-white transition-colors group-hover:bg-[#3245AC]">
            F
          </span>
          <span className="font-display text-lg font-semibold tracking-[-0.03em] text-[#1F1E1C]">
            Fuse
          </span>
        </Link>

        <nav className="hidden items-center gap-8 text-sm font-medium text-[#1F1E1C] md:flex">
          <Link href="/#how-it-works" className="transition-colors hover:text-[#3A4FD1]">
            How it works
          </Link>
          <Link href="/#scenarios" className="transition-colors hover:text-[#3A4FD1]">
            Live examples
          </Link>
          <Link href="/#proofs" className="transition-colors hover:text-[#3A4FD1]">
            Proofs
          </Link>
          <Link href="/docs" className="transition-colors hover:text-[#3A4FD1]">
            Docs
          </Link>
          <a
            href="https://github.com/danielamodu/fuse"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#3A4FD1]"
          >
            GitHub
          </a>
        </nav>

        <div className="flex items-center gap-4 sm:gap-5">
          <Link
            href="/docs"
            className="text-xs font-medium text-[#1F1E1C] transition-colors hover:text-[#3A4FD1] md:hidden"
          >
            Docs
          </Link>
          <Link
            href="/console"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-[#1F1E1C] px-4 text-xs font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1] sm:text-sm"
          >
            Launch Console
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
