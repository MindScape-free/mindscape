import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { createClient as createBrowserClient } from './client';
import { getEnv } from './env';

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (clientInstance) return clientInstance;
  clientInstance = createBrowserClient();
  return clientInstance;
}

export function getSupabaseClientWithOptions(options?: { persistSession?: boolean }) {
  if (!options) {
    if (clientInstance) return clientInstance;
    clientInstance = createBrowserClient();
    return clientInstance;
  }
  const { supabaseUrl, supabaseAnonKey } = getEnv();
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: options.persistSession ?? true,
      autoRefreshToken: true,
    }
  });
}



// Admin access removed from here - use @/lib/supabase-server instead

// ── User Settings ──────────────────────────────────────────────────────────

export interface UserImageSettings {
  pollinationsApiKey?: string;
  openrouterApiKey?: string;
  nvidiaApiKey?: string;
  freellmapiApiKey?: string;
  freellmapiBaseUrl?: string;
  preferredModel?: string;
  imageModel?: string;
  textModel?: string;
  apiKeyCreatedAt?: number;
  apiKeyLastUsed?: number;
}

export async function getUserImageSettings(supabase: SupabaseClient, userId: string): Promise<UserImageSettings | null> {
  const { data, error } = await supabase
    .from('user_settings')
    .select('pollinations_api_key, openrouter_api_key, nvidia_api_key, freellmapi_api_key, freellmapi_base_url, image_model, text_model, api_key_created_at, api_key_last_used')
    .eq('user_id', userId)
    .single();

  if (error) {
    // Graceful fallback if freellmapi columns haven't been migrated yet
    if (error.message?.includes('freellmapi_')) {
      const fallback = await supabase
        .from('user_settings')
        .select('pollinations_api_key, openrouter_api_key, nvidia_api_key, image_model, text_model, api_key_created_at, api_key_last_used')
        .eq('user_id', userId)
        .single();
      if (fallback.error || !fallback.data) return null;
      return {
        pollinationsApiKey: fallback.data.pollinations_api_key,
        openrouterApiKey: fallback.data.openrouter_api_key,
        nvidiaApiKey: fallback.data.nvidia_api_key,
        imageModel: fallback.data.image_model,
        textModel: fallback.data.text_model,
        apiKeyCreatedAt: fallback.data.api_key_created_at,
        apiKeyLastUsed: fallback.data.api_key_last_used,
      };
    }
    return null;
  }

  if (!data) return null;
  return {
    pollinationsApiKey: data.pollinations_api_key,
    openrouterApiKey: data.openrouter_api_key,
    nvidiaApiKey: data.nvidia_api_key,
    freellmapiApiKey: data.freellmapi_api_key,
    freellmapiBaseUrl: data.freellmapi_base_url,
    imageModel: data.image_model,
    textModel: data.text_model,
    apiKeyCreatedAt: data.api_key_created_at,
    apiKeyLastUsed: data.api_key_last_used,
  };
}

export async function saveUserApiKey(
  supabase: SupabaseClient,
  userId: string,
  apiKey: string,
  imageModel?: string,
  textModel?: string
): Promise<void> {
  await supabase.from('user_settings').upsert({
    user_id: userId,
    pollinations_api_key: apiKey,
    image_model: imageModel || 'flux',
    text_model: textModel || 'openai',
    api_key_created_at: Date.now(),
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });
}

export async function deleteUserApiKey(supabase: SupabaseClient, userId: string): Promise<void> {
  await supabase.from('user_settings').update({
    pollinations_api_key: null,
    api_key_last_used: null,
  }).eq('user_id', userId);
}

export async function saveUserOpenRouterKey(
  supabase: SupabaseClient,
  userId: string,
  apiKey: string
): Promise<void> {
  await supabase.from('user_settings').upsert({
    user_id: userId,
    openrouter_api_key: apiKey,
    api_key_created_at: Date.now(),
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });
}

export async function deleteUserOpenRouterKey(supabase: SupabaseClient, userId: string): Promise<void> {
  await supabase.from('user_settings').update({
    openrouter_api_key: null,
  }).eq('user_id', userId);
}

export async function saveUserNvidiaKey(
  supabase: SupabaseClient,
  userId: string,
  apiKey: string
): Promise<void> {
  await supabase.from('user_settings').upsert({
    user_id: userId,
    nvidia_api_key: apiKey,
    api_key_created_at: Date.now(),
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });
}

