'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { SupabaseClient, Session, AuthChangeEvent } from '@supabase/supabase-js';
import { createClient } from '@/lib/client';
import { requestGuestMapImport, requestGoogleGuestMapImport } from '@/lib/guest-map-import';
import { beginGoogleSignInActivity, clearGoogleSignInActivity, recordSignInActivity } from '@/lib/auth-login-activity';

export interface User {
  id: string;
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  user_metadata?: Record<string, any>;
}

interface AuthContextType {
  supabase: SupabaseClient | null;
  user: User | null;
  session: Session | null;
  isUserLoading: boolean;
  recoveryUserId: string | null;
  signIn: (email: string, password: string, saveGuestMaps?: boolean) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, username?: string) => Promise<{ error: Error | null; needsEmailConfirmation?: boolean }>;
  signOut: (scope?: 'local' | 'global') => Promise<void>;
  signInWithGoogle: (saveGuestMaps?: boolean) => Promise<{ error: Error | null }>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextType>({
  supabase: null,
  user: null,
  session: null,
  isUserLoading: true,
  recoveryUserId: null,
  signIn: async () => ({ error: null }),
  signUp: async () => ({ error: null }),
  signOut: async () => {},
  signInWithGoogle: async () => ({ error: null }),
  resetPassword: async () => ({ error: null }),
  isAdmin: false,
});

export function useAuth() {
  return useContext(AuthContext);
}

export function useUser() {
  const { user, isUserLoading } = useContext(AuthContext);
  return { user, isUserLoading };
}

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [supabase] = useState<SupabaseClient>(() => createClient());
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isUserLoading, setIsUserLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [recoveryUserId, setRecoveryUserId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let adminTimer: ReturnType<typeof setTimeout> | undefined;
    let activeUserId: string | null = null;
    let hasAuthEvent = false;

    const applySession = (nextSession: Session | null) => {
      if (cancelled) return;
      const nextUser = nextSession?.user;
      setSession(nextSession);
      setUser(prev => {
        if (!nextUser) return null;
        const email = nextUser.email || null;
        const displayName = (nextUser.user_metadata?.username as string | null) || nextUser.email?.split('@')[0] || null;
        const photoURL = (nextUser.user_metadata?.avatar_url as string | null) || null;
        if (
          prev &&
          prev.id === nextUser.id &&
          prev.email === email &&
          prev.displayName === displayName &&
          prev.photoURL === photoURL
        ) {
          return prev;
        }
        return {
          id: nextUser.id,
          uid: nextUser.id,
          email,
          displayName,
          photoURL,
        };
      });
      setIsUserLoading(false);

      const nextId = nextUser?.id ?? null;
      if (nextId === activeUserId) return;
      activeUserId = nextId;
      setIsAdmin(false);
      if (adminTimer !== undefined) clearTimeout(adminTimer);
      if (!nextId) return;

      // Auth events must return before making another request with this client.
      adminTimer = setTimeout(async () => {
        try {
          const { data } = await supabase.from('users').select('is_admin').eq('id', nextId).single();
          if (!cancelled && activeUserId === nextId) setIsAdmin(data?.is_admin === true);
        } catch (err) {
          console.error('Admin status check failed:', err);
        }
      }, 0);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, nextSession: Session | null) => {
      if (event === 'PASSWORD_RECOVERY') setRecoveryUserId(nextSession?.user.id ?? null);
      else if (event === 'SIGNED_OUT' || event === 'USER_UPDATED') setRecoveryUserId(null);
      hasAuthEvent = true;
      applySession(nextSession);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) console.error('Failed to get auth session:', error);
      if (!hasAuthEvent) applySession(data.session);
    }).catch(err => {
      console.error('Failed to get auth session:', err);
      if (!hasAuthEvent) applySession(null);
    });

    return () => {
      cancelled = true;
      if (adminTimer !== undefined) clearTimeout(adminTimer);
      subscription.unsubscribe();
    };
  }, [supabase]);

  const signIn = useCallback(async (email: string, password: string, saveGuestMaps = false) => {
    if (!supabase) return { error: new Error('Supabase not initialized') };
    const cancelImport = saveGuestMaps ? requestGuestMapImport(email) : undefined;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) cancelImport?.();
    else if (data?.session) recordSignInActivity(data.session.user.id, 'password');
    return { error: error as Error | null };
  }, [supabase]);

  const signUp = useCallback(async (email: string, password: string, username?: string) => {
    if (!supabase) return { error: new Error('Supabase not initialized') };
    const cancelImport = requestGuestMapImport(email);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username: username || email.split('@')[0] } },
    });
    if (error) cancelImport?.();
    else if (data?.session) recordSignInActivity(data.session.user.id, 'signup');
    return { error: error as Error | null, needsEmailConfirmation: !error && !data.session };
  }, [supabase]);

  const signOut = useCallback(async (scope: 'local' | 'global' = 'global') => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut({ scope });
    if (error) throw error;
  }, [supabase]);

  const signInWithGoogle = useCallback(async (saveGuestMaps = false) => {
    if (!supabase) return { error: new Error('Supabase not initialized') };
    const origin = typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000');
    const redirectUrl = `${origin}/auth/callback`;
    if (typeof window !== 'undefined') {
      const requestedRedirect = new URLSearchParams(window.location.search).get('redirect');
      if (requestedRedirect && requestedRedirect.startsWith('/') && !requestedRedirect.startsWith('//')) {
        try {
          window.sessionStorage.setItem('mindscape:oauth_redirect', requestedRedirect);
        } catch {
          // Ignore storage restrictions
        }
      }
    }
    const cancelImport = saveGuestMaps ? requestGoogleGuestMapImport() : undefined;
    beginGoogleSignInActivity(session?.user.last_sign_in_at);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { 
        redirectTo: redirectUrl, 
        skipBrowserRedirect: false,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      cancelImport?.();
      clearGoogleSignInActivity();
    }
    return { error: error as Error | null };
  }, [supabase, session?.user.last_sign_in_at]);

  const resetPassword = useCallback(async (email: string) => {
    if (!supabase) return { error: new Error('Supabase not initialized') };
    const origin = typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000');
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/auth/reset-password`,
    });
    return { error: error as Error | null };
  }, [supabase]);

  const value = useMemo(() => ({
    supabase,
    user,
    session,
    isUserLoading,
    recoveryUserId,
    signIn,
    signUp,
    signOut,
    signInWithGoogle,
    resetPassword,
    isAdmin,
  }), [supabase, user, session, isUserLoading, recoveryUserId, signIn, signUp, signOut, signInWithGoogle, resetPassword, isAdmin]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
