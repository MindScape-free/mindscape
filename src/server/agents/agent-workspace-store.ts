import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  DEFAULT_AGENT_CATALOG,
  DEFAULT_BUILTIN_AGENTS,
  defaultConfigForCapability,
  type AgentCapability,
  type AgentCatalog,
  type AgentRoutingConfig,
  type AgentTestSummary,
  type AnyAgentConfig,
  type AppAgentHistoryEntry,
  type AppAgentRecord,
  type CatalogModelOption,
} from '@/lib/agent-workspace';
import { getImageRendererConfig } from '@/server/images/cloudflare-image';

export function getConnectedProviders(): {
  cloudflare: boolean;
  pollinations: boolean;
  openrouter: boolean;
} {
  return {
    cloudflare: getImageRendererConfig() !== null,
    pollinations: Boolean(process.env.POLLINATIONS_API_KEY?.trim()),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
  };
}

function mapAgentRow(row: Record<string, unknown>): AppAgentRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    capability: row.capability as AgentCapability,
    status: (row.status as AppAgentRecord['status']) || 'draft',
    isBuiltin: Boolean(row.is_builtin),
    draftConfig: (row.draft_config as AnyAgentConfig) || defaultConfigForCapability(row.capability as AgentCapability),
    draftRevision: Number(row.draft_revision || 1),
    lastTestedRevision: row.last_tested_revision != null ? Number(row.last_tested_revision) : null,
    lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : null,
    lastTestSummary: (row.last_test_summary as AgentTestSummary | null) ?? null,
    publishedConfig: (row.published_config as AnyAgentConfig | null) ?? null,
    publishedRevision: row.published_revision != null ? Number(row.published_revision) : null,
    publishedBy: row.published_by ? String(row.published_by) : null,
    publishedAt: row.published_at ? String(row.published_at) : null,
    routing: (row.routing as AgentRoutingConfig) || { destinations: [], access: 'authenticated', isDefault: false },
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

function mapHistoryRow(row: Record<string, unknown>): AppAgentHistoryEntry {
  return {
    id: String(row.id),
    agentId: String(row.agent_id),
    revision: Number(row.revision || 1),
    action: row.action as AppAgentHistoryEntry['action'],
    config: (row.config as AnyAgentConfig) || ({} as AnyAgentConfig),
    routing: (row.routing as AgentRoutingConfig) || { destinations: [], access: 'authenticated', isDefault: false },
    actor: row.actor ? String(row.actor) : null,
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
  };
}

export async function listAppAgents(): Promise<{ agents: AppAgentRecord[]; persisted: boolean }> {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_agents' as never)
      .select('*')
      .eq('capability', 'image_studio')
      .order('is_builtin', { ascending: false })
      .order('created_at', { ascending: true });

    if (error) {
      return { agents: DEFAULT_BUILTIN_AGENTS, persisted: false };
    }
    if (!Array.isArray(data) || data.length === 0) {
      // Auto-seed built-in agents on first access if table exists and is empty
      const seedRows = DEFAULT_BUILTIN_AGENTS.map(a => ({
        id: a.id,
        name: a.name,
        capability: a.capability,
        status: a.status,
        is_builtin: true,
        draft_config: a.draftConfig,
        draft_revision: a.draftRevision,
        last_tested_revision: a.lastTestedRevision,
        published_config: a.publishedConfig,
        published_revision: a.publishedRevision,
        routing: a.routing,
      }));
      await supabase.from('app_agents' as never).upsert(seedRows as never, { onConflict: 'id' });
      return { agents: DEFAULT_BUILTIN_AGENTS, persisted: true };
    }
    return { agents: data.map(row => mapAgentRow(row as Record<string, unknown>)), persisted: true };
  } catch {
    return { agents: DEFAULT_BUILTIN_AGENTS, persisted: false };
  }
}

export async function getAppAgentById(
  id: string
): Promise<{ agent: AppAgentRecord | null; history: AppAgentHistoryEntry[]; persisted: boolean }> {
  try {
    const supabase = getSupabaseAdmin();
    const [{ data: agentRow, error: agentErr }, { data: historyRows }] = await Promise.all([
      supabase.from('app_agents' as never).select('*').eq('id', id).maybeSingle(),
      supabase
        .from('app_agent_history' as never)
        .select('*')
        .eq('agent_id', id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    if (agentErr) {
      const fallback = DEFAULT_BUILTIN_AGENTS.find(a => a.id === id) || null;
      return { agent: fallback, history: [], persisted: false };
    }
    if (!agentRow) return { agent: null, history: [], persisted: true };
    return {
      agent: mapAgentRow(agentRow as Record<string, unknown>),
      history: Array.isArray(historyRows) ? historyRows.map(r => mapHistoryRow(r as Record<string, unknown>)) : [],
      persisted: true,
    };
  } catch {
    const fallback = DEFAULT_BUILTIN_AGENTS.find(a => a.id === id) || null;
    return { agent: fallback, history: [], persisted: false };
  }
}

export async function getAgentCatalog(): Promise<{ catalog: AgentCatalog; persisted: boolean }> {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_agent_catalog' as never)
      .select('styles, models, presets')
      .eq('id', 'default')
      .maybeSingle();

    if (error || !data) {
      return { catalog: DEFAULT_AGENT_CATALOG, persisted: false };
    }
    const row = data as { styles?: unknown; models?: unknown; presets?: unknown };
    return {
      catalog: {
        styles: Array.isArray(row.styles) && row.styles.length > 0
          ? (row.styles as AgentCatalog['styles'])
          : DEFAULT_AGENT_CATALOG.styles,
        models: Array.isArray(row.models) && row.models.length > 0
          ? (row.models as CatalogModelOption[]).filter(m => m.capability === 'image_studio')
          : DEFAULT_AGENT_CATALOG.models,
        presets: row.presets && typeof row.presets === 'object' && Object.keys(row.presets as object).length > 0
          ? { ...DEFAULT_AGENT_CATALOG.presets, ...(row.presets as Partial<AgentCatalog['presets']>) }
          : DEFAULT_AGENT_CATALOG.presets,
      },
      persisted: true,
    };
  } catch {
    return { catalog: DEFAULT_AGENT_CATALOG, persisted: false };
  }
}

export async function saveAgentCatalog(
  next: AgentCatalog,
  actorId?: string | null
): Promise<{ catalog: AgentCatalog; persisted: boolean; error?: string }> {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('app_agent_catalog' as never)
      .upsert(
        {
          id: 'default',
          styles: next.styles,
          models: next.models,
          presets: next.presets,
          updated_by: actorId || null,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: 'id' }
      );
    if (error) {
      return {
        catalog: next,
        persisted: false,
        error: 'Catalog table is unavailable until migrations are applied.',
      };
    }
    return { catalog: next, persisted: true };
  } catch {
    return { catalog: next, persisted: false, error: 'Database unavailable.' };
  }
}