export async function deleteUserNvidiaKey(supabase: SupabaseClient, userId: string): Promise<void> {
  await supabase.from('user_settings').update({
    nvidia_api_key: null,
  }).eq('user_id', userId);
}

export async function saveUserFreeLlmApiConfig(
  supabase: SupabaseClient,
  userId: string,
  apiKey: string,
  baseUrl?: string
): Promise<void> {
  const { error } = await supabase.from('user_settings').upsert({
    user_id: userId,
    freellmapi_api_key: apiKey,
    freellmapi_base_url: baseUrl || 'http://127.0.0.1:31415/v1',
    api_key_created_at: Date.now(),
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });

  // Ignore missing-column error when migration hasn't been pushed yet (client still persists to localStorage)
  if (error && !error.message?.includes('freellmapi_')) {
    throw error;
  }
}

export async function deleteUserFreeLlmApiConfig(supabase: SupabaseClient, userId: string): Promise<void> {
  const { error } = await supabase.from('user_settings').update({
    freellmapi_api_key: null,
    freellmapi_base_url: null,
  }).eq('user_id', userId);

  if (error && !error.message?.includes('freellmapi_')) {
    throw error;
  }
}

export async function saveUserProvider(
  supabase: SupabaseClient,
  userId: string,
  provider: string
): Promise<void> {
  await supabase.from('user_settings').upsert({
    user_id: userId,
    provider: provider,
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });
}

// ── User Profile ───────────────────────────────────────────────────────────

export async function getUserProfile(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from('users').select('*').eq('id', userId).single();
  return data;
}

export async function upsertUserProfile(supabase: SupabaseClient, userId: string, profile: Record<string, any>) {
  await supabase.from('users').upsert({ id: userId, ...profile }, { onConflict: 'id' });
}

export async function updateUserField(supabase: SupabaseClient, userId: string, updates: Record<string, any>) {
  await supabase.from('users').update(updates).eq('id', userId);
}

// ── Mind Maps ──────────────────────────────────────────────────────────────

export async function saveMindMap(supabase: SupabaseClient, userId: string, mapId: string | null, metadata: any, content: any) {
  if (mapId) {
    const { error } = await supabase.from('mindmaps').update({ ...metadata, content, updated_at: new Date().toISOString() }).eq('id', mapId).eq('user_id', userId);
    if (error) throw error;
    return mapId;
  }
  const { data, error } = await supabase.from('mindmaps').insert({
    user_id: userId,
    ...metadata,
    content,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).select('id').single();
  if (error) throw error;
  return data.id as string;
}

export async function getMindMap(supabase: SupabaseClient, userId: string, mapId: string) {
  const { data } = await supabase.from('mindmaps').select('*').eq('id', mapId).eq('user_id', userId).single();
  return data;
}

export async function updateMindMapField(supabase: SupabaseClient, mapId: string, updates: Record<string, any>, userId?: string) {
  let query = supabase.from('mindmaps').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', mapId);
  if (userId) query = query.eq('user_id', userId);
  const { error } = await query;
  if (error) throw error;
}

export async function getUserMindMaps(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from('mindmaps').select('*').eq('user_id', userId).order('created_at', { ascending: false });
  return data || [];
}

// ── Map Sources (Phase 2: Source Separation) ───────────────────────────────

export interface MapSourceData {
  id?: string;
  userId: string;
  mapId: string;
  sourceType: string;
  sourceTitle?: string | null;
  sourceUrl?: string | null;
  rawContent: string;
  metadata?: Record<string, any>;
  createdAt?: string;
}

export async function saveMapSource(
  supabase: SupabaseClient,
  source: MapSourceData
): Promise<string> {
  const { data, error } = await supabase
    .from('map_sources')
    .insert({
      user_id: source.userId,
      map_id: source.mapId,
      source_type: source.sourceType,
      source_title: source.sourceTitle || null,
      source_url: source.sourceUrl || null,
      raw_content: source.rawContent,
      metadata: source.metadata || {},
    })
    .select('id')
    .single();

  if (error) throw error;
  return data.id as string;
}

export async function getMapSources(
  supabase: SupabaseClient,
  userId: string,
  mapId: string
) {
  const { data, error } = await supabase
    .from('map_sources')
    .select('*')
    .eq('map_id', mapId)
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching map sources:', error);
    return [];
  }
  return data || [];
}

export async function deleteMapSourcesForMap(
  supabase: SupabaseClient,
  userId: string,
  mapId: string
) {
  const { error } = await supabase
    .from('map_sources')
    .delete()
    .eq('map_id', mapId)
    .eq('user_id', userId);

  if (error) throw error;
}

