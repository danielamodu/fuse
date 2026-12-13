'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Github } from 'lucide-react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import {
  CHANGELOG,
  CHANGELOG_CATEGORIES,
  formatChangelogDate,
  type ChangelogCategory,
} from '@/lib/changelog';

type Filter = 'All' | ChangelogCategory;

const CATEGORY_STYLES: Record<ChangelogCategory, string> = {
  Product: 'border-[#C9D6FE] bg-[#E4EBFE] text-[#3A4FD1]',
  Security: 'border-[#E3B4B0] bg-[#FFE4E1] text-[#912727]',
  Infra: 'border-[#E8CFA2] bg-[#FDF0D8] text-[#8A5A12]',
  Contract: 'border-[#BFD3BC] bg-[#DEF2DB] text-[#2E402C]',
};

export function ChangelogPage() {
  const [filter, setFilter] = useState<Filter>('All');

  const counts = useMemo(() => {
    const base = { All: CHANGELOG.length } as Record<Filter, number>;
    for (const category of CHANGELOG_CATEGORIES) {
      base[category] = CHANGELOG.filter((entry) => entry.category === category).length;
    }
    return base;
  }, []);

  const entries = useMemo(
    () => (filter === 'All' ? CHANGELOG : CHANGELOG.filter((e) => e.category === filter)),
    [filter],
  );

  const latest = CHANGELOG[0]!;

  return (
    <div className="min-h-screen bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />

      <main>
        {/* Header */}
        <section className="blueprint-grid border-b border-[#DAD6CD] bg-[#FBF6ED]">
          <div className="rail-frame px-4 py-10 sm:px-10 sm:py-20">
            <div className="grid items-end gap-10 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <div className="mono inline-flex items-center gap-2 border border-[#DAD6CD] bg-white px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#3A4FD1]">
                  <span className="h-1.5 w-1.5 bg-[#3A4FD1]" />
                  Changelog
                </div>
                <h1 className="font-display mt-5 max-w-3xl text-3xl font-semibold leading-[1.04] tracking-[-0.035em] sm:text-5xl lg:text-6xl">
                  Every guardrail, ship by ship.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-[#54524E]">
                  Product updates from the Fuse team on Concordium. Testnet-first, verified in
                  production, and written the day it ships.
                </p>
              </div>

              <div className="lg:col-span-4">
                <div className="border border-[#1F1E1C] bg-white p-5 shadow-[4px_4px_0_#1F1E1C]">
                  <div className="mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#6B6F76]">
                    Latest ship
                  </div>
                  <div className="mono mt-1 text-lg font-semibold">{formatChangelogDate(latest.date)}</div>
                  <dl className="mono mt-4 grid grid-cols-2 gap-3 border-t border-[#DAD6CD] pt-4 text-[11px] uppercase tracking-wider text-[#6B6F76]">
                    <div>
                      <dt>Entries</dt>
                      <dd className="mt-1 text-2xl font-semibold tracking-normal text-[#1F1E1C]">
                        {CHANGELOG.length}
                      </dd>
                    </div>
                    <div>
                      <dt>Categories</dt>
                      <dd className="mt-1 text-2xl font-semibold tracking-normal text-[#1F1E1C]">
                        {CHANGELOG_CATEGORIES.length}
                      </dd>
                    </div>
                  </dl>
                  <a
                    href="https://github.com/danielamodu/fuse"
                    target="_blank"
                    rel="noreferrer"
                    className="mono mt-5 inline-flex w-full items-center justify-between border border-[#1F1E1C] bg-[#FBF6ED] px-3 py-2 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:bg-[#1F1E1C] hover:text-white"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Github className="h-3.5 w-3.5" />
                      Watch on GitHub
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feed */}
        <section className="rail-frame border-b border-[#DAD6CD] px-5 sm:px-10">
          <div className="sticky top-14 z-30 -mx-5 border-b border-[#DAD6CD] bg-[#F3F1EC]/95 px-5 py-3 backdrop-blur-sm sm:-mx-10 sm:px-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="snap-strip flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0" role="group" aria-label="Filter changelog entries">
                {(['All', ...CHANGELOG_CATEGORIES] as Filter[]).map((category) => {
                  const active = filter === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setFilter(category)}
                      aria-pressed={active}
                      className={`mono inline-flex shrink-0 items-center gap-1.5 border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
                        active
                          ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                          : 'border-[#DAD6CD] bg-white text-[#54524E] hover:border-[#1F1E1C] hover:text-[#1F1E1C]'
                      }`}
                    >
                      {category}
                      <span className={active ? 'text-white/60' : 'text-[#9A968E]'}>{counts[category]}</span>
                    </button>
                  );
                })}
              </div>
              <span aria-live="polite" className="mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                {entries.length} of {CHANGELOG.length} entries
              </span>
            </div>
          </div>

          {entries.length > 0 ? (
            <ol className="divide-y divide-[#DAD6CD]">
              {entries.map((entry) => (
                <li
                  key={entry.slug}
                  id={entry.slug}
                  className="grid scroll-mt-32 gap-6 py-12 lg:grid-cols-12 lg:gap-10 lg:py-16"
                >
                  <div className="lg:col-span-3">
                    <div className="lg:sticky lg:top-36">
                      <time
                        dateTime={entry.date}
                        className="mono block text-xs font-semibold uppercase tracking-[0.14em] text-[#1F1E1C]"
                      >
                        {formatChangelogDate(entry.date)}
                      </time>
                      <div
                        className={`mono mt-3 inline-flex border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] ${CATEGORY_STYLES[entry.category]}`}
                      >
                        {entry.category}
                      </div>
                      <div className="mono mt-3 text-[10px] uppercase tracking-[0.16em] text-[#6B6F76]">
                        {entry.surface}
                      </div>
                    </div>
                  </div>

                  <article className="group max-w-3xl lg:col-span-9">
                    <h2 className="font-display flex items-start gap-2 text-2xl font-semibold leading-tight tracking-[-0.03em] sm:text-3xl">
                      <a href={`#${entry.slug}`} className="transition-colors hover:text-[#3A4FD1]">
                        {entry.title}
                      </a>
                      <a
                        href={`#${entry.slug}`}
                        aria-label={`Link to ${entry.title}`}
                        className="mono mt-1 text-base text-[#B4AFA6] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        #
                      </a>
                    </h2>

                    <p className="mt-3 text-[15px] leading-relaxed text-[#54524E]">{entry.summary}</p>

                    {entry.image ? (
                      <img
                        src={entry.image.src}
                        alt={entry.image.alt}
                        className="mt-6 aspect-[2/1] w-full border border-[#1F1E1C] object-cover shadow-[4px_4px_0_#1F1E1C]"
                      />
                    ) : null}

                    <ul className="mt-6 space-y-2.5">
                      {entry.bullets.map((bullet) => (
                        <li key={bullet} className="flex gap-3 text-sm leading-relaxed text-[#3A3935]">
                          <span aria-hidden className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 bg-[#3A4FD1]" />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>

                    {entry.code ? (
                      <figure className="mt-6 border border-[#1F1E1C] bg-[#1F1E1C]">
                        <figcaption className="mono flex items-center justify-between border-b border-white/15 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#C9D6FE]">
                          <span>{entry.code.label}</span>
                          <span className="text-white/35">terminal</span>
                        </figcaption>
                        <pre className="mono overflow-x-auto px-4 py-3.5 text-xs leading-relaxed text-[#F3F1EC]">
                          {entry.code.body}
                        </pre>
                      </figure>
                    ) : null}

                    {entry.links?.length ? (
                      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2">
                        {entry.links.map((link) =>
                          link.external ? (
                            <a
                              key={link.href}
                              href={link.href}
                              target="_blank"
                              rel="noreferrer"
                              className="mono inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#3A4FD1] underline-offset-4 hover:underline"
                            >
                              {link.label}
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                          ) : (
                            <Link
                              key={link.href}
                              href={link.href}
                              className="mono inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#3A4FD1] underline-offset-4 hover:underline"
                            >
                              {link.label}
                            </Link>
                          ),
                        )}
                      </div>
                    ) : null}
                  </article>
                </li>
              ))}
            </ol>
          ) : (
            <p className="py-16 text-sm text-[#6B6F76]">Nothing shipped in this surface yet.</p>
          )}
        </section>

        {/* Closing note */}
        <section className="rail-frame px-5 py-12 sm:px-10">
          <div className="flex flex-wrap items-center justify-between gap-4 border border-[#DAD6CD] bg-[#FBF6ED] px-6 py-5">
            <div>
              <div className="mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#3A4FD1]">
                Built in public
              </div>
              <p className="mt-1 text-sm text-[#54524E]">
                Every entry above is a commit, a test, or a transaction. Read the code or check the proofs.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="https://github.com/danielamodu/fuse"
                target="_blank"
                rel="noreferrer"
                className="mono inline-flex items-center gap-1.5 border border-[#1F1E1C] bg-white px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:bg-[#1F1E1C] hover:text-white"
              >
                <Github className="h-3.5 w-3.5" />
                GitHub
              </a>
              <Link
                href="/console"
                className="mono inline-flex items-center gap-1.5 bg-[#3A4FD1] px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-white transition-colors hover:bg-[#1F1E1C]"
              >
                Launch console
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
