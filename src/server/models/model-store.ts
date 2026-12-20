import { getSupabaseAdmin } from '@/lib/supabase-server';
import type { ModelInput, ModelRecord, ModelType } from '@/types/agents';

export function maskApiKey(rawKey: string | null | undefined): string {
  const key = (rawKey ?? '').trim();
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

function mapModelRow(row: Record<string, unknown>): ModelRecord {
  const rawKey = typeof row.api_key === 'string' ? row.api_key : '';
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    model: String(row.model ?? ''),
    icon: row.icon ? String(row.icon) : '',
    description: row.description ? String(row.description) : '',
    url: String(row.url ?? ''),
    apiKeyMasked: maskApiKey(rawKey),
    hasApiKey: rawKey.trim().length > 0,
    provider: String(row.provider ?? 'openai-compatible'),
    type: (row.type as ModelType) || 'text',
    isActive: row.is_active !== false,
    metadata: (row.metadata as Record<string, unknown>) || {},
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

export async function listModels(options?: { activeOnly?: boolean; type?: ModelType }): Promise<ModelRecord[]> {
  const supabase = getSupabaseAdmin();
  let query = supabase
    .from('app_models' as never)
    .select('*')
    .order('created_at', { ascending: false });

  if (options?.activeOnly) {
    query = query.eq('is_active', true);
  }
  if (options?.type) {
    query = query.eq('type', options.type);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to list models: ${error.message}`);
  }
  return Array.isArray(data) ? data.map((row) => mapModelRow(row as Record<string, unknown>)) : [];
}

export async function getModelById(id: string): Promise<ModelRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('app_models' as never)
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch model: ${error.message}`);
  }
  return data ? mapModelRow(data as Record<string, unknown>) : null;
}

export async function createModel(input: ModelInput): Promise<ModelRecord> {
  const supabase = getSupabaseAdmin();
  const payload = {
    name: input.name.trim(),
    model: input.model.trim(),
    icon: (input.icon ?? '').trim(),
    description: (input.description ?? '').trim(),
    url: (input.url ?? '').trim(),
    api_key: (input.apiKey ?? '').trim(),
    provider: (input.provider ?? 'openai-compatible').trim(),
    type: input.type ?? 'text',
    is_active: input.isActive ?? true,
    metadata: input.metadata ?? {},
  };

  const { data, error } = await supabase
    .from('app_models' as never)
    .insert(payload as never)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to create model: ${error?.message ?? 'Unknown error'}`);
  }
  return mapModelRow(data as Record<string, unknown>);
}

export async function updateModel(id: string, input: Partial<ModelInput>): Promise<ModelRecord> {
  const supabase = getSupabaseAdmin();
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (input.name !== undefined) updates.name = input.name.trim();
  if (input.model !== undefined) updates.model = input.model.trim();
  if (input.icon !== undefined) updates.icon = input.icon.trim();
  if (input.description !== undefined) updates.description = input.description.trim();
  if (input.url !== undefined) updates.url = input.url.trim();
  if (input.provider !== undefined) updates.provider = input.provider.trim();
  if (input.type !== undefined) updates.type = input.type;
  if (input.isActive !== undefined) updates.is_active = input.isActive;
  if (input.metadata !== undefined) updates.metadata = input.metadata;

  // Only overwrite api_key if a non-masked value is explicitly provided
  if (input.apiKey !== undefined && !input.apiKey.includes('••••')) {
    updates.api_key = input.apiKey.trim();
  }

  const { data, error } = await supabase
    .from('app_models' as never)
    .update(updates as never)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to update model: ${error?.message ?? 'Unknown error'}`);
  }
  return mapModelRow(data as Record<string, unknown>);
}

export async function deleteModel(id: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from('app_models' as never)
    .delete()
    .eq('id', id);

  if (error) {
    throw new Error(`Failed to delete model: ${error.message}`);
  }
}
