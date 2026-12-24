import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Video } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'YouTube to Mind Map - Convert Videos to Visual Notes',
  description: 'Paste any YouTube link and turn lectures, tutorials, or podcasts into structured mind maps with MindScape AI. Learn key takeaways in minutes.',
  keywords: ['YouTube to mind map', 'video to mind map', 'AI YouTube summarizer', 'lecture notes from YouTube', 'visual video summary'],
  openGraph: {
    title: 'YouTube to Mind Map - MindScape',
    description: 'Turn YouTube lectures, tutorials, and talks into interactive mind maps you can explore and quiz yourself on.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/use-cases/youtube-to-mind-map`,
  },
};

export default function YouTubeToMindMapPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-24 text-foreground sm:px-6 sm:pt-32">
      <section className="rounded-3xl border border-border bg-card/75 px-5 py-9 sm:px-10 sm:py-14">
        <div className="flex size-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-violet-300">
          <Video className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-5xl">YouTube to Mind Map</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Paste a lecture, tutorial, or podcast link and get a clean visual map of every major idea. Review a one-hour video in minutes without scrubbing back and forth.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild className="min-h-11 gap-2 rounded-xl">
            <Link href="/">Map a video <ArrowRight className="size-4" aria-hidden="true" /></Link>
          </Button>
          <Button asChild variant="outline" className="min-h-11 rounded-xl">
            <Link href="/canvas?tour=mindscape">Explore a sample</Link>
          </Button>
        </div>
      </section>
      <section aria-labelledby="youtube-steps" className="mt-8">
        <h2 id="youtube-steps" className="text-xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            ['Paste a link', 'Add any public YouTube video with captions or a transcript.'],
            ['Organize key topics', 'MindScape turns the transcript into nested branches and crisp summaries.'],
            ['Review & retain', 'Ask questions about any section, expand concepts, or test yourself with a quiz.'],
          ].map(([title, description]) => (
            <li key={title} className="rounded-2xl border border-border bg-card/60 p-4">
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
