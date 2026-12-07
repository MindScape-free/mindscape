import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { CHANGELOG_DATA } from '@/lib/changelog-data';
import { cn } from '@/lib/utils';
import { ArrowLeft, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';

const impactConfig = {
  major: { label: 'Major', text: 'text-violet-300', bg: 'bg-primary/15 border-primary/30' },
  minor: { label: 'Minor', text: 'text-blue-300', bg: 'bg-blue-500/15 border-blue-500/30' },
  patch: { label: 'Patch', text: 'text-muted-foreground', bg: 'bg-white/5 border-white/15' },
};

type Props = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return CHANGELOG_DATA.map((entry) => ({ slug: entry.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entry = CHANGELOG_DATA.find((e) => e.slug === slug);
  if (!entry) {
    return { title: 'Update Not Found' };
  }
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app';
  return {
    title: `${entry.title} (v${entry.version})`,
    description: entry.summary,
    alternates: {
      canonical: `${baseUrl}/changelog/${entry.slug}`,
    },
  };
}

export default async function ChangelogArticlePage({ params }: Props) {
  const { slug } = await params;
  const entryIndex = CHANGELOG_DATA.findIndex((e) => e.slug === slug);
  if (entryIndex === -1) notFound();

  const entry = CHANGELOG_DATA[entryIndex];
  const impact = impactConfig[entry.impact];
  const prevEntry = entryIndex < CHANGELOG_DATA.length - 1 ? CHANGELOG_DATA[entryIndex + 1] : null;
  const nextEntry = entryIndex > 0 ? CHANGELOG_DATA[entryIndex - 1] : null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Cover */}
      <div className="relative h-[260px] md:h-[340px] overflow-hidden">
        <Image
          src={entry.coverImage}
          alt={entry.title}
          fill
          priority
          sizes="100vw"
          className="object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/50 to-transparent" />
        <div className="absolute top-6 left-4 sm:left-6 z-10">
          <Link
            href="/changelog"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground transition-colors uppercase tracking-widest px-3 py-1.5 rounded-full clay-btn"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Changelog
          </Link>
        </div>
      </div>

      {/* Article */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 -mt-16 relative z-10 pb-24">
        <article>
          {/* Meta row */}
          <div className="flex flex-wrap items-center gap-2.5 mb-6">
            <span className={cn("inline-flex items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-widest", impact.text, impact.bg)}>
              {impact.label}
            </span>
            <span className="text-[11px] font-mono text-muted-foreground bg-white/5 border border-white/10 px-2.5 py-1 rounded-lg">
              v{entry.version}
            </span>
            <span className="text-xs text-muted-foreground">{entry.date}</span>
          </div>

          {/* Title */}
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black text-foreground tracking-tight leading-tight mb-4">
            {entry.title}
          </h1>

          {/* Summary */}
          <p className="text-base text-muted-foreground leading-relaxed mb-8 border-l-2 border-primary/50 pl-4">
            {entry.summary}
          </p>

          {/* Tags */}
          <div className="flex flex-wrap gap-1.5 mb-10">
            {entry.tags.map((tag) => (
              <span
                key={tag}
                className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] text-muted-foreground uppercase tracking-wider font-semibold"
              >
                {tag}
              </span>
            ))}
          </div>

          {/* Highlights */}
          <div className="mb-12">
            <div className="flex items-center gap-2 mb-5">
              <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">Key Highlights</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {entry.highlights.map((item, idx) => (
                <div
                  key={idx}
                  className="flex gap-3.5 p-4 rounded-xl bg-card border border-border"
                >
                  <div className={cn("shrink-0 w-9 h-9 rounded-lg flex items-center justify-center", item.color)}>
                    <item.icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-foreground mb-1">{item.title}</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Divider */}
          <div className="h-px bg-border mb-10" />

          {/* Body content */}
          <div className="space-y-5">
            {entry.content.map((paragraph, idx) => {
              if (paragraph.startsWith('## ')) {
                return (
                  <h2 key={idx} className="text-xl font-black text-foreground pt-4 tracking-tight">
                    {paragraph.replace('## ', '')}
                  </h2>
                );
              }
              return (
                <p key={idx} className="text-[15px] text-muted-foreground leading-[1.8]">
                  {paragraph}
                </p>
              );
            })}
          </div>

          {/* Divider */}
          <div className="h-px bg-border my-12" />

          {/* Prev / Next */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {prevEntry ? (
              <Link href={`/changelog/${prevEntry.slug}`} className="group block rounded-xl">
                <div className="clay-card p-4 rounded-xl">
                  <div className="flex items-center gap-1 text-muted-foreground text-[11px] uppercase tracking-widest font-bold mb-2">
                    <ChevronLeft className="h-3 w-3" aria-hidden="true" /> Older
                  </div>
                  <p className="text-sm font-bold text-foreground group-hover:text-accent transition-colors truncate">{prevEntry.title}</p>
                  <span className="text-[11px] text-muted-foreground font-mono">v{prevEntry.version}</span>
                </div>
              </Link>
            ) : <div />}

            {nextEntry ? (
              <Link href={`/changelog/${nextEntry.slug}`} className="group block rounded-xl">
                <div className="clay-card p-4 rounded-xl sm:text-right">
                  <div className="flex items-center sm:justify-end gap-1 text-muted-foreground text-[11px] uppercase tracking-widest font-bold mb-2">
                    Newer <ChevronRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-bold text-foreground group-hover:text-accent transition-colors truncate">{nextEntry.title}</p>
                  <span className="text-[11px] text-muted-foreground font-mono">v{nextEntry.version}</span>
                </div>
              </Link>
            ) : <div />}
          </div>
        </article>
      </div>
    </div>
  );
}
