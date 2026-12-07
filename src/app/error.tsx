'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { RefreshCcw, Home, AlertTriangle } from 'lucide-react';
import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('MindScape page error:', error);
  }, [error]);

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-background text-foreground">
      <div className="max-w-md w-full text-center space-y-6">
        <div className="flex flex-col items-center gap-4">
          <div className="h-16 w-16 rounded-2xl bg-destructive/15 border border-destructive/30 flex items-center justify-center">
            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
              Something went wrong
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
              We hit an unexpected problem loading this page. Your saved mind maps are safe.
            </p>
          </div>
        </div>

        <div className="clay-card rounded-2xl p-6 space-y-4">
          {error.digest && (
            <p className="text-xs text-muted-foreground font-mono break-all">
              Reference code: {error.digest}
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <Button
              onClick={() => reset()}
              className="flex-1 h-11 rounded-xl font-semibold flex items-center justify-center gap-2"
            >
              <RefreshCcw className="h-4 w-4" aria-hidden="true" />
              Try again
            </Button>

            <Link href="/" className="flex-1">
              <Button
                variant="outline"
                className="w-full h-11 rounded-xl font-semibold flex items-center justify-center gap-2"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                Go home
              </Button>
            </Link>
          </div>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          If this keeps happening, try refreshing the page or let us know on the feedback page.
        </p>
      </div>
    </div>
  );
}
