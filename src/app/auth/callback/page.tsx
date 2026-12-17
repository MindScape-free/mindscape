'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase-db';
import { clearGoogleSignInActivity, completeGoogleSignInActivity } from '@/lib/auth-login-activity';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [status, setStatus] = useState('Completing sign-in...');

  useEffect(() => {
    let active = true;
    async function handleCallback() {
      const supabase = getSupabaseClient();

      // Check for error in query params first (never reflect raw param into UI or redirect)
      const url = new URL(window.location.href);
      const error = url.searchParams.get('error');

      if (error) {
        clearGoogleSignInActivity();
        console.error('[Auth Callback] Sign-in error returned in URL');
        if (active) setStatus("We couldn't finish signing you in. Taking you back...");
        setTimeout(() => router.push('/login?error=auth_failed'), 1500);
        return;
      }

      const { data, error: sessionError } = await supabase.auth.getSession();

      if (!active) return;

      if (sessionError) {
        clearGoogleSignInActivity();
        console.error('[Auth Callback] Session error:', sessionError.message);
        if (active) setStatus("We couldn't start your session. Taking you back...");
        setTimeout(() => router.push('/login?error=session_error'), 1500);
        return;
      }

      if (data?.session) {
        completeGoogleSignInActivity(data.session.user);
        if (window.location.hash.includes('access_token')) window.location.hash = '';
        let destination = '/';
        try {
          const savedRedirect = window.sessionStorage.getItem('mindscape:oauth_redirect');
          window.sessionStorage.removeItem('mindscape:oauth_redirect');
          if (savedRedirect && savedRedirect.startsWith('/') && !savedRedirect.startsWith('//')) {
            destination = savedRedirect;
          }
        } catch {
          // Ignore storage restrictions
        }
        if (active) setStatus(destination === '/' ? 'Signed in! Taking you home...' : 'Signed in! Taking you back...');
        setTimeout(() => router.push(destination), 800);
      } else {
        clearGoogleSignInActivity();
        if (active) setStatus('No active session found. Taking you back...');
        setTimeout(() => router.push('/login?error=no_session'), 1500);
      }
    }

    handleCallback();
    return () => { active = false; };
  }, [router]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[calc(100dvh-var(--navbar-height))] flex items-center justify-center bg-background text-foreground px-4"
    >
      <div className="clay-card rounded-2xl p-8 max-w-sm w-full text-center space-y-4">
        <Loader2 className="h-8 w-8 animate-spin text-accent mx-auto" aria-hidden="true" />
        <p className="text-base font-medium text-foreground">{status}</p>
      </div>
    </div>
  );
}
