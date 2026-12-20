import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  DEFAULT_IMAGE_AGENT_CONFIG,
  IMAGE_AGENT_ID,
  sanitizeImageAgentConfig,
  type ImageAgentConfig,
} from '@/lib/image-agent-config';
import { getAgentCatalog } from '@/server/agents/agent-workspace-store';

export async function getImageAgentConfig(_destination?: string): Promise<{
  config: ImageAgentConfig;
  persisted: boolean;
}> {
  try {
    const supabase = getSupabaseAdmin();
    const [{ data, error }, { catalog }] = await Promise.all([
      supabase
        .from('builtin_agent_settings' as never)
        .select('config')
        .eq('agent_id', IMAGE_AGENT_ID)
        .maybeSingle(),
      getAgentCatalog(),
    ]);

    if (error) {
      return { config: { ...DEFAULT_IMAGE_AGENT_CONFIG }, persisted: false };
    }

    const row = data as { config?: Record<string, unknown> } | null;
    if (row?.config) {
      return {
        config: sanitizeImageAgentConfig({
          ...row.config,
          styles: catalog.styles,
          ...catalog.presets,
        }),
        persisted: true,
      };
    }

    return {
      config: sanitizeImageAgentConfig({
        ...DEFAULT_IMAGE_AGENT_CONFIG,
        styles: catalog.styles,
        ...catalog.presets,
      }),
      persisted: true,
    };
  } catch {
    return { config: { ...DEFAULT_IMAGE_AGENT_CONFIG }, persisted: false };
  }
}
