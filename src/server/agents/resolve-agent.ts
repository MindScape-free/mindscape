import { getSupabaseAdmin } from '@/lib/supabase-server';
import { readAgentCategories, readAgentTemperature } from '@/types/agents';
import { isAgentProvider, type AgentCategory, type AgentProvider } from './model-catalog';

export interface ResolvedAgent {
  id: string;
  name: string;
  category: AgentCategory;
  systemPrompt: string;
  temperature: number | null;
  provider: AgentProvider;
}

export async function resolveActiveAgent(category: AgentCategory, agentId: string): Promise<ResolvedAgent | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('app_agents' as never)
    .select('id,name,category,system_prompt,metadata')
    .eq('id', agentId)
    .eq('is_active', true)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  const metadata = (row.metadata as Record<string, unknown> | null) ?? {};
  const categories = readAgentCategories(row.category, metadata.categories);
  if (!categories.includes(category)) return null;
  const rawProvider = row.provider ?? metadata.provider;
  return {
    id: String(row.id), name: String(row.name), category,
    systemPrompt: String(row.system_prompt ?? ''),
    temperature: readAgentTemperature(metadata.temperature),
    // Kept for compatibility; user-facing execution is routed by the verified account connection.
    provider: isAgentProvider(rawProvider) ? rawProvider : 'pollinations',
  };
}
