import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />
      <main className="rail-frame px-6 py-16 sm:px-10">
        <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
          FUSE DOCUMENTATION
        </span>
        <h1 className="font-display mt-2 text-4xl font-medium tracking-[-0.03em] text-[#1F1E1C]">
          Developer Reference &amp; Concordium Architecture
        </h1>
        <p className="mt-4 max-w-2xl text-base text-[#54524E]">
          Full interactive documentation for <span className="mono">fuse wrap</span>,{' '}
          <span className="mono">fuse-mcp</span>, <span className="mono">createFuseFetch()</span>,
          Concordium &lt;13230, 0&gt;, CIS-8004/CIS-8, and EU AI Act Articles 12 &amp; 14 is being
          wired next.
        </p>
        <div className="mt-8 flex gap-3">
          <Link
            href="/console"
            className="inline-flex h-10 items-center gap-1 rounded-full bg-[#1F1E1C] px-5 text-sm font-medium text-[#F3F1EC] hover:bg-[#3A4FD1]"
          >
            Launch Console <ChevronRight className="h-4 w-4" />
          </Link>
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-1 rounded-full border border-[#DAD6CD] bg-[#FFFFFF] px-5 text-sm font-medium text-[#1F1E1C] hover:border-[#3A4FD1]"
          >
            Back to Home
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
