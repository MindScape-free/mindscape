'use server';

import { categorizeMindMap } from '@/ai/flows/categorize-mind-map';
import { AIProvider } from '@/ai/client-dispatcher';
import { suggestRelatedTopics } from '@/ai/flows/suggest-related-topics';
import { resolveApiKey } from '@/app/actions';
import { requireAuth } from '@/lib/require-auth';
import { getSupabaseAdmin, isUserAdminServer, logActivityAdmin } from '@/lib/supabase-server';

export async function categorizeMindMapAction(
  input: { topic: string; summary?: string },
  options: { provider?: AIProvider; apiKey?: string; userId?: string } = {}
) {
  try {
    const effectiveApiKey = await resolveApiKey(options);
    const result = await categorizeMindMap({ topic: input.topic, summary: input.summary, ...options, apiKey: effectiveApiKey });
    return { categories: result.categories, error: null };
  } catch (error: any) {
    return { categories: [], error: error.message || 'Failed to categorize mind map.' };
  }
}

export async function suggestRelatedTopicsAction(
  input: { topic: string; summary?: string },
  options: { provider?: AIProvider; apiKey?: string; userId?: string } = {}
) {
  try {
    const effectiveApiKey = await resolveApiKey(options);
    const result = await suggestRelatedTopics({ topic: input.topic, summary: input.summary, ...options, apiKey: effectiveApiKey });
    if (!result.topics || result.topics.length === 0) {
      return { topics: [`Niche applications of ${input.topic}`, `The psychological impact of ${input.topic}`, `Interdisciplinary connections: ${input.topic}`, `Controversial debates surrounding ${input.topic}`], error: null };
    }
    return { topics: result.topics, error: null };
  } catch (error: any) {
    return { topics: [`Exploring ${input.topic} further`, `Deep dive: ${input.topic}`, `Historical context of ${input.topic}`], error: error.message };
  }
}

export async function removeFromCommunityAction(mapId: string, userId: string): Promise<{ success: boolean; error: string | null }> {
  try {
    if (!userId || !mapId) return { success: false, error: 'Map ID and user ID are required' };

    // P0 SECURITY: verify the caller's session matches the claimed userId —
    // a client cannot delete maps while impersonating another user.
    const verifiedUserId = await requireAuth();
    if (verifiedUserId !== userId) return { success: false, error: 'Unauthorized' };

    const supabase = getSupabaseAdmin();
    const { data: mapData, error } = await supabase.from('public_mindmaps').select('*').eq('id', mapId).single();
    if (error || !mapData) return { success: false, error: 'Map not found in community' };

    const isAuthor = mapData.original_author_id === userId;
    const isAdmin = await isUserAdminServer(userId);
    if (!isAuthor && !isAdmin) return { success: false, error: 'Unauthorized' };

    await supabase.from('public_mindmaps').delete().eq('id', mapId);

    if (isAuthor) {
      await supabase.from('mindmaps').update({ is_public: false, updated_at: new Date().toISOString() }).eq('id', mapId).eq('user_id', userId);
    }

    await logActivityAdmin({ type: 'MAP_REMOVED', targetId: mapId, targetType: 'mindmap', details: `Map "${mapData.topic || 'Untitled'}" removed from community`, performedBy: userId });

    return { success: true, error: null };
  } catch (error: any) {
    console.error('Error removing map from community:', error);
    return { success: false, error: error.message || 'Failed to remove map' };
  }
}

