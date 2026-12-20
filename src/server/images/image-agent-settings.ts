import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  DEFAULT_IMAGE_AGENT_CONFIG,
  IMAGE_AGENT_ID,
  sanitizeImageAgentConfig,
  type ImageAgentConfig,
} from '@/lib/image-agent-config';
import { getAgentCatalog } from '@/server/agents/agent-workspace-store';

type AppAgentRow = {
  id?: string;
  status?: string;
  published_config?: Record<string, unknown> | null;
  routing?: { destinations?: string[]; isDefault?: boolean };
};

export async function getImageAgentConfig(destination?: string): Promise<{
  config: ImageAgentConfig;
  persisted: boolean;
}> {
  try {
    const supabase = getSupabaseAdmin();
    // Prefer published config from the unified app_agents lifecycle table so drafts never affect live users.
    const [{ data: appAgents, error: appAgentErr }, { catalog }] = await Promise.all([
      supabase
        .from('app_agents' as never)
        .select('id, status, published_config, routing')
        .eq('capability', 'image_studio'),
      getAgentCatalog(),
    ]);

    if (!appAgentErr && Array.isArray(appAgents) && appAgents.length > 0) {
      const rows = appAgents as AppAgentRow[];
      const liveRows = rows.filter((row) => row.status === 'live');
      const chosen =
        (destination ? liveRows.find((row) => row.routing?.destinations?.includes(destination)) : undefined) ||
        liveRows.find((row) => row.routing?.isDefault === true) ||
        liveRows.find((row) => row.id === IMAGE_AGENT_ID) ||
        rows.find((row) => row.id === IMAGE_AGENT_ID);

      if (chosen) {
        const published = chosen.published_config || {};
        const destinations = chosen.routing?.destinations || [];
        return {
          config: sanitizeImageAgentConfig({
            ...published,
            enabled: chosen.status === 'live',
            enableThumbnailTarget: destinations.includes('library-map-thumbnail'),
            enableNodeTarget: destinations.includes('canvas-node-image'),
            styles: catalog.styles,
            ...catalog.presets,
          }),
          persisted: true,
        };
      }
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
