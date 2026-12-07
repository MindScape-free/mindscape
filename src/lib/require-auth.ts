'use server';

import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getEnv } from '@/lib/env';

/**
 * Verifies the authenticated user's session from cookies in a Server Action.
 * Returns the verified user ID — throws if no valid session exists.
 *
 * Usage:
 *   const userId = await requireAuth();
 */
export async function requireAuth(): Promise<string> {
  const { supabaseUrl, supabaseAnonKey } = getEnv();
  const cookieStore = await cookies();

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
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
