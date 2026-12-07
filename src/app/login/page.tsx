'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthForm } from '@/components/auth-form';
import { useAuth } from '@/lib/auth-context';
import { Loader2 } from 'lucide-react';

function getSafeRedirect(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/';
  }
  return value;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isUserLoading } = useAuth();
  const redirect = getSafeRedirect(searchParams.get('redirect'));

  useEffect(() => {
    if (!isUserLoading && user) {
      window.location.replace(redirect);
    }
  }, [user, isUserLoading, redirect]);

  const handleSuccess = () => {
    router.push(redirect);
  };

  if (isUserLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center justify-center gap-3 h-48 bg-card rounded-2xl border border-border p-5 shadow-xl"
      >
        <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
        <span className="text-sm text-muted-foreground">Checking your session...</span>
      </div>
    );
  }

  return <AuthForm onSuccess={handleSuccess} headingAs="h1" />;
}

export default function LoginPage() {
  return (
    <div className="min-h-[calc(100dvh-var(--navbar-height))] bg-background relative overflow-hidden flex items-center justify-center p-4">
      <div className="relative w-full max-w-md">
        <Suspense
          fallback={
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center justify-center gap-3 h-48 bg-card rounded-2xl border border-border p-5 shadow-xl"
            >
              <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
              <span className="text-sm text-muted-foreground">Loading...</span>
            </div>
          }
        >
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
