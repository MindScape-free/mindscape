import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { getEnv } from './env';

let cachedAdmin: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedAdmin) return cachedAdmin;
  const { supabaseUrl, supabaseServiceRoleKey, supabaseAnonKey } = getEnv();

  if (!supabaseServiceRoleKey && process.env.NODE_ENV === 'production') {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required in production for admin operations.');
  }

  const key = supabaseServiceRoleKey || supabaseAnonKey;

  cachedAdmin = createClient(supabaseUrl, key, { auth: { persistSession: false } });
  return cachedAdmin;
}

export interface RequestAuthResult {
  authorized: boolean;
  uid?: string;
  error?: string;
}

/**
 * Verifies a Bearer token from the Authorization header via Supabase Auth.
 * Fails closed when the header is missing, malformed, or invalid.
 */
export async function verifyBearerUser(request: Request): Promise<RequestAuthResult> {
  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return { authorized: false, error: 'Missing or invalid Authorization header' };
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return { authorized: false, error: 'Missing bearer token' };
    }

    const supabase = getSupabaseAdmin();
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      return { authorized: false, error: 'Invalid or expired authentication token' };
    }

    return { authorized: true, uid: user.id };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[Auth] Bearer token verification failed:', msg);
    return { authorized: false, error: 'Authentication verification failed' };
  }
}

/**
 * Verifies an API caller using either a Bearer token OR the Supabase SSR cookie session.
 * Intended for same-origin browser fetch calls and token-authenticated API clients.
 */
export async function verifyApiUser(request: Request): Promise<RequestAuthResult> {
  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return verifyBearerUser(request);
  }

  try {
    const { cookies } = await import('next/headers');
    const cookieStore = await cookies();
    const { supabaseUrl, supabaseAnonKey } = getEnv();

    const supabase = createServerClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              );
            } catch {
              // The `setAll` method was called from a Server Component.
              // This can be ignored if you have middleware refreshing
              // user sessions.
            }
          },
        },
      }
    );

    const { data: { user }, error } = await supabase.auth.getUser();

    if (error || !user) {
      return { authorized: false, error: 'Authentication required' };
    }

    return { authorized: true, uid: user.id };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[Auth] Session cookie verification failed:', msg);
    return { authorized: false, error: 'Authentication required' };
  }
}

/**
 * Verifies the caller has a valid Bearer token AND holds admin privileges.
 * Fails closed on any missing/invalid token or role check failure.
 */
export async function verifyAdminRequest(request: Request): Promise<RequestAuthResult> {
  const bearer = await verifyBearerUser(request);
  if (!bearer.authorized || !bearer.uid) {
    return bearer;
  }

  const isAdmin = await isUserAdminServer(bearer.uid);
  if (!isAdmin) {
    return { authorized: false, uid: bearer.uid, error: 'Unauthorized: Not an admin' };
  }

  return { authorized: true, uid: bearer.uid };
}


export interface UserImageSettings {
  pollinationsApiKey?: string;
  openrouterApiKey?: string;
  nvidiaApiKey?: string;
  freellmapiApiKey?: string;
  freellmapiBaseUrl?: string;
  preferredModel?: string;
  apiKeyCreatedAt?: number;
  apiKeyLastUsed?: number;
}

export async function getUserImageSettingsAdmin(userId: string): Promise<UserImageSettings | null> {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('user_settings')
      .select('pollinations_api_key, openrouter_api_key, nvidia_api_key, freellmapi_api_key, freellmapi_base_url, image_model, api_key_created_at, api_key_last_used')
      .eq('user_id', userId)
      .single();

    if (error) {
      if (error.message?.includes('freellmapi_')) {
        const fallback = await supabase
          .from('user_settings')
          .select('pollinations_api_key, openrouter_api_key, nvidia_api_key, image_model, api_key_created_at, api_key_last_used')
          .eq('user_id', userId)
          .single();
        if (fallback.error || !fallback.data) return null;
        return {
          pollinationsApiKey: fallback.data.pollinations_api_key,
          openrouterApiKey: fallback.data.openrouter_api_key,
          nvidiaApiKey: fallback.data.nvidia_api_key,
          preferredModel: fallback.data.image_model,
          apiKeyCreatedAt: fallback.data.api_key_created_at,
          apiKeyLastUsed: fallback.data.api_key_last_used,
        };
      }
      return null;
    }

    if (!data) return null;
    return {
      pollinationsApiKey: data.pollinations_api_key,
      openrouterApiKey: data.openrouter_api_key,
      nvidiaApiKey: data.nvidia_api_key,
      freellmapiApiKey: data.freellmapi_api_key,
      freellmapiBaseUrl: data.freellmapi_base_url,
      preferredModel: data.image_model,
      apiKeyCreatedAt: data.api_key_created_at,
      apiKeyLastUsed: data.api_key_last_used,
    };
  } catch (error) {
    console.error('Error in getUserImageSettingsAdmin:', error);
    return null;
  }
}

export async function getMindMapAdmin(mapId: string): Promise<any | null> {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from('mindmaps').select('*').eq('id', mapId).single();
    if (error || !data) return null;
    return data;
  } catch (error) {
    console.error('Error in getMindMapAdmin:', error);
    return null;
  }
}

export async function isUserAdminServer(userId: string): Promise<boolean> {
  if (!userId) return false;
  
  // 1. Check Env Variable (Master override - prefers server-only ADMIN_USER_IDS)
  const rawAdminIds = process.env.ADMIN_USER_IDS || process.env.NEXT_PUBLIC_ADMIN_USER_IDS || '';
  const adminIds = rawAdminIds.split(',').map(s => s.trim()).filter(Boolean);
  if (adminIds.includes(userId)) return true;

  // 2. Check Database column
  try {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from('users')
      .select('is_admin')
      .eq('id', userId)
      .single();
    
    return data?.is_admin === true;
  } catch (e) {
    console.error('Admin check failed:', e);
    return false;
  }
}

export async function logActivityAdmin(entry: Record<string, any>): Promise<void> {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('admin_activity_log').insert({
      ...entry,
      timestamp: entry.timestamp || new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error logging activity:', error);
  }
}

/**
 * @deprecated admin_stats is deprecated. Metrics are now computed from
 * user_profiles/events via recompute_platform_stats().
 */