// ── Chat Sessions ──────────────────────────────────────────────────────────

export async function saveChatSession(supabase: SupabaseClient, userId: string, session: any) {
  await supabase.from('chat_sessions').upsert({
    id: session.id,
    user_id: userId,
    map_id: session.mapId,
    map_title: session.mapTitle,
    title: session.title,
    messages: session.messages,
    weak_tags: session.weakTags,
    quiz_history: session.quizHistory,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'id' });
}

export async function getChatSessions(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from('chat_sessions').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
  return data || [];
}

export async function deleteChatSession(supabase: SupabaseClient, userId: string, sessionId: string) {
  await supabase.from('chat_sessions').delete().eq('id', sessionId).eq('user_id', userId);
}

// ── Public Maps ────────────────────────────────────────────────────────────

export async function publishMap(supabase: SupabaseClient, mapId: string, publicData: any) {
  const now = new Date().toISOString();
  const rawContent =
    publicData?.content && typeof publicData.content === 'object' ? publicData.content : {};
  const {
    sourceFileContent: _sfc,
    originalPdfFileContent: _opfc,
    ...restContent
  } = rawContent as Record<string, any>;

  const thumbnailUrl =
    publicData?.thumbnail_url ?? publicData?.thumbnailUrl ?? restContent.thumbnailUrl;
  const shortTitle =
    publicData?.short_title ?? publicData?.shortTitle ?? restContent.shortTitle;
  const depth = publicData?.depth ?? restContent.depth;
  const mode = publicData?.mode ?? restContent.mode;
  const authorAvatar =
    publicData?.author_avatar ?? publicData?.authorAvatar ?? restContent.authorAvatar;

  const content: Record<string, any> = {
    ...restContent,
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
    ...(shortTitle ? { shortTitle } : {}),
    ...(depth ? { depth } : {}),
    ...(mode ? { mode } : {}),
    ...(authorAvatar ? { authorAvatar } : {}),
  };

  const originalAuthorId = publicData?.original_author_id ?? publicData?.originalAuthorId;
  const authorName = publicData?.author_name ?? publicData?.authorName;
  const publicCategories = publicData?.public_categories ?? publicData?.publicCategories;
  const publicViews = publicData?.public_views ?? publicData?.publicViews;
  const publishedAt = publicData?.published_at ?? publicData?.publishedAt ?? now;

  const row: Record<string, any> = {
    id: mapId,
    is_public: true,
    published_at: publishedAt,
    updated_at: now,
    content,
  };

  if (originalAuthorId !== undefined) row.original_author_id = originalAuthorId;
  if (authorName !== undefined) row.author_name = authorName;
  if (publicData?.topic !== undefined) row.topic = publicData.topic;
  if (publicData?.summary !== undefined) row.summary = publicData.summary;
  if (publicCategories !== undefined) row.public_categories = publicCategories;
  if (publicData?.views !== undefined) row.views = publicData.views;
  if (publicViews !== undefined) row.public_views = publicViews;

  const { error } = await supabase.from('public_mindmaps').upsert(row, { onConflict: 'id' });
  if (error) throw error;

  const { error: syncError } = await supabase
    .from('mindmaps')
    .update({ is_public: true, updated_at: now })
    .eq('id', mapId);
  if (syncError) throw syncError;
}

export async function unpublishMap(supabase: SupabaseClient, mapId: string) {
  const { error } = await supabase.from('public_mindmaps').delete().eq('id', mapId);
  if (error) throw error;

  const { error: syncError } = await supabase
    .from('mindmaps')
    .update({ is_public: false, updated_at: new Date().toISOString() })
    .eq('id', mapId);
  if (syncError) throw syncError;
}

export async function getPublicMap(supabase: SupabaseClient, mapId: string) {
  const { data, error } = await supabase.from('public_mindmaps').select('*').eq('id', mapId).single();
  if (error) {
    if (error.code === 'PGRST116') return null;
    throw error;
  }
  return data;
}

// ── Admin Activity Log ─────────────────────────────────────────────────────

export async function logActivity(supabase: SupabaseClient, entry: Record<string, any>) {
  await supabase.from('admin_activity_log').insert({
    ...entry,
    timestamp: entry.timestamp || new Date().toISOString(),
  });
}

export async function incrementAdminStat(supabase: SupabaseClient, field: string, value: number = 1) {
  await supabase.rpc('increment_stat', { stat_field: field, increment_by: value });
}
