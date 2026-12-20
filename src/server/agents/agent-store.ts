import { getSupabaseAdmin } from '@/lib/supabase-server';
import { AGENT_AUTO_CATEGORIES, AGENT_PROVIDERS, readAgentCategories, readAgentTemperature, type AgentInput, type AgentProvider, type AgentRecord, type AutoAgentCategory, type ModelType } from '@/types/agents';

function mapAgentRow(row: Record<string, unknown>): AgentRecord {
  const joinedModel = row.app_models as Record<string, unknown> | null | undefined;
  const metadata = (row.metadata as Record<string, unknown>) || {};
  const rawProvider = row.provider ?? metadata.provider;
  const category = String(row.category ?? 'general');
  const categories = readAgentCategories(category, metadata.categories);
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    icon: row.icon ? String(row.icon) : '',
    description: row.description ? String(row.description) : '',
    systemPrompt: String(row.system_prompt ?? ''),
    temperature: readAgentTemperature(metadata.temperature),
    modelId: row.model_id ? String(row.model_id) : null,
    provider: AGENT_PROVIDERS.includes(rawProvider as AgentProvider) ? rawProvider as AgentProvider : null,
    model: joinedModel
      ? {
          id: String(joinedModel.id),
          name: String(joinedModel.name ?? ''),
          model: String(joinedModel.model ?? ''),
          provider: String(joinedModel.provider ?? 'openai-compatible'),
          type: (joinedModel.type as ModelType) || 'text',
          isActive: joinedModel.is_active !== false,
        }
      : null,
    category,
    categories: categories.length ? categories : undefined,
    isActive: row.is_active !== false,
    metadata,
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

export async function listAgents(options?: {
  category?: string;
  activeOnly?: boolean;
}): Promise<AgentRecord[]> {
  const supabase = getSupabaseAdmin();
  let query = supabase
    .from('app_agents' as never)
    .select('*, app_models(id, name, model, provider, type, is_active)')
    .order('created_at', { ascending: false });

  if (options?.category && !AGENT_AUTO_CATEGORIES.includes(options.category as AutoAgentCategory)) {
    query = query.eq('category', options.category);
  }
  if (options?.activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to list agents: ${error.message}`);
  }
  const agents = Array.isArray(data) ? data.map((row) => mapAgentRow(row as Record<string, unknown>)) : [];
  if (options?.category && AGENT_AUTO_CATEGORIES.includes(options.category as AutoAgentCategory)) {
    const target = options.category as AutoAgentCategory;
    return agents.filter(agent => agent.category === target || agent.categories?.includes(target));
  }
  return agents;
}

export async function getAgentById(id: string): Promise<AgentRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('app_agents' as never)
    .select('*, app_models(id, name, model, provider, type, is_active)')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch agent: ${error.message}`);
  }
  return data ? mapAgentRow(data as Record<string, unknown>) : null;
}

export async function createAgent(input: AgentInput): Promise<AgentRecord> {
  const supabase = getSupabaseAdmin();
  const normalizedCategories = input.categories?.length
    ? [...new Set(input.categories)]
    : readAgentCategories(input.category ?? 'chat');
  const category = (normalizedCategories[0] ?? input.category ?? 'chat').trim() || 'chat';
  const metadata: Record<string, unknown> = { ...(input.metadata ?? {}) };
  if (normalizedCategories.length) {
    metadata.categories = normalizedCategories;
  }
  if (input.provider !== undefined) {
    metadata.provider = input.provider;
  }
  if (input.temperature != null) metadata.temperature = input.temperature;
  const payload = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    icon: (input.icon ?? '').trim(),
    description: (input.description ?? '').trim(),
    system_prompt: input.systemPrompt ?? '',
    model_id: null,
    category,
    is_active: input.isActive ?? false,
    metadata,
  };

  const { data, error } = await supabase
    .from('app_agents' as never)
    .insert(payload as never)
    .select('*, app_models(id, name, model, provider, type, is_active)')
    .single();

  if (error || !data) {
    throw new Error(`Failed to create agent: ${error?.message ?? 'Unknown error'}`);
  }
  return mapAgentRow(data as Record<string, unknown>);
}

export async function updateAgent(id: string, input: Partial<AgentInput>): Promise<AgentRecord> {
  const supabase = getSupabaseAdmin();
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  const normalizedCategories = input.categories?.length
    ? [...new Set(input.categories)]
    : input.category !== undefined
      ? readAgentCategories(input.category)
      : undefined;

  if (input.name !== undefined) updates.name = input.name.trim();
  if (input.icon !== undefined) updates.icon = input.icon.trim();
  if (input.description !== undefined) updates.description = input.description.trim();
  if (input.systemPrompt !== undefined) updates.system_prompt = input.systemPrompt;
  if (normalizedCategories?.length) {
    updates.category = normalizedCategories[0];
  } else if (input.category !== undefined) {
    updates.category = input.category;
  }
  if (input.isActive !== undefined) updates.is_active = input.isActive;
  if (
    input.metadata !== undefined ||
    input.provider !== undefined ||
    input.temperature !== undefined ||
    normalizedCategories !== undefined
  ) {
    const existing = input.metadata !== undefined ? input.metadata : (await getAgentById(id))?.metadata ?? {};
    const nextMetadata: Record<string, unknown> = { ...existing };
    if (normalizedCategories?.length) {
      nextMetadata.categories = normalizedCategories;
    }
    if (input.provider !== undefined) {
      nextMetadata.provider = input.provider;
    }
    if (input.temperature === null) delete nextMetadata.temperature;
    else if (input.temperature !== undefined) nextMetadata.temperature = input.temperature;
    updates.metadata = nextMetadata;
  }

  const { data, error } = await supabase
    .from('app_agents' as never)
    .update(updates as never)
    .eq('id', id)
    .select('*, app_models(id, name, model, provider, type, is_active)')
    .single();

  if (error || !data) {
    throw new Error(`Failed to update agent: ${error?.message ?? 'Unknown error'}`);
  }
  return mapAgentRow(data as Record<string, unknown>);
}

export async function deleteAgent(id: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from('app_agents' as never)
    .delete()
    .eq('id', id);

  if (error) {
    throw new Error(`Failed to delete agent: ${error.message}`);
  }
}
