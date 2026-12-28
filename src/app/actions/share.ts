'use server';

import { getOptionalAuthUser } from '@/lib/require-auth';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { checkRateLimit } from '@/lib/rate-limit';
import { buildSharedMapSnapshot } from '@/lib/shared-map-snapshot';
import { toSafeActionError } from './core';

const MAX_SHARED_CONTENT_BYTES = 2 * 1024 * 1024; // 2 MB
const SHARE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export interface ShareMindMapInput {
  id: string;
  originalMapId: string;
}

export interface ShareMindMapResult {
  success: boolean;
  id?: string;
  error?: string;
}

export async function shareMindMapAction(
  input: ShareMindMapInput
): Promise<ShareMindMapResult> {
  try {
    const id = typeof input?.id === 'string' ? input.id.trim() : '';
    if (!SHARE_ID_PATTERN.test(id)) {
      return { success: false, error: 'Invalid share ID.' };
    }

    const originalMapId =
      typeof input?.originalMapId === 'string' && input.originalMapId.trim()
        ? input.originalMapId.trim()
        : null;
    if (!originalMapId || !SHARE_ID_PATTERN.test(originalMapId) || id !== `share_${originalMapId}`) {
      return { success: false, error: 'Invalid map ID.' };
    }

    const user = await getOptionalAuthUser();
    if (!user) {
      return { success: false, error: 'Sign in to share a saved mind map.' };
    }

    const rate = await checkRateLimit(`share:${user.userId}`, 'default');
    if (!rate.success) {
      return { success: false, error: 'Too many share requests. Please try again later.' };
    }

    // Resolve the same saved snapshot for Library and Canvas. Never replace a
    // share link with caller-supplied content or a partial card projection.
    const admin = getSupabaseAdmin();
    const { data: saved, error: savedError } = await admin
      .from('mindmaps')
      .select('topic, summary, mode, depth, ai_persona, node_count, thumbnail_url, source_file_type, source_url, search_sources, search_timestamp, content')
      .eq('id', originalMapId)
      .eq('user_id', user.userId)
      .maybeSingle();
    if (savedError) throw savedError;
    if (!saved) {
      return { success: false, error: 'Saved mind map not found.' };
    }

    const safeContent = buildSharedMapSnapshot(saved);
    if (!safeContent) {
      return { success: false, error: 'This saved mind map is incomplete. Open and save it before sharing.' };
    }
    if (Buffer.byteLength(JSON.stringify(safeContent), 'utf8') > MAX_SHARED_CONTENT_BYTES) {
      return { success: false, error: 'Shared mind map exceeds the 2 MB size limit.' };
    }

    const { data: existing, error: lookupError } = await admin
      .from('shared_mindmaps')
      .select('id, original_author_id, original_map_id')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      throw lookupError;
    }

    const now = new Date().toISOString();

    if (existing) {
      if (existing.original_author_id !== user.userId ||
          (existing.original_map_id !== null && existing.original_map_id !== originalMapId)) {
        return {
          success: false,
          error: 'You do not have permission to update this shared link.',
        };
      }

      let update = admin
        .from('shared_mindmaps')
        .update({
          original_map_id: originalMapId,
          content: safeContent,
          is_shared: true,
          updated_at: now,
        })
        .eq('id', id)
        .eq('original_author_id', user.userId);

      update = existing.original_map_id === null
        ? update.is('original_map_id', null)
        : update.eq('original_map_id', originalMapId);
      const { data: updated, error: updateError } = await update.select('id').maybeSingle();
      if (updateError) throw updateError;
      if (!updated) return { success: false, error: 'The shared link could not be updated. Please try again.' };

      return { success: true, id };
    }

    const { error: insertError } = await admin
      .from('shared_mindmaps')
      .insert({
        id,
        original_map_id: originalMapId,
        original_author_id: user.userId,
        content: safeContent,
        is_shared: true,
        shared_at: now,
        updated_at: now,
      });

    if (insertError) {
      throw insertError;
    }

    return { success: true, id };
  } catch (err) {
    console.error('[shareMindMapAction] Failed to share mind map:', err);
    return {
      success: false,
      error: toSafeActionError(err, 'Failed to generate share link.'),
    };
  }
}
