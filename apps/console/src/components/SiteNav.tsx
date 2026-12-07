'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Menu, X } from 'lucide-react';

export function SiteNav() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        requestAnimationFrame(() => menuBtnRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-50 border-b border-[#DAD6CD] bg-[#F3F1EC]/95 backdrop-blur-sm">
      <div className="rail-frame flex h-14 items-center justify-between px-4 sm:px-8 lg:px-10">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="group flex items-center gap-2.5"
        >
          <img src="/logo.png" alt="Fuse" className="h-7 w-7 object-cover" />
          <span className="font-display text-lg font-semibold tracking-[-0.03em] text-[#1F1E1C]">
            Fuse
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm font-medium text-[#1F1E1C] lg:flex xl:gap-8">
          <Link href="/#how-it-works" className="transition-colors hover:text-[#3A4FD1]">
            How it works
          </Link>
          <Link href="/#breaker-demo" className="transition-colors hover:text-[#3A4FD1]">
            Interactive Demo
          </Link>
          <Link href="/#proofs" className="transition-colors hover:text-[#3A4FD1]">
            Proofs
          </Link>
          <Link href="/verify" className="transition-colors hover:text-[#3A4FD1]">
            Verify
          </Link>
          <Link href="/changelog" className="transition-colors hover:text-[#3A4FD1]">
            Changelog
          </Link>
          <a href="https://docs.fuse.rent" className="transition-colors hover:text-[#3A4FD1]">
            Docs
          </a>
          <a
            href="https://github.com/danielamodu/fuse"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#3A4FD1]"
          >
            GitHub
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <Link
            href="/console"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-[#1F1E1C] px-3.5 text-xs font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1] sm:px-4 sm:text-sm"
          >
            <span>Launch Console</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>

          <button
            ref={menuBtnRef}
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="pressable inline-flex h-10 w-10 items-center justify-center border border-[#DAD6CD] bg-[#FFFFFF] text-[#1F1E1C] lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Drawer */}
      {mobileOpen && (
        <nav className="border-t border-[#DAD6CD] bg-[#FBF6ED] px-4 py-4 lg:hidden">
          <div className="flex flex-col divide-y divide-[#DAD6CD] border border-[#DAD6CD] bg-[#FFFFFF]">
            <Link
              href="/#how-it-works"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              How it works
            </Link>
            <Link
              href="/#breaker-demo"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              Interactive Demo
            </Link>
            <Link
              href="/#proofs"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              Proofs
            </Link>
            <Link
              href="/verify"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              Verify
            </Link>
            <Link
              href="/changelog"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              Changelog
            </Link>
            <a
              href="https://docs.fuse.rent"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              Docs
            </a>
            <a
              href="https://github.com/danielamodu/fuse"
              target="_blank"
              rel="noreferrer"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              GitHub
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
