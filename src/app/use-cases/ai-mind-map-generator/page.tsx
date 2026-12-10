import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Network } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'AI Mind Map Generator - Create Knowledge Graphs Instantly | MindScape',
  description: 'Use MindScape\'s AI Mind Map Generator to transform text, PDFs, and videos into interactive visual maps. Boost your productivity and learning speed.',
  keywords: ['AI mind map generator', 'automatic mind mapping', 'AI brainstorming', 'visual knowledge graph', 'PDF mind map'],
  openGraph: {
    title: 'AI Mind Map Generator - MindScape',
    description: 'Transform your thoughts, PDFs, and videos into interactive structured knowledge graphs.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/use-cases/ai-mind-map-generator`,
  },
};

export default function AIMindMapGeneratorPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-24 text-foreground sm:px-6 sm:pt-32">
      <section className="rounded-3xl border border-border bg-card/75 px-5 py-9 sm:px-10 sm:py-14">
        <div className="flex size-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-violet-300">
          <Network className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-5xl">AI Mind Map Generator</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Turn topics, PDFs, notes, or links into a mind map. Explore related ideas branch by branch instead of reading one long summary.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild className="min-h-11 gap-2 rounded-xl">
            <Link href="/">Create a map <ArrowRight className="size-4" aria-hidden="true" /></Link>
          </Button>
          <Button asChild variant="outline" className="min-h-11 rounded-xl">
            <Link href="/canvas?tour=mindscape">Explore a sample</Link>
          </Button>
        </div>
      </section>
      <section aria-labelledby="map-generator-steps" className="mt-8">
        <h2 id="map-generator-steps" className="text-xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            ['Add a source', 'Start with a topic, paste a link, or add a file.'],
            ['Build your map', 'MindScape organizes the material into topics and branches.'],
            ['Explore and study', 'Open a branch, ask a question, or quiz yourself on what you learned.'],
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
