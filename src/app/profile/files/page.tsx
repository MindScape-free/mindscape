'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';

export default function StoredFiles() {
  const { session, isUserLoading } = useAuth();

  return (
    <main className="min-h-screen bg-background text-foreground pt-24 pb-16 px-4 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-4">
        <Link href="/profile" className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Back to profile
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Stored attachments</h1>

        {isUserLoading ? (
          <p role="status" className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Loading attachments…
          </p>
        ) : !session?.access_token ? (
          <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            <Link href="/login?redirect=%2Fprofile%2Ffiles" className="text-foreground underline underline-offset-4">
              Sign in
            </Link>{' '}
            to view stored attachments.
          </p>
        ) : (
          <div className="rounded-xl border border-border bg-card p-6 space-y-2">
            <h2 className="text-base font-semibold text-foreground">No external attachment storage active</h2>
            <p className="text-sm text-muted-foreground">
              Source files are processed directly in your session without an external agent storage backend.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
