import { getSupabaseAdmin } from '@/lib/supabase-server';
import type { AgentInput, AgentRecord, ModelType } from '@/types/agents';

function mapAgentRow(row: Record<string, unknown>): AgentRecord {
  const joinedModel = row.app_models as Record<string, unknown> | null | undefined;
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    icon: row.icon ? String(row.icon) : '',
    description: row.description ? String(row.description) : '',
    systemPrompt: String(row.system_prompt ?? ''),
    modelId: row.model_id ? String(row.model_id) : null,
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
    category: String(row.category ?? 'general'),
    isActive: row.is_active !== false,
    metadata: (row.metadata as Record<string, unknown>) || {},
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

  if (options?.category) {
    query = query.eq('category', options.category);
  }
  if (options?.activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to list agents: ${error.message}`);
  }
  return Array.isArray(data) ? data.map((row) => mapAgentRow(row as Record<string, unknown>)) : [];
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
  const payload = {
    name: input.name.trim(),
    icon: (input.icon ?? '').trim(),
    description: (input.description ?? '').trim(),
    system_prompt: input.systemPrompt ?? '',
    model_id: input.modelId || null,
    category: (input.category ?? 'general').trim() || 'general',
    is_active: input.isActive ?? true,
    metadata: input.metadata ?? {},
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

  if (input.name !== undefined) updates.name = input.name.trim();
  if (input.icon !== undefined) updates.icon = input.icon.trim();
  if (input.description !== undefined) updates.description = input.description.trim();
  if (input.systemPrompt !== undefined) updates.system_prompt = input.systemPrompt;
  if (input.modelId !== undefined) updates.model_id = input.modelId || null;
  if (input.category !== undefined) updates.category = input.category.trim() || 'general';
  if (input.isActive !== undefined) updates.is_active = input.isActive;
  if (input.metadata !== undefined) updates.metadata = input.metadata;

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
