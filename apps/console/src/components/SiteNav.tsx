'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Menu, X } from 'lucide-react';

export function SiteNav() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      if (barRef.current) barRef.current.style.transform = `scaleX(${p})`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <header className="sticky top-0 z-50 border-b border-[#DAD6CD] bg-[#F3F1EC]/95 backdrop-blur-sm">
      <div className="rail-frame flex h-14 items-center justify-between px-4 sm:px-8 lg:px-10">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="group flex items-center gap-2.5"
        >
          <span className="flex h-6 w-6 items-center justify-center bg-[#3A4FD1] font-display text-sm font-bold tracking-tight text-white transition-colors group-hover:bg-[#3245AC]">
            F
          </span>
          <span className="font-display text-lg font-semibold tracking-[-0.03em] text-[#1F1E1C]">
            Fuse
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-medium text-[#1F1E1C] md:flex lg:gap-8">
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

        <div className="flex items-center gap-2.5">
          <Link
            href="/console"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-[#1F1E1C] px-3.5 text-xs font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1] sm:px-4 sm:text-sm"
          >
            <span>Launch Console</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center border border-[#DAD6CD] bg-[#FFFFFF] text-[#1F1E1C] md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Scroll progress hairline */}
      <div
        ref={barRef}
        className="absolute inset-x-0 bottom-[-1px] h-[2px] origin-left bg-[#3A4FD1]"
        style={{ transform: 'scaleX(0)' }}
        aria-hidden="true"
      />

      {/* Responsive Mobile Drawer */}
      {mobileOpen && (
        <nav className="border-t border-[#DAD6CD] bg-[#FBF6ED] px-4 py-4 md:hidden">
          <div className="flex flex-col divide-y divide-[#DAD6CD] border border-[#DAD6CD] bg-[#FFFFFF]">
            <Link
              href="/#how-it-works"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              How it works
            </Link>
            <Link
              href="/#scenarios"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              Live examples
            </Link>
            <Link
              href="/#proofs"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              Proofs
            </Link>
            <Link
              href="/docs"
              onClick={() => setMobileOpen(false)}
              className="px-4 py-3 text-sm font-medium text-[#1F1E1C]"
            >
              Docs
            </Link>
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
