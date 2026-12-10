'use server';

import { awardPoints, AwardResult } from '@/lib/points-engine';
import { PointEventType } from '@/types/points';
import { requireAuth } from '@/lib/require-auth';
import { getSupabaseAdmin, logActivityAdmin } from '@/lib/supabase-server';
import { resolveApiKey } from './core-actions';
import { categorizeMindMap } from '@/ai/flows/categorize-mind-map';
import { suggestRelatedTopics } from '@/ai/flows/suggest-related-topics';
import { AIProvider } from '@/ai/client-dispatcher';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function awardPointsAction(
  userId: string,
  eventType: PointEventType,
  metadata?: Record<string, any>
): Promise<{ data: AwardResult | null; error: string | null }> {
  try {
    // Verify the caller is the same user they claim to be
    const verifiedUserId = await requireAuth();
    if (verifiedUserId !== userId) {
      return { data: null, error: 'Unauthorized: user ID mismatch.' };
    }

    const result = await awardPoints(verifiedUserId, eventType, metadata);
    return { data: result, error: null };
  } catch (error) {
    console.error(`[awardPointsAction] Failed for ${eventType}:`, error);
    return { data: null, error: error instanceof Error ? error.message : 'Failed to award points.' };
  }
}

export async function categorizeMindMapAction(
  input: { topic: string; summary?: string },
  options: { provider?: AIProvider; apiKey?: string; userId?: string } = {}
) {
  try {
    if (!input?.topic || typeof input.topic !== 'string' || input.topic.trim().length === 0 || input.topic.length > 500) {
      return { categories: [], error: 'Valid topic is required.' };
    }
    const effectiveApiKey = await resolveApiKey(options);
    const result = await categorizeMindMap({ topic: input.topic.trim(), summary: input.summary?.slice(0, 2000), ...options, apiKey: effectiveApiKey });
    return { categories: result.categories, error: null };
  } catch (error: any) {
    const msg = error?.message || '';
    return {
      categories: [],
      error: msg.includes('Authentication') || msg.includes('Rate limit') ? msg : 'Failed to categorize mind map.',
    };
  }
}

