import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { CHANGELOG_ENTRIES } from '@/lib/changelog-data';
import { RELEASE_PREVIEWS, releasePreviewHref, type ReleasePreviewKey } from '@/lib/changelog-preview';

type Props = { params: Promise<{ slug: string }> };
type Entry = (typeof CHANGELOG_ENTRIES)[number];
const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app';
const linkFocus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';

export function generateStaticParams() {
  return CHANGELOG_ENTRIES.map(({ slug }) => ({ slug }));
}

function entryLabel(entry: Entry) {
  return 'status' in entry ? 'Unreleased' : `v${entry.version}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entry = CHANGELOG_ENTRIES.find((item) => item.slug === slug);
  if (!entry) return { title: 'Update not found' };

  return {
    title: `${entry.title} | ${entryLabel(entry)}`,
    description: entry.summary,
    alternates: { canonical: `${baseUrl}/changelog/${entry.slug}` },
  };
}

function formatInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/u).map((part, index) => {
    if (part.startsWith('**')) return <strong key={index} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <code key={index} className="break-words rounded bg-muted px-1 text-sm text-foreground">{part.slice(1, -1)}</code>;
    return part;
  });
}

export default async function ChangelogArticlePage({ params }: Props) {
  const { slug } = await params;
  const index = CHANGELOG_ENTRIES.findIndex((item) => item.slug === slug);
  if (index === -1) notFound();

  const entry = CHANGELOG_ENTRIES[index];
  const older = CHANGELOG_ENTRIES[index + 1];
  const newer = CHANGELOG_ENTRIES[index - 1];
  const isUnreleased = 'status' in entry;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 text-foreground sm:px-6 sm:pb-24 sm:pt-8">
      <Link href="/changelog" className={`mb-4 inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold hover:underline ${linkFocus}`}>
        <ArrowLeft aria-hidden="true" className="size-4" /> All release notes
      </Link>
      <article>
        <header className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 to-card p-5 sm:p-8">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="rounded-full border border-primary/25 px-3 py-1 font-semibold text-violet-700 dark:text-violet-200">{entryLabel(entry)}</span>
            {'status' in entry ? (
              <span className="text-muted-foreground">No release date assigned</span>
            ) : (
              <span className="text-muted-foreground">{entry.version === '1.6.7' ? 'Date unconfirmed' : entry.date}</span>
            )}
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">{entry.title}</h1>
          <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">{entry.summary}</p>
          {'status' in entry ? null : (
            <p className="mt-4 text-sm text-muted-foreground">Archived release note. Current features and providers may differ.</p>
          )}
        </header>

        <div className="mx-auto max-w-2xl space-y-4 py-8 sm:py-10">
          {entry.content.map((paragraph, i) => {
            if (paragraph.startsWith('## ')) {
              const heading = paragraph.slice(3);
              const key = isUnreleased ? (Object.keys(RELEASE_PREVIEWS) as ReleasePreviewKey[]).find(key => RELEASE_PREVIEWS[key].heading === heading) : undefined;
              return (
                <div key={i} id={key ? RELEASE_PREVIEWS[key].section : undefined} className="flex scroll-mt-28 flex-wrap items-center justify-between gap-x-4 pt-4 first:pt-0">
                  <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{heading}</h2>
                  {key && <Link href={releasePreviewHref(key, 'notes')} className={`inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-semibold text-violet-700 hover:underline dark:text-violet-200 ${linkFocus}`}>
                    {RELEASE_PREVIEWS[key].label} <ArrowRight aria-hidden="true" className="size-3.5" />
                  </Link>}
                </div>
              );
            }
            return <p key={i} className="leading-relaxed text-muted-foreground">{formatInline(paragraph)}</p>;
          })}
        </div>
      </article>

      <nav aria-label="Other updates" className="grid gap-3 border-t border-border pt-6 sm:grid-cols-2">
        {([[older, 'Previous entry'], [newer, 'Next entry']] as const).map(([target, label]) => {
          if (!target) return null;
          return (
            <Link key={target.slug} href={`/changelog/${target.slug}`} className={`group rounded-xl border border-border bg-card/60 p-4 ${linkFocus}`}>
              <span className="text-xs font-semibold text-muted-foreground">{label} · {entryLabel(target)}</span>
              <span className="mt-1 flex items-center justify-between gap-2 text-sm font-semibold group-hover:underline">
                {target.title} <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
