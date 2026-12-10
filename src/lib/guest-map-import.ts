import type { SupabaseClient, User } from '@supabase/supabase-js';
import { ghostDeleteMap, ghostGetAllMeta, ghostGetMap } from './ghost-storage';

export const GUEST_MAPS_IMPORTED = 'mindscape:guest-maps-imported';
const INTENT_KEY = 'ms_guest_map_import';
const OAUTH_KEY = 'ms_guest_map_oauth';
const DAY = 24 * 60 * 60 * 1000;

type ImportIntent = {
  ids: string[];
  expires: number;
  email?: string;
  userId?: string;
};

function readIntent(storage: Storage, key: string): ImportIntent | null {
  try {
    const value = JSON.parse(storage.getItem(key) ?? 'null') as ImportIntent | null;
    return value && Array.isArray(value.ids) && value.expires > Date.now() ? value : null;
  } catch {
    return null;
  }
}

function requestImport(email?: string) {
  const ids = ghostGetAllMeta().map(({ id }) => id);
  if (!ids.length) return;
  try {
    const key = email ? INTENT_KEY : OAUTH_KEY;
    const storage = email ? localStorage : sessionStorage;
    const intent: ImportIntent = {
      ids,
      email: email?.trim().toLowerCase(),
      expires: Date.now() + (email ? DAY : 15 * 60 * 1000),
    };
    const raw = JSON.stringify(intent);
    storage.setItem(key, raw);
    return () => {
      try {
        if (storage.getItem(key) === raw) storage.removeItem(key);
      } catch { /* Storage can be blocked. */ }
    };
  } catch {
    // Manual recovery is still available if the browser retained the maps.
  }
}

export function requestGuestMapImport(email: string) {
  if (email.trim()) return requestImport(email);
}

export function requestGoogleGuestMapImport() {
  return requestImport();
}

export function getPendingGuestMapIds(user: Pick<User, 'id' | 'email' | 'app_metadata'>, isGoogleCallback: boolean): string[] {
  try {
    let intent = readIntent(localStorage, INTENT_KEY);
    if (isGoogleCallback && user.app_metadata.provider === 'google') {
      const oauthIntent = readIntent(sessionStorage, OAUTH_KEY);
      if (oauthIntent) {
        intent = { ...oauthIntent, userId: user.id, expires: Date.now() + DAY };
        localStorage.setItem(INTENT_KEY, JSON.stringify(intent));
        sessionStorage.removeItem(OAUTH_KEY);
      }
    }
    if (!intent) return [];
    if (intent.userId ? intent.userId !== user.id : intent.email !== user.email?.toLowerCase()) return [];
    if (!intent.userId) localStorage.setItem(INTENT_KEY, JSON.stringify({ ...intent, userId: user.id }));
    const remaining = new Set(ghostGetAllMeta().map(({ id }) => id));
    const ids = intent.ids.filter(id => remaining.has(id));
    if (!ids.length) localStorage.removeItem(INTENT_KEY);
    return ids;
  } catch {
    return [];
  }
}

async function draftMapId(userId: string, guestId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(['mindscape-guest-map-v1', userId, guestId])));
  const bytes = new Uint8Array(digest, 0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80; // Application-defined UUID v8.
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/** Import only locally present drafts. Never overwrite a previously imported map. */
export async function importGuestMaps(
  supabase: SupabaseClient,
  userId: string,
  ids: string[],
  isCurrent: () => boolean = () => true,
): Promise<{ saved: number; failed: number }> {
  let saved = 0;
  let failed = 0;
  const drafts = ghostGetAllMeta().filter(meta => ids.includes(meta.id));

  for (const meta of drafts) {
    if (!isCurrent()) break;
    try {
      const map = ghostGetMap(meta.id);
      if (!map) continue;
      const id = await draftMapId(userId, meta.id);
      if (!isCurrent()) break;
      const { data, error } = await supabase.from('mindmaps').insert({
        id,
        user_id: userId,
        topic: map.topic || meta.topic || 'Untitled',
        summary: map.summary || null,
        depth: map.depth || 'medium',
        ai_persona: map.aiPersona || 'Teacher',
        mode: map.mode || 'single',
        source_url: map.sourceUrl || null,
        source_file_type: map.sourceFileType || null,
        node_count: map.nodeCount || meta.nodeCount || 0,
        is_public: false,
        is_sub_map: false,
        parent_map_id: null,
        thumbnail_url: map.thumbnailUrl || null,
        thumbnail_prompt: map.thumbnailPrompt || '',
        pinned_messages: map.pinnedMessages || [],
        search_sources: map.searchSources || null,
        search_timestamp: map.searchTimestamp || null,
        content: {
          subTopics: map.mode !== 'compare' ? map.subTopics || [] : [],
          compareData: map.compareData || null,
          nodes: 'nodes' in map ? map.nodes || [] : [],
          edges: 'edges' in map ? map.edges || [] : [],
          explanations: map.explanations || {},
          shortTitle: map.shortTitle || null,
          nestedExpansions: map.nestedExpansions || [],
        },
      }).select('id,user_id').single();

      let confirmed = !error && data?.id === id && data?.user_id === userId;
      if (error?.code === '23505' && isCurrent()) {
        const existing = await supabase.from('mindmaps').select('id,user_id').eq('id', id).eq('user_id', userId).maybeSingle();
        confirmed = !existing.error && existing.data?.id === id && existing.data?.user_id === userId;
      }
      if (!isCurrent()) break;
      if (confirmed) {
        ghostDeleteMap(meta.id);
        saved++;
      } else {
        failed++;
      }
    } catch {
      failed++;
    }
  }

  return { saved, failed };
}