export async function publishMindMapAction(mapId: string, publicData: any, userId: string): Promise<{ success: boolean; error: string | null }> {
  try {
    if (!userId || !mapId || !publicData) return { success: false, error: 'Map ID, data, and user ID are required' };

    // P0 SECURITY: verify the caller's session matches the claimed userId —
    // a client cannot publish/republish maps while impersonating another user.
    const verifiedUserId = await requireAuth();
    if (verifiedUserId !== userId) return { success: false, error: 'Unauthorized' };

    const supabase = getSupabaseAdmin();

    // P0 SECURITY: Verify the source map exists and belongs to the authenticated user in 'mindmaps'
    const { data: sourceMap, error: sourceMapErr } = await supabase
      .from('mindmaps')
      .select('id, user_id, title')
      .eq('id', mapId)
      .single();

    if (sourceMapErr || !sourceMap) {
      return { success: false, error: 'Source mind map not found' };
    }

    const isSourceOwner = sourceMap.user_id === verifiedUserId;
    const isAdmin = await isUserAdminServer(verifiedUserId);

    if (!isSourceOwner && !isAdmin) {
      return { success: false, error: 'Unauthorized: You do not own this mind map' };
    }

    // P0 SECURITY: If the map is already published in public_mindmaps, verify caller owns the publication
    const { data: existingPub } = await supabase
      .from('public_mindmaps')
      .select('id, original_author_id')
      .eq('id', mapId)
      .maybeSingle();

    if (existingPub && existingPub.original_author_id !== verifiedUserId && !isAdmin) {
      return { success: false, error: 'Unauthorized: This community map is owned by another user' };
    }

    const targetAuthorId = isSourceOwner ? verifiedUserId : (existingPub?.original_author_id || sourceMap.user_id);

    // Update original map
    const content = publicData.content || {};

    await supabase.from('mindmaps').update({ is_public: true, updated_at: new Date().toISOString() }).eq('id', mapId).eq('user_id', sourceMap.user_id);

    // Save to public_mindmaps
    await supabase.from('public_mindmaps').upsert({
      id: mapId,
      original_author_id: targetAuthorId,
      author_name: publicData.authorName || 'Anonymous',
      topic: publicData.topic || sourceMap.title || 'Untitled',
      summary: publicData.summary,
      content,
      public_categories: publicData.publicCategories || [],
      is_public: true,
      published_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' });

    logActivityAdmin({ type: 'MAP_PUBLISHED', targetId: mapId, targetType: 'mindmap', details: `Map "${publicData.topic || 'Untitled'}" published`, performedBy: userId }).catch((err) => console.error("[XP] Failed:", err));

    return { success: true, error: null };
  } catch (error: any) {
    console.error('Error publishing map:', error);
    return { success: false, error: error.message || 'Failed to publish map' };
  }
}

export async function checkIsAdminAction(userId: string): Promise<{ isAdmin: boolean }> {
  if (!userId) return { isAdmin: false };
  try {
    // P0 SECURITY: only report admin status for the caller's own account.
    const verifiedUserId = await requireAuth();
    if (verifiedUserId !== userId) return { isAdmin: false };
    return { isAdmin: await isUserAdminServer(userId) };
  } catch {
    return { isAdmin: false };
  }
}

/**
 * Forks a public community map into the authenticated user's workspace.
 * Decision #4: Deep clone creating a fresh private map with new UUIDv4 nodes.
 */
export async function forkCommunityMapAction(publicMapId: string): Promise<{ success: boolean; newMapId?: string; error?: string }> {
  try {
    const verifiedUserId = await requireAuth();
    if (!publicMapId) return { success: false, error: 'Map ID is required' };

    const supabase = getSupabaseAdmin();
    const { data: pubMap, error: fetchErr } = await supabase
      .from('public_mindmaps')
      .select('*')
      .eq('id', publicMapId)
      .single();

    if (fetchErr || !pubMap) {
      return { success: false, error: 'Public map not found' };
    }

    const newMapId = crypto.randomUUID();
    const rawContent = pubMap.content || {};

    // Generate fresh UUIDv4s for all nodes in the forked map
    const { normalizeMindMapNodeIds } = await import('@/lib/node-identity');
    const { data: normalizedContent } = normalizeMindMapNodeIds({
      ...rawContent,
      id: newMapId,
      topic: pubMap.topic,
    });

    const newMapRow = {
      id: newMapId,
      user_id: verifiedUserId,
      title: `${pubMap.topic || 'Untitled'} (Fork)`,
      topic: pubMap.topic,
      summary: pubMap.summary,
      is_public: false,
      content: normalizedContent,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { error: insertErr } = await supabase
      .from('mindmaps')
      .insert(newMapRow);

    if (insertErr) throw insertErr;

    return { success: true, newMapId };
  } catch (error: any) {
    console.error('Error forking community map:', error);
    return { success: false, error: error.message || 'Failed to fork map' };
  }
}
