import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import {
  DEFAULT_AGENT_CATALOG,
  type AgentCapability,
  type AgentCatalog,
  type CatalogModelOption,
} from '@/lib/agent-workspace';
import { sanitizeImageAgentConfig } from '@/lib/image-agent-config';
import {
  getAgentCatalog,
  getConnectedProviders,
  saveAgentCatalog,
} from '@/server/agents/agent-workspace-store';

export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'no-store' };
const VALID_PROVIDERS = new Set<CatalogModelOption['provider']>([
  'cloudflare-workers-ai',
]);
const VALID_CAPABILITIES = new Set<AgentCapability>(['image_studio']);

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  const { catalog, persisted } = await getAgentCatalog();
  return NextResponse.json(
    { catalog, persisted, connectedProviders: getConnectedProviders() },
    { headers: NO_STORE }
  );
}

export async function PUT(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  let body: Partial<AgentCatalog>;
  try {
    body = (await req.json()) as Partial<AgentCatalog>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: NO_STORE });
  }

  const connected = getConnectedProviders();
  const sanitizedPresets = sanitizeImageAgentConfig({
    styles: body.styles,
    ...(body.presets || {}),
  });

  const rawModels = Array.isArray(body.models) ? body.models : DEFAULT_AGENT_CATALOG.models;
  const models: CatalogModelOption[] = [];
  const seenModel = new Set<string>();
  for (const item of rawModels) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 120) : '';
    const label = typeof item.label === 'string' ? item.label.trim().slice(0, 80) : '';
    const provider = item.provider;
    const capability = item.capability;
    if (!id || !label || !VALID_PROVIDERS.has(provider) || !VALID_CAPABILITIES.has(capability)) continue;
    // Free-only & compatible provider guard:
    if (capability !== 'image_studio' || provider !== 'cloudflare-workers-ai') continue;
    const isConnected = connected.cloudflare;
    // Allow built-in defaults even if an env key is absent locally, but block adding brand-new models for disconnected providers.
    const isBuiltinModel = DEFAULT_AGENT_CATALOG.models.some(
      m => m.id === id && m.provider === provider && m.capability === capability
    );
    if (!isConnected && !isBuiltinModel) {
      return NextResponse.json(
        { error: `Provider "${provider}" is not connected in server environment.` },
        { status: 400, headers: NO_STORE }
      );
    }
    const key = `${capability}:${provider}:${id}`;
    if (seenModel.has(key)) continue;
    seenModel.add(key);
    models.push({ id, label, provider, capability, freeOnly: true });
  }

  const nextCatalog: AgentCatalog = {
    styles: sanitizedPresets.styles,
    models: models.length > 0 ? models : DEFAULT_AGENT_CATALOG.models,
    presets: {
      quickChips: sanitizedPresets.quickChips,
      moods: sanitizedPresets.moods,
      lighting: sanitizedPresets.lighting,
      compositions: sanitizedPresets.compositions,
      colorPalettes: sanitizedPresets.colorPalettes,
      aspectRatios: sanitizedPresets.aspectRatios,
    },
  };

  const saved = await saveAgentCatalog(nextCatalog, auth.uid);
  if (!saved.persisted) {
    return NextResponse.json(
      { error: saved.error || 'Could not save catalog.' },
      { status: 503, headers: NO_STORE }
    );
  }

  return NextResponse.json({ catalog: saved.catalog, persisted: true }, { headers: NO_STORE });
}
