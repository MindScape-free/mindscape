import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, MessageSquareText } from 'lucide-react';
import { StructuredData } from '@/components/seo/structured-data';

const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app';
const description = 'The story behind MindScape, an independent project built from scratch to help learners make sense of complex subjects.';

export const metadata: Metadata = {
  title: 'About MindScape | The Story Behind the Project',
  description,
  alternates: { canonical: `${baseUrl}/about` },
  openGraph: {
    title: 'The Story Behind MindScape',
    description,
    images: ['/MindScape-Logo.png'],
  },
};

const principles = [
  {
    title: 'Make the relationships visible.',
    description: 'A useful map should show why two ideas belong together. A list of terms with lines between them is only a start.',
  },
  {
    title: 'Leave room for judgment.',
    description: 'An AI-generated map is a starting point for study. Check important details against the original material and question connections that don’t hold up.',
  },
];

function ContourArtwork() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 480 360"
      fill="none"
      className="pointer-events-none absolute -right-32 top-0 -z-10 h-full w-[29rem] text-violet-600 opacity-20 sm:-right-10 sm:opacity-40 lg:right-4 lg:w-[32rem] lg:opacity-70 dark:text-violet-400"
    >
      <defs>
        <linearGradient id="about-contour-ink" x1="35" y1="300" x2="411" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="currentColor" stopOpacity=".12" />
          <stop offset=".56" stopColor="currentColor" stopOpacity=".9" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".28" />
        </linearGradient>
        <path id="about-contour-line" d="M60 295C12 247 45 200 108 173C171 146 164 85 223 60C291 30 386 47 426 102C467 157 432 218 355 229C274 241 256 278 196 299C150 315 95 329 60 295Z" />
      </defs>
      <g stroke="url(#about-contour-ink)" strokeWidth="1.15">
        {[1, 0.89, 0.78, 0.67, 0.56, 0.45, 0.34, 0.23].map((scale) => (
          <use key={scale} href="#about-contour-line" transform={`translate(248 176) scale(${scale}) translate(-248 -176)`} />
        ))}
      </g>
      <path d="M95 266C154 250 177 200 247 176C295 159 334 153 390 104" stroke="currentColor" strokeOpacity=".75" strokeDasharray="3 5" />
      <circle cx="95" cy="266" r="4" fill="currentColor" />
      <circle cx="247" cy="176" r="6" fill="currentColor" />
      <circle cx="390" cy="104" r="4" fill="currentColor" />
    </svg>
  );
}

export default function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-5 text-foreground sm:px-6 sm:pb-24 sm:pt-8">
      <StructuredData type="AboutPage" data={{ name: 'About MindScape', url: `${baseUrl}/about`, description }} />

      <header className="relative isolate overflow-hidden border-y border-border bg-gradient-to-r from-violet-500/[0.05] via-transparent to-violet-500/[0.09] px-5 py-10 sm:px-10 sm:py-16 lg:px-14 lg:py-20">
        <ContourArtwork />
        <p className="mb-5 text-xs font-semibold uppercase tracking-[0.23em] text-violet-700 dark:text-violet-300 sm:mb-7">
          The story behind MindScape
        </p>
        <h1 className="max-w-[11ch] text-4xl font-extrabold leading-[1.02] tracking-[-0.055em] sm:text-6xl lg:text-7xl">
          A place to think things through.
        </h1>
        <p className="mt-5 max-w-md text-base leading-relaxed text-muted-foreground sm:mt-7 sm:text-lg">
          A chapter can give you all the facts and still leave you wondering how they fit together. That’s the gap MindScape was built to help with.
        </p>
      </header>

      <section aria-labelledby="about-origin" className="grid gap-4 border-b border-border px-1 py-9 sm:px-4 sm:py-12 md:grid-cols-[1fr_1.8fr] md:gap-10">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-violet-700 dark:text-violet-300">The project</p>
          <h2 id="about-origin" className="text-2xl font-bold tracking-tight sm:text-3xl">Built from scratch</h2>
        </div>
        <p className="max-w-2xl leading-relaxed text-muted-foreground sm:text-lg">
          MindScape started as a project built from scratch by one person. Its focus is what happens after you read or watch something: working out what matters, tracing how ideas relate, and finding the questions worth coming back to.
        </p>
      </section>

      <section aria-labelledby="about-principles" className="grid gap-5 border-b border-border px-1 py-9 sm:px-4 sm:py-12 md:grid-cols-[1fr_1.8fr] md:gap-10">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-violet-700 dark:text-violet-300">The approach</p>
          <h2 id="about-principles" className="text-2xl font-bold tracking-tight sm:text-3xl">What guides the design</h2>
        </div>
        <ol className="max-w-2xl divide-y divide-border">
          {principles.map(({ title, description }, index) => (
            <li key={title} className="grid grid-cols-[auto_1fr] gap-4 pb-5 not-first:pt-5 last:pb-0">
              <span aria-hidden="true" className="pt-1 text-xs font-semibold tabular-nums text-violet-700 dark:text-violet-300">0{index + 1}</span>
              <div>
                <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
                <p className="mt-1 leading-relaxed text-muted-foreground">{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="about-follow" className="flex flex-col gap-4 px-1 pt-8 sm:px-4 sm:pt-10 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 id="about-follow" className="text-xl font-bold tracking-tight">Follow the project</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">See what’s changed, or tell us what made learning harder than it needed to be.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <Link href="/changelog" className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold text-violet-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring dark:text-violet-300">
            Read release notes <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
          <Link href="/feedback" className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            <MessageSquareText aria-hidden="true" className="size-4" /> Give feedback
          </Link>
        </div>
      </section>
    </div>
  );
}
