'use server';

import { AsyncLocalStorage } from 'node:async_hooks';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getEnv } from '@/lib/env';
import { hasRecentAuthentication } from '@/lib/account-deletion';

const verifiedUserStorage = new AsyncLocalStorage<string>();

/** Run a server-side callback with a pre-verified userId (e.g. from Bearer auth in an API route). */
export async function runWithVerifiedUserId<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return verifiedUserStorage.run(userId, fn);
}

async function createActionAuthClient() {
  const { supabaseUrl, supabaseAnonKey } = getEnv();
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, {
              ...options,
              sameSite: options?.sameSite ?? 'lax',
              secure: process.env.NODE_ENV === 'production' ? true : options?.secure,
            })
          );
        } catch {
          // Called from a Server Action where the response is not yet mutable.
          // Safe to ignore — the session refresh will be picked up on the next request.
        }
      },
    },
  });
}

/** Validate the account with Auth, then read its verified authentication timestamp. */
export async function getVerifiedAccountSession() {
  const supabase = await createActionAuthClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return null;
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims || data.claims.sub !== user.id) return null;
  return { userId: user.id, recent: hasRecentAuthentication(data.claims.amr) };
}

/** Return verified user identity when signed in, or null for guests. */
export async function getOptionalAuthUser(): Promise<{
  userId: string;
  email: string | null;
  name: string | null;
} | null> {
  try {
    const supabase = await createActionAuthClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return null;
    const rawName = user.user_metadata?.username || user.user_metadata?.full_name || user.email?.split('@')[0] || null;
    return {
      userId: user.id,
      email: user.email ?? null,
      name: typeof rawName === 'string' ? rawName : null,
    };
  } catch {
    return null;
  }
}

/** Return the authenticated account ID, or reject the action. */
export async function requireAuth(): Promise<string> {
  const scopedUserId = verifiedUserStorage.getStore();
  if (scopedUserId) {
    return scopedUserId;
  }

  const supabase = await createActionAuthClient();
  try {
    const { data: { user }, error } = await supabase.auth.getUser();

    if (error) {
      const msg = error.message || String(error);
      if (
        msg.includes('fetch failed') ||
        msg.includes('timeout') ||
        msg.includes('ConnectTimeoutError') ||
        msg.includes('UND_ERR_CONNECT_TIMEOUT')
      ) {
        throw new Error('Database connection timed out. Please click Try Again.');
      }
      throw new Error('Authentication required. Please sign in.');
    }

    if (!user) {
      throw new Error('Authentication required. Please sign in.');
    }

    return user.id;
  } catch (err: any) {
    const msg = err?.message || String(err);
    const causeCode = err?.cause?.code || err?.code;
    if (
      msg.includes('fetch failed') ||
      msg.includes('timeout') ||
      msg.includes('ConnectTimeoutError') ||
      causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      err?.name === 'AbortError'
    ) {
      throw new Error('Network connection to server timed out. Please click Try Again.');
    }
    throw err;
  }
}

/**
 * Verifies the caller is an authenticated admin.
 * Returns the verified user ID — throws if not authenticated or not admin.
 */
export async function requireAdmin(): Promise<string> {
  const userId = await requireAuth();

  const rawAdminIds = process.env.ADMIN_USER_IDS || process.env.NEXT_PUBLIC_ADMIN_USER_IDS || '';
  const adminIds = rawAdminIds
    .split(',')
    .map(id => id.trim())
    .filter(Boolean);

  if (adminIds.includes(userId)) {
    return userId;
  }

  // Fallback: check database
  try {
    const { getSupabaseAdmin } = await import('@/lib/supabase-server');
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from('users')
      .select('is_admin')
      .eq('id', userId)
      .single();

    if (data?.is_admin === true) {
      return userId;
    }
  } catch (err) {
    console.error('[requireAdmin] Admin check failed:', err);
  }

  throw new Error('Admin privileges required.');
}

/** Get a verified Supabase access token for the independently hosted agent service. */
export async function getAgentAccessToken(): Promise<string | null> {
  const supabase = await createActionAuthClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user.id === user.id ? session.access_token : null;
}
