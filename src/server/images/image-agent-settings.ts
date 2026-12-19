import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  DEFAULT_IMAGE_AGENT_CONFIG,
  IMAGE_AGENT_ID,
  sanitizeImageAgentConfig,
  type ImageAgentConfig,
} from '@/lib/image-agent-config';
import { getAgentCatalog } from '@/server/agents/agent-workspace-store';

export async function getImageAgentConfig(): Promise<{
  config: ImageAgentConfig;
  persisted: boolean;
}> {
  try {
    const supabase = getSupabaseAdmin();
    // Prefer published config from the unified app_agents lifecycle table so drafts never affect live users.
    const [{ data: appAgent, error: appAgentErr }, { catalog }] = await Promise.all([
      supabase
        .from('app_agents' as never)
        .select('status, published_config, routing')
        .eq('id', IMAGE_AGENT_ID)
        .maybeSingle(),
      getAgentCatalog(),
    ]);

    if (!appAgentErr && appAgent) {
      const row = appAgent as {
        status?: string;
        published_config?: Record<string, unknown> | null;
        routing?: { destinations?: string[] };
      };
      const published = row.published_config || {};
      const destinations = row.routing?.destinations || [];
      return {
        config: sanitizeImageAgentConfig({
          ...published,
          enabled: row.status === 'live',
          enableThumbnailTarget: destinations.includes('library-map-thumbnail'),
          enableNodeTarget: destinations.includes('canvas-node-image'),
          styles: catalog.styles,
          ...catalog.presets,
        }),
        persisted: true,
      };
    }

    const { data, error } = await supabase
      .from('builtin_agent_settings' as never)
      .select('config')
      .eq('agent_id', IMAGE_AGENT_ID)
      .maybeSingle();

    if (error) {
      return { config: { ...DEFAULT_IMAGE_AGENT_CONFIG }, persisted: false };
    }
    const row = data as { config?: unknown } | null;
    if (!row?.config) {
      return { config: { ...DEFAULT_IMAGE_AGENT_CONFIG }, persisted: true };
    }
    return { config: sanitizeImageAgentConfig(row.config), persisted: true };
  } catch {
    return { config: { ...DEFAULT_IMAGE_AGENT_CONFIG }, persisted: false };
  }
}

export async function saveImageAgentConfig(
  nextConfig: unknown,
  updatedBy?: string | null
): Promise<{ config: ImageAgentConfig; persisted: boolean; error?: string }> {
  const sanitized = sanitizeImageAgentConfig(nextConfig);
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('builtin_agent_settings' as never)
      .upsert(
        {
          agent_id: IMAGE_AGENT_ID,
          config: sanitized,
          updated_by: updatedBy || null,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: 'agent_id' }
      );

    if (error) {
      return {
        config: sanitized,
        persisted: false,
        error: 'Database settings table is not available yet. Run pending Supabase migrations to persist changes.',
      };
    }
    return { config: sanitized, persisted: true };
  } catch {
    return {
      config: sanitized,
      persisted: false,
      error: 'Could not reach database to save settings.',
    };
  }
}
