import { getSupabaseAdmin } from '@/lib/supabase-server';
import type { ModelType } from '@/types/agents';

export interface ResolvedAgent {
  id: string;
  name: string;
  category: string;
  systemPrompt: string;
  metadata: Record<string, unknown>;
  model: {
    id: string;
    name: string;
    model: string;
    url: string;
    apiKey: string;
    provider: string;
    type: ModelType;
  } | null;
}

/**
 * Resolves the latest active agent for a given category (server-side only).
 * Includes the unmasked model API key and URL so server routes can invoke it.
 */
export async function resolveActiveAgent(
  category: string,
  agentId?: string
): Promise<ResolvedAgent | null> {
  try {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('app_agents' as never)
      .select('*, app_models(id, name, model, url, api_key, provider, type, is_active)')
      .eq('is_active', true);

    if (agentId) {
      query = query.eq('id', agentId);
    } else {
      query = query.eq('category', category).order('updated_at', { ascending: false }).limit(1);
    }

    const { data, error } = await query.maybeSingle();

    if (error || !data) {
      return null;
    }

    const row = data as Record<string, unknown>;
    const m = row.app_models as Record<string, unknown> | null | undefined;
    const modelActive = m && m.is_active !== false;

    return {
      id: String(row.id),
      name: String(row.name ?? ''),
      category: String(row.category ?? category),
      systemPrompt: String(row.system_prompt ?? ''),
      metadata: (row.metadata as Record<string, unknown>) || {},
      model:
        m && modelActive
          ? {
              id: String(m.id),
              name: String(m.name ?? ''),
              model: String(m.model ?? ''),
              url: String(m.url ?? ''),
              apiKey: String(m.api_key ?? ''),
              provider: String(m.provider ?? 'openai-compatible'),
              type: (m.type as ModelType) || 'text',
            }
          : null,
    };
  } catch {
    return null;
  }
}
