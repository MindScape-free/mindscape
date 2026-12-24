import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'PDF to Mind Map - Summarize Documents Visually with AI',
  description: 'Upload any PDF textbook, research paper, or report and turn it into an interactive mind map with MindScape AI. Study faster with visual branches and quizzes.',
  keywords: ['PDF to mind map', 'AI PDF summarizer', 'convert PDF to mind map', 'visual PDF notes', 'research paper mind map'],
  openGraph: {
    title: 'PDF to Mind Map - MindScape',
    description: 'Turn PDFs, research papers, and textbooks into structured, interactive mind maps.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/use-cases/pdf-to-mind-map`,
  },
};

export default function PdfToMindMapPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-24 text-foreground sm:px-6 sm:pt-32">
      <section className="rounded-3xl border border-border bg-card/75 px-5 py-9 sm:px-10 sm:py-14">
        <div className="flex size-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-violet-300">
          <FileText className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-5xl">PDF to Mind Map</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Upload a textbook chapter, research paper, or study guide and break it into clear, explorable branches. Jump straight to key concepts instead of skimming walls of text.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild className="min-h-11 gap-2 rounded-xl">
            <Link href="/">Upload a PDF <ArrowRight className="size-4" aria-hidden="true" /></Link>
          </Button>
          <Button asChild variant="outline" className="min-h-11 rounded-xl">
            <Link href="/canvas?tour=mindscape">Explore a sample</Link>
          </Button>
        </div>
      </section>
      <section aria-labelledby="pdf-steps" className="mt-8">
        <h2 id="pdf-steps" className="text-xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            ['Drop your PDF', 'Add any document directly from your device—processed safely in your session.'],
            ['Extract key structure', 'MindScape identifies sections, core ideas, and supporting details automatically.'],
            ['Study & quiz yourself', 'Expand tricky nodes, ask follow-up questions in chat, or generate practice quizzes.'],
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
