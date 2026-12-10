import Link from 'next/link';
import { ArrowDown, ArrowRight, ArrowUpRight, GitPullRequest } from 'lucide-react';
import { CHANGELOG_DATA, LATEST_RELEASE } from '@/lib/changelog-data';

import { RELEASE_PREVIEWS, releasePreviewHref } from '@/lib/changelog-preview';

const linkFocus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';
const latest = LATEST_RELEASE;

export function ChangelogIndex() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-5 text-foreground sm:px-6 sm:pb-24 sm:pt-8">
      <header className="border-b border-border pb-7 sm:pb-9">
        <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-violet-700 dark:text-violet-300">
          <GitPullRequest aria-hidden="true" className="size-4" />
          MindScape release notes
        </p>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">Changelog</h1>
            <p className="mt-3 max-w-lg leading-relaxed text-muted-foreground">
              See what’s changed in MindScape and look back at earlier versions.
            </p>
          </div>
          <a href="#release-history" className={`inline-flex min-h-11 items-center gap-2 rounded px-1 text-sm font-semibold hover:underline ${linkFocus}`}>
            Jump to release history <ArrowDown aria-hidden="true" className="size-4" />
          </a>
        </div>
      </header>

      <section aria-labelledby="latest-update" className="mt-7 overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card sm:mt-9">
        <div className="grid gap-7 p-5 sm:p-8 lg:grid-cols-[1fr_1.1fr] lg:gap-10">
          <div>
            <p className="mb-4 inline-flex rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-violet-700 dark:text-violet-200">
              v{latest.version}
            </p>
            <span className="ml-3 text-xs text-muted-foreground">{latest.date}</span>
            <h2 id="latest-update" className="max-w-lg scroll-mt-28 text-2xl font-bold tracking-tight sm:text-4xl">{latest.title}</h2>
            <p className="mt-3 max-w-md leading-relaxed text-muted-foreground">{latest.summary}</p>
            <Link href={`/changelog/${latest.slug}`} className={`mt-4 inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold text-violet-700 hover:underline dark:text-violet-200 ${linkFocus}`}>
              Read update details <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <ul className="divide-y divide-border border-t border-border lg:border-l lg:border-t-0 lg:pl-8">
            {latest.highlights.map(({ title, description, feature }, index) => (
              <li key={title} className="grid grid-cols-[auto_1fr] gap-3 py-3 last:pb-0 lg:first:pt-0">
                <span aria-hidden="true" className="pt-1 font-mono text-xs text-violet-700 dark:text-violet-300">0{index + 1}</span>
                <div>
                  <h3 className="text-sm font-semibold sm:text-base">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
                  <Link href={releasePreviewHref(feature, 'overview')} className={`mt-1 inline-flex min-h-9 items-center gap-1.5 rounded text-sm font-semibold text-violet-700 hover:underline dark:text-violet-200 ${linkFocus}`}>
                    {RELEASE_PREVIEWS[feature].label} <ArrowRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="release-history" tabIndex={-1} aria-labelledby="history-heading" className="mt-12 scroll-mt-28 sm:mt-16">
        <h2 id="history-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">Release history</h2>
        <p className="mt-2 text-sm text-muted-foreground">Earlier release notes, listed by version.</p>
        <ol className="mt-5 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card/50">
          {CHANGELOG_DATA.slice(1).map((entry) => (
            <li key={entry.slug}>
              <Link href={`/changelog/${entry.slug}`} className="group grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-2 px-4 py-4 transition-colors hover:bg-primary/5 focus-visible:bg-primary/10 focus-visible:outline-none sm:grid-cols-[8.5rem_1fr_auto] sm:px-6">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:flex-col sm:items-start">
                  <span className="font-mono text-sm font-semibold">v{entry.version}</span>
                  <span className="text-xs text-muted-foreground">{entry.version === '1.6.7' ? 'Date unconfirmed' : entry.date}</span>
                </div>
                <div className="col-span-2 col-start-1 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                  <h3 className="text-base font-semibold tracking-tight group-hover:underline group-focus-visible:underline">{entry.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{entry.tags.join(' · ')}</p>
                </div>
                <ArrowUpRight aria-hidden="true" className="col-start-2 row-start-1 size-4 shrink-0 self-center text-muted-foreground sm:col-start-3" />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
