import { SupabaseClient } from '@supabase/supabase-js';
import { createClient as createBrowserClient } from './client';
import type { ChatSession } from '@/types/chat';
import type { Database } from './database.types';
import { agentRequest, agentBackendUrl } from './agent-backend';

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (clientInstance) return clientInstance;
  clientInstance = createBrowserClient();
  return clientInstance;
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

export async function getUserImageSettings(supabase: SupabaseClient, userId: string, strict = false): Promise<UserImageSettings | null> {
  // `select('*')` instead of an explicit column list: a single unapplied migration
  // (e.g. the freellmapi_* columns) would otherwise make PostgREST reject the whole
  // request with a 400 and silently drop every stored provider key.
  const query = supabase.from('user_settings').select('*').eq('user_id', userId);
  const { data, error } = await (strict ? query.maybeSingle() : query.single());

  if (error) {
    if (strict) throw error;
    console.warn('[getUserImageSettings] Failed to load user settings:', error.message);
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
  const { error } = await supabase.from('user_settings').upsert({
    user_id: userId,
    pollinations_api_key: apiKey,
    ...(imageModel ? { image_model: imageModel } : {}),
    ...(textModel ? { text_model: textModel } : {}),
    api_key_created_at: Date.now(),
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function deleteUserApiKey(supabase: SupabaseClient, userId: string): Promise<void> {
  const { error } = await supabase.from('user_settings').update({
    pollinations_api_key: null,
    api_key_last_used: null,
  }).eq('user_id', userId);
  if (error) throw error;
}

export async function saveUserOpenRouterKey(
  supabase: SupabaseClient,
  userId: string,
  apiKey: string
): Promise<void> {
  const { error } = await supabase.from('user_settings').upsert({
    user_id: userId,
    openrouter_api_key: apiKey,
    api_key_created_at: Date.now(),
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function deleteUserOpenRouterKey(supabase: SupabaseClient, userId: string): Promise<void> {
  const { error } = await supabase.from('user_settings').update({
    openrouter_api_key: null,
  }).eq('user_id', userId);
  if (error) throw error;
}

export async function saveUserNvidiaKey(
  supabase: SupabaseClient,
  userId: string,
  apiKey: string
): Promise<void> {
  const { error } = await supabase.from('user_settings').upsert({
    user_id: userId,
    nvidia_api_key: apiKey,
    api_key_created_at: Date.now(),
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function deleteUserNvidiaKey(supabase: SupabaseClient, userId: string): Promise<void> {
  const { error } = await supabase.from('user_settings').update({
    nvidia_api_key: null,
  }).eq('user_id', userId);
  if (error) throw error;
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

  if (error) throw error;
}

export async function deleteUserFreeLlmApiConfig(supabase: SupabaseClient, userId: string): Promise<void> {
  const { error } = await supabase.from('user_settings').update({
    freellmapi_api_key: null,
    freellmapi_base_url: null,
  }).eq('user_id', userId);

  if (error) throw error;
}

export async function saveUserProvider(
  supabase: SupabaseClient,
  userId: string,
  provider: string
): Promise<void> {
  const { error } = await supabase.from('user_settings').upsert({
    user_id: userId,
    provider: provider,
    api_key_last_used: Date.now(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function saveUserTextModel(supabase: SupabaseClient, userId: string, textModel: string): Promise<void> {
  const { error } = await supabase.from('user_settings').upsert({
    user_id: userId,
    text_model: textModel,
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

// ── User Profile ───────────────────────────────────────────────────────────

export async function getUserProfile(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from('users').select('*').eq('id', userId).single();
  return data;
}

export async function updateUserField(supabase: SupabaseClient, userId: string, updates: Record<string, any>) {
  await supabase.from('users').update(updates).eq('id', userId);
}

// ── Mind Maps ──────────────────────────────────────────────────────────────

export async function saveMindMap(supabase: SupabaseClient, userId: string, mapId: string | null, metadata: any, content: any, nodeTreeVersion?: string | null) {
  if (mapId) {
    let query = supabase.from('mindmaps')
      .update({ ...metadata, content, updated_at: new Date().toISOString() })
      .eq('id', mapId)
      .eq('user_id', userId);
    if (nodeTreeVersion === null) query = query.is('content->>nodeTreeVersion', null);
    else if (nodeTreeVersion !== undefined) query = query.eq('content->>nodeTreeVersion', nodeTreeVersion);
    const { data, error } = await query.select('id').maybeSingle();
    if (error) throw error;
    if (!data?.id) throw new Error('This mind map could not be found or is no longer editable.');
    return data.id as string;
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

export interface CanvasSourceWrite {
  canvas_slot: 'primary' | 'secondary';
  source_type: string;
  source_title?: string;
  source_url?: string;
  raw_content: string;
  metadata: Record<string, string | boolean | number>;
}

export async function saveMindMapWithSources(
  supabase: SupabaseClient,
  mapId: string,
  create: boolean,
  metadata: Database['public']['Tables']['mindmaps']['Insert'],
  content: Database['public']['Tables']['mindmaps']['Row']['content'],
  nodeTreeVersion: string | null,
  sources: CanvasSourceWrite[],
): Promise<string> {
  const { data, error } = await supabase.rpc('save_canvas_map_with_sources', {
    p_map_id: mapId,
    p_create: create,
    p_metadata: metadata,
    p_content: content,
    p_expected_node_version: nodeTreeVersion,
    p_sources: sources,
  });
  if (error) throw error;
  if (data !== mapId) throw new Error('The database did not confirm the map and its attachments.');
  return data;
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

async function dataToken(client: SupabaseClient, userId: string) {
  if (process.env.NEXT_PUBLIC_AGENT_DATA_ENABLED !== 'true' || !agentBackendUrl) return null;
  const {data:{session},error}=await client.auth.getSession();
  if(error || !session || session.user.id!==userId) throw new Error('Authentication required.');
  return session.access_token;
}

export async function saveChatSession(supabase: SupabaseClient, userId: string, session: ChatSession, create: boolean) {
  const updates = {
    map_id: session.mapId,
    map_title: session.mapTitle,
    title: session.title,
    messages: session.messages,
    weak_tags: session.weakTags,
    quiz_history: session.quizHistory,
    updated_at: new Date(session.updatedAt).toISOString(),
  };
  const token=await dataToken(supabase,userId);
  if(token){
    await agentRequest('/v1/chat-sessions/'+encodeURIComponent(session.id),token,{method:'PUT',body:JSON.stringify({...updates,id:session.id,create,created_at:new Date(session.createdAt).toISOString()})});
    return;
  }
  if (create) {
    const { error } = await supabase.from('chat_sessions').insert({
      ...updates,
      id: session.id,
      user_id: userId,
      created_at: new Date(session.createdAt).toISOString(),
    });
    if (!error) return;
    // An earlier insert may have committed before the connection failed.
    if (error.code !== '23505') throw error;
  }
  const { data, error } = await supabase.from('chat_sessions').update(updates)
    .eq('id', session.id).eq('user_id', userId).select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('This chat session no longer exists.');
}

export async function getChatSessions(supabase: SupabaseClient, userId: string) {
  const token=await dataToken(supabase,userId);
  if(token){
    const rows: Database['public']['Tables']['chat_sessions']['Row'][]=[];
    for(let offset=0;;offset+=100){
      const page=await (await agentRequest('/v1/chat-sessions?limit=100&offset='+offset,token)).json();
      rows.push(...page);
      if(page.length<100)return rows;
    }
  }
  const { data, error } = await supabase.from('chat_sessions').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Database['public']['Tables']['chat_sessions']['Row'][];
}

export async function deleteChatSession(supabase: SupabaseClient, userId: string, sessionId: string) {
  const token=await dataToken(supabase,userId);
  if(token){await agentRequest('/v1/chat-sessions/'+encodeURIComponent(sessionId),token,{method:'DELETE'});return;}
  const { error } = await supabase.from('chat_sessions').delete().eq('id', sessionId).eq('user_id', userId);
  if (error) throw error;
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
