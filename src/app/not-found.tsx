import Link from 'next/link';
import { Compass, Home, Network } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MINDSCAPE_TOUR_URL } from '@/lib/mindscape-tour';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center px-4 pt-20 pb-16">
      <div className="max-w-lg w-full text-center space-y-6 rounded-3xl border border-border bg-card/60 p-8 sm:p-10 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 border border-primary/30 text-accent">
          <Network className="h-7 w-7" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">404</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Page not found</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The page or mind map you requested does not exist or may have been moved.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Button asChild className="w-full sm:w-auto gap-2">
            <Link href="/">
              <Home className="h-4 w-4" aria-hidden="true" />
              Go Home
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto gap-2">
            <Link href={MINDSCAPE_TOUR_URL}>
              <Compass className="h-4 w-4" aria-hidden="true" />
              Canvas Tour
            </Link>
          </Button>
          <Button asChild variant="ghost" className="w-full sm:w-auto">
            <Link href="/community">Browse Community</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
