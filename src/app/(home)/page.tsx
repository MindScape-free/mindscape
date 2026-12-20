import { Metadata } from 'next';
import Home from '../HomeClient';
import Link from 'next/link';
import { ArrowUpRight, LogIn, MessageSquareText, Network, ShieldCheck } from 'lucide-react';

export const metadata: Metadata = {
  title: 'MindScape | AI Visual Learning & Mind Map Generator',
  description: 'Turn any topic, PDF, video, or website into an interactive mind map. MindScape helps you understand complex topics faster with AI.',
  keywords: ['AI Mind Map Generator', 'Knowledge Graph Generator', 'Visual Learning Tool', 'Study Tool', 'AI Learning Platform'],
  openGraph: {
    title: 'MindScape - AI Visual Learning & Mind Mapping',
    description: 'Turn any topic, PDF, video, or website into an interactive mind map.',
    images: ['/MindScape-Logo.png'],
  },
};

const footerLinkClass = 'inline-flex min-h-11 items-center gap-2 rounded-xl border border-border/80 bg-background/35 px-3 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card';

export default function Page() {
  return (
    <>
      <Home />
      <footer
        id="about-mindscape"
        aria-labelledby="about-mindscape-title"
        className="mx-auto w-full max-w-7xl px-4 pb-24 pt-4 sm:px-6 sm:pb-14"
      >
        <div className="rounded-[1.4rem] border border-border/80 bg-card/75 px-4 py-5 shadow-sm sm:rounded-3xl sm:px-6 sm:py-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-6">
            <div className="flex min-w-0 items-start gap-3 sm:gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-violet-300">
                <Network className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="about-mindscape-title" className="text-base font-semibold tracking-tight text-foreground">
                  About MindScape
                </h2>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  Turn topics, notes, PDFs, and links into interactive mind maps you can explore and learn from.
                </p>
              </div>
            </div>
            <nav aria-label="MindScape footer" className="flex flex-wrap items-center gap-2">
              <Link href="/privacy" className={footerLinkClass}>
                <ShieldCheck className="size-4 shrink-0 text-violet-300" aria-hidden="true" />
                Privacy Policy
                <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link href="/feedback" className={footerLinkClass}>
                <MessageSquareText className="size-4 shrink-0 text-violet-300" aria-hidden="true" />
                Feedback
                <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </nav>
          </div>

          <div className="mt-4 flex items-start gap-2.5 border-t border-border/70 pt-4 text-sm leading-relaxed text-muted-foreground">
            <LogIn className="mt-0.5 size-4 shrink-0 text-violet-300/85" aria-hidden="true" />
            <p><strong className="font-medium text-foreground">Google sign-in is optional.</strong> MindScape uses basic profile information to sign you in and link saved maps to your account, not to generate images.</p>
          </div>
        </div>
      </footer>
    </>
  );
}
