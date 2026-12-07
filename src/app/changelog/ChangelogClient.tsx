import { CHANGELOG_DATA } from '@/lib/changelog-data';
import { cn } from '@/lib/utils';
import Image from 'next/image';
import Link from 'next/link';
import { Sparkles, ArrowUpRight, Rocket } from 'lucide-react';

const impactConfig = {
  major: { label: 'Major', dot: 'bg-violet-400', text: 'text-violet-300' },
  minor: { label: 'Minor', dot: 'bg-blue-400', text: 'text-blue-300' },
  patch: { label: 'Patch', dot: 'bg-muted-foreground', text: 'text-muted-foreground' },
};

export function ChangelogClient() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-16 sm:pt-20 pb-12 sm:pb-16">
        <div className="flex items-center gap-2 mb-5">
          <Rocket className="h-4 w-4 text-accent" aria-hidden="true" />
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">Product Updates</span>
        </div>
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-foreground tracking-tight mb-3">
          What&apos;s new in Mind<span className="text-accent">Scape</span>
        </h1>
        <p className="text-muted-foreground text-base max-w-xl">
          Every improvement, new feature, and bug fix — in one place.
        </p>
      </div>

      {/* Timeline */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pb-24">
        <div className="relative">
          {/* Vertical line */}
          <div className="absolute left-[7px] top-2 bottom-0 w-px bg-border" aria-hidden="true" />

          <div className="space-y-0">
            {CHANGELOG_DATA.map((entry, idx) => {
              const impact = impactConfig[entry.impact];
              return (
                <div
                  key={entry.slug}
                  className="relative pl-8 sm:pl-10 pb-12 sm:pb-14"
                >
                  {/* Dot */}
                  <div
                    aria-hidden="true"
                    className={cn(
                      "absolute left-0 top-1.5 w-3.5 h-3.5 rounded-full ring-4 ring-background",
                      impact.dot,
                      idx === 0 && "shadow-[0_0_10px_hsl(var(--primary)/0.55)]"
                    )}
                  />

                  {/* Date + version */}
                  <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 mb-3">
                    <span className="text-xs text-muted-foreground font-mono">{entry.date}</span>
                    <span className={cn("text-[11px] font-bold uppercase tracking-widest", impact.text)}>
                      {impact.label}
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground">v{entry.version}</span>
                    {idx === 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary/15 border border-primary/30 text-[11px] font-bold text-accent uppercase tracking-wider">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" /> Latest
                      </span>
                    )}
                  </div>

                  {/* Card */}
                  <Link href={`/changelog/${entry.slug}`} className="group block rounded-2xl">
                    <div className="clay-card rounded-2xl overflow-hidden">
                      {/* Cover image */}
                      <div className="relative h-44 overflow-hidden">
                        <Image
                          src={entry.coverImage}
                          alt={entry.title}
                          fill
                          sizes="(max-width: 768px) 100vw, 832px"
                          className="object-cover opacity-55 group-hover:opacity-75 group-hover:scale-[1.02] transition-all duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
                      </div>

                      {/* Body */}
                      <div className="px-5 sm:px-6 py-5">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <h2 className="text-lg font-bold text-foreground group-hover:text-accent transition-colors leading-snug mb-2">
                              {entry.title}
                            </h2>
                            <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">
                              {entry.summary}
                            </p>
                          </div>
                          <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-accent group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" aria-hidden="true" />
                        </div>

                        {/* Tags */}
                        <div className="flex flex-wrap gap-1.5 mt-4">
                          {entry.tags.map(tag => (
                            <span
                              key={tag}
                              className="px-2.5 py-0.5 rounded-md bg-white/5 border border-white/10 text-[11px] text-muted-foreground uppercase tracking-wider font-semibold"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
