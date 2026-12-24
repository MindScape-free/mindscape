import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Study Notes Mind Map - Revise Faster with AI Visual Maps',
  description: 'Transform raw class notes and outlines into clean study mind maps and practice quizzes with MindScape AI. Built for students and lifelong learners.',
  keywords: ['study notes mind map', 'exam revision tool', 'AI study guide', 'turn notes into mind map', 'visual revision notes'],
  openGraph: {
    title: 'Study Notes Mind Map - MindScape',
    description: 'Turn messy notes into structured mind maps, summaries, and interactive quizzes for faster exam prep.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/use-cases/study-notes-mind-map`,
  },
};

export default function StudyNotesMindMapPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-24 text-foreground sm:px-6 sm:pt-32">
      <section className="rounded-3xl border border-border bg-card/75 px-5 py-9 sm:px-10 sm:py-14">
        <div className="flex size-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-violet-300">
          <BookOpen className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-5xl">Study Notes Mind Map</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Paste rough lecture notes or combine multiple sources into one connected map. Spot relationships between topics and quiz yourself before exam day.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild className="min-h-11 gap-2 rounded-xl">
            <Link href="/">Organize your notes <ArrowRight className="size-4" aria-hidden="true" /></Link>
          </Button>
          <Button asChild variant="outline" className="min-h-11 rounded-xl">
            <Link href="/canvas?tour=mindscape">Explore a sample</Link>
          </Button>
        </div>
      </section>
      <section aria-labelledby="study-steps" className="mt-8">
        <h2 id="study-steps" className="text-xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            ['Paste or combine notes', 'Start from raw text, bullet points, or mix notes with links and PDFs.'],
            ['See the big picture', 'MindScape groups related ideas into clear topic trees and visual branches.'],
            ['Active recall', 'Switch to Branch View, listen to summaries, and practice with AI-generated quizzes.'],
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
