import 'server-only';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import type { AgentPersonalConnection } from './agent-execution';

const keyColumns = {
  pollinations: 'pollinations_api_key',
  openrouter: 'openrouter_api_key',
  nvidia: 'nvidia_api_key',
  freellmapi: 'freellmapi_api_key',
} as const;

// Call only with the verified account ID, never with an ID or credential from the request body.
export async function readAgentPersonalConnection(userId: string): Promise<AgentPersonalConnection | null> {
  const db = getSupabaseAdmin();
  const setting = await db.from('user_settings').select('provider').eq('user_id', userId).maybeSingle();
  if (setting.error) throw new Error('Could not read your AI Lab settings.');
  const provider = setting.data?.provider;
  if (typeof provider !== 'string' || !Object.hasOwn(keyColumns, provider)) return null;
  const active = provider as keyof typeof keyColumns;
  const keyColumn = keyColumns[active];
  const fields = active === 'freellmapi' ? `${keyColumn},freellmapi_base_url` : keyColumn;
  const connection = await db.from('user_settings').select(fields).eq('user_id', userId).eq('provider', active).maybeSingle();
  if (connection.error) throw new Error('Could not read your AI Lab connection.');
  const row = connection.data as Record<string, unknown> | null;
  const rawKey = row?.[keyColumn];
  const apiKey = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!apiKey) return null;
  if (active === 'freellmapi') {
    const baseUrl = typeof row?.freellmapi_base_url === 'string' ? row.freellmapi_base_url.trim() : '';
    return baseUrl ? { provider: active, apiKey, baseUrl } : null;
  }
  return { provider: active, apiKey };
}