export async function suggestRelatedTopicsAction(
  input: { topic: string; summary?: string },
  options: { provider?: AIProvider; apiKey?: string; userId?: string } = {}
) {
  try {
    if (!input?.topic || typeof input.topic !== 'string' || input.topic.trim().length === 0 || input.topic.length > 500) {
      return { topics: [], error: 'Valid topic is required.' };
    }
    const effectiveApiKey = await resolveApiKey(options);
    const result = await suggestRelatedTopics({ topic: input.topic.trim(), summary: input.summary?.slice(0, 2000), ...options, apiKey: effectiveApiKey });
    if (!result.topics || result.topics.length === 0) {
      return { topics: [`Niche applications of ${input.topic}`, `The psychological impact of ${input.topic}`, `Interdisciplinary connections: ${input.topic}`, `Controversial debates surrounding ${input.topic}`], error: null };
    }
    return { topics: result.topics, error: null };
  } catch (error: any) {
    const msg = error?.message || '';
    return {
      topics: [`Exploring ${input.topic} further`, `Deep dive: ${input.topic}`, `Historical context of ${input.topic}`],
      error: msg.includes('Authentication') || msg.includes('Rate limit') ? msg : 'Failed to suggest related topics.',
    };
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
    const { data: mapData, error } = await supabase.from('public_mindmaps').select('id, original_author_id, topic').eq('id', mapId).single();
    if (error || !mapData) return { success: false, error: 'Map not found in community' };

    const isAuthor = mapData.original_author_id === userId;
    const isAdmin = await (await import('@/lib/supabase-server')).isUserAdminServer(userId);
    if (!isAuthor && !isAdmin) return { success: false, error: 'Unauthorized' };

    const { error: deleteErr } = await supabase.from('public_mindmaps').delete().eq('id', mapId);
    if (deleteErr) {
      return { success: false, error: deleteErr.message || 'Failed to remove map from community' };
    }

    const { error: updateErr } = await supabase
      .from('mindmaps')
      .update({ is_public: false, updated_at: new Date().toISOString() })
      .eq('id', mapId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to update source map visibility' };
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
      .select('id, user_id, topic, summary, mode, depth, ai_persona, thumbnail_url, content, node_count')
      .eq('id', mapId)
      .single();

    if (sourceMapErr || !sourceMap) {
      return { success: false, error: 'Source mind map not found' };
    }

    const isSourceOwner = sourceMap.user_id === verifiedUserId;
    const isAdmin = await (await import('@/lib/supabase-server')).isUserAdminServer(verifiedUserId);

    if (!isSourceOwner && !isAdmin) {
      return { success: false, error: 'Unauthorized: You do not own this mind map' };
    }

    // P0 SECURITY: If the map is already published in public_mindmaps, verify caller owns the publication
    const { data: existingPub, error: existingPubErr } = await supabase
      .from('public_mindmaps')
      .select('id, original_author_id, published_at')
      .eq('id', mapId)
      .maybeSingle();

    if (existingPubErr) {
      return { success: false, error: existingPubErr.message || 'Failed to check existing publication' };
    }

    if (existingPub && existingPub.original_author_id !== verifiedUserId && !isAdmin) {
      return { success: false, error: 'Unauthorized: This community map is owned by another user' };
    }

    const targetAuthorId = isSourceOwner ? verifiedUserId : (existingPub?.original_author_id || sourceMap.user_id);

    // Sanitize content and embed display metadata inside public_mindmaps.content
    const baseContent =
      publicData.content && typeof publicData.content === 'object' && Object.keys(publicData.content).length > 0
        ? publicData.content
        : (sourceMap.content && typeof sourceMap.content === 'object' ? sourceMap.content : {});

    const { sourceFileContent: _sfc, originalPdfFileContent: _opfc, ...restContent } = baseContent as Record<string, any>;

    const thumbnailUrl = publicData.thumbnailUrl || restContent.thumbnailUrl || sourceMap.thumbnail_url || undefined;
    const shortTitle = publicData.shortTitle || restContent.shortTitle || undefined;
    const depth = publicData.depth || restContent.depth || sourceMap.depth || undefined;
    const mode = publicData.mode || restContent.mode || sourceMap.mode || undefined;
    const authorAvatar = publicData.authorAvatar || restContent.authorAvatar || undefined;
    const aiPersona = publicData.aiPersona || restContent.aiPersona || sourceMap.ai_persona || undefined;
    const nodeCount = publicData.nodeCount ?? restContent.nodeCount ?? sourceMap.node_count ?? undefined;

    const sanitizedContent: Record<string, any> = {
      ...restContent,
      ...(thumbnailUrl ? { thumbnailUrl } : {}),
      ...(shortTitle ? { shortTitle } : {}),
      ...(depth ? { depth } : {}),
      ...(mode ? { mode } : {}),
      ...(authorAvatar ? { authorAvatar } : {}),
      ...(aiPersona ? { aiPersona } : {}),
      ...(nodeCount !== undefined && nodeCount !== null ? { nodeCount } : {}),
    };

    const topic = publicData.topic || sourceMap.topic || 'Untitled';
    const summary = publicData.summary !== undefined ? publicData.summary : (sourceMap.summary ?? null);
    const now = new Date().toISOString();
    const publishedAt = existingPub?.published_at || now;

    // Upsert public_mindmaps FIRST using only the 12 real columns
    const { error: upsertErr } = await supabase.from('public_mindmaps').upsert({
      id: mapId,
      original_author_id: targetAuthorId,
      author_name: publicData.authorName || 'Anonymous',
      topic,
      summary,
      content: sanitizedContent,
      public_categories: publicData.publicCategories || [],
      is_public: true,
      published_at: publishedAt,
      updated_at: now,
    }, { onConflict: 'id' });

    if (upsertErr) {
      return { success: false, error: upsertErr.message || 'Failed to publish map to community' };
    }

    // Then mark source mindmap as public
    const { error: updateErr } = await supabase
      .from('mindmaps')
      .update({ is_public: true, updated_at: now })
      .eq('id', mapId)
      .eq('user_id', sourceMap.user_id);

    if (updateErr) {
      if (!existingPub) {
        await supabase.from('public_mindmaps').delete().eq('id', mapId);
      }
      return { success: false, error: updateErr.message || 'Failed to update map visibility' };
    }

    logActivityAdmin({ type: 'MAP_PUBLISHED', targetId: mapId, targetType: 'mindmap', details: `Map "${topic}" published`, performedBy: userId }).catch((err) => console.error("[XP] Failed:", err));

    return { success: true, error: null };
  } catch (error: any) {
    console.error('Error publishing map:', error);
    return { success: false, error: error.message || 'Failed to publish map' };
  }
}

/**
 * Forks a public community map into the authenticated user's workspace.
 * Decision #4: Deep clone creating a fresh private map with new UUIDv4 nodes.
 */
export async function forkCommunityMapAction(publicMapId: string): Promise<{ success: boolean; newMapId?: string; error?: string }> {
  try {
    const verifiedUserId = await requireAuth();
    if (!publicMapId || !UUID_REGEX.test(publicMapId)) return { success: false, error: 'Valid map ID is required' };

    const supabase = getSupabaseAdmin();
    const { data: pubMap, error: fetchErr } = await supabase
      .from('public_mindmaps')
      .select('*')
      .eq('id', publicMapId)
      .eq('is_public', true)
      .single();

    if (fetchErr || !pubMap) {
      return { success: false, error: 'Public map not found' };
    }

    const newMapId = crypto.randomUUID();
    const rawContent = (pubMap.content && typeof pubMap.content === 'object' ? pubMap.content : {}) as Record<string, any>;

    // Generate fresh UUIDv4s for all nodes in the forked map
    const { normalizeMindMapNodeIds } = await import('@/lib/node-identity');
    const { data: normalizedContent } = normalizeMindMapNodeIds({
      ...rawContent,
      id: newMapId,
      topic: pubMap.topic,
    } as any);

    let sourceExists = false;
    try {
      const { data: sourceRow } = await supabase
        .from('mindmaps')
        .select('id')
        .eq('id', publicMapId)
        .maybeSingle();
      sourceExists = Boolean(sourceRow?.id);
    } catch {
      sourceExists = false;
    }

    const mode = rawContent.mode ?? rawContent.explanationMode;
    const depth = rawContent.depth;
    const aiPersona = rawContent.ai_persona ?? rawContent.aiPersona;
    const thumbnailUrl = rawContent.thumbnail_url ?? rawContent.thumbnailUrl;
    const nodeCount = rawContent.node_count ?? rawContent.nodeCount;
    const now = new Date().toISOString();

    const newMapRow: Record<string, any> = {
      id: newMapId,
      user_id: verifiedUserId,
      topic: pubMap.topic || 'Untitled',
      summary: pubMap.summary ?? null,
      is_public: false,
      content: normalizedContent,
      created_at: now,
      updated_at: now,
      ...(mode ? { mode } : {}),
      ...(depth ? { depth } : {}),
      ...(aiPersona ? { ai_persona: aiPersona } : {}),
      ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
      ...(typeof nodeCount === 'number' ? { node_count: nodeCount } : {}),
      ...(sourceExists ? { forked_from: publicMapId } : {}),
    };

    const { error: insertErr } = await supabase
      .from('mindmaps')
      .insert(newMapRow);

    if (insertErr) throw insertErr;

    // Best-effort fork counter increment
    try {
      await supabase.rpc('increment_fork_count', { map_id: publicMapId });
    } catch {
      // Non-blocking
    }

    return { success: true, newMapId };
  } catch (error: any) {
    console.error('Error forking community map:', error);
    return { success: false, error: error.message || 'Could not make a copy of this map.' };
  }
}

export async function searchUserKnowledge(
  query: string,
  options: { userId?: string; limit?: number } = {}
): Promise<{ data: any[] | null; error: string | null }> {
  try {
    const userId = await requireAuth();
    
    const { rateLimit } = await import('@/lib/rate-limit');
    const rateCheck = await rateLimit(userId, 'default');
    if (!rateCheck.success) {
      return {
        data: null,
        error: 'Too many search requests. Please wait a moment before searching again.',
      };
    }

    if (!query || typeof query !== 'string' || query.trim().length === 0) {
      return { data: [], error: null };
    }

    const { searchKnowledge } = await import('@/lib/knowledge-search');
    const { createClient } = await import('@/lib/server');
    const supabase = await createClient();
    
    const results = await searchKnowledge(supabase, query.trim(), { limit: options.limit || 10 });

    return {
      data: results,
      error: null,
    };
  } catch (error: any) {
    console.error('[searchUserKnowledge] action failed:', error);
    return {
      data: null,
      error: error.message || 'Failed to execute knowledge search',
    };
  }
}