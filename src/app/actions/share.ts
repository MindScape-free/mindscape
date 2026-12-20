'use server';

import { headers } from 'next/headers';
import { getOptionalAuthUser } from '@/lib/require-auth';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { checkRateLimit, getClientIdentifierFromHeaders } from '@/lib/rate-limit';
import { toSafeActionError } from './core';

const MAX_SHARED_CONTENT_BYTES = 2 * 1024 * 1024; // 2 MB
const SHARE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export interface ShareMindMapInput {
  id: string;
  originalMapId?: string | null;
  content: Record<string, unknown>;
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
    if (originalMapId && !SHARE_ID_PATTERN.test(originalMapId)) {
      return { success: false, error: 'Invalid map ID.' };
    }

    if (!input?.content || typeof input.content !== 'object' || Array.isArray(input.content)) {
      return { success: false, error: 'Invalid mind map content.' };
    }

    let serialized: string;
    try {
      serialized = JSON.stringify(input.content);
    } catch {
      return { success: false, error: 'Mind map content could not be serialized.' };
    }

    if (Buffer.byteLength(serialized, 'utf8') > MAX_SHARED_CONTENT_BYTES) {
      return { success: false, error: 'Shared mind map exceeds the 2 MB size limit.' };
    }

    const user = await getOptionalAuthUser();
    const hdrs = await headers();
    const rateKey = user ? `share:${user.userId}` : `share:${getClientIdentifierFromHeaders(hdrs)}`;
    const rate = await checkRateLimit(rateKey, 'default');
    if (!rate.success) {
      return { success: false, error: 'Too many share requests. Please try again later.' };
    }

    const admin = getSupabaseAdmin();
    const { data: existing, error: lookupError } = await admin
      .from('shared_mindmaps')
      .select('id, original_author_id')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      throw lookupError;
    }

    const now = new Date().toISOString();
    const safeContent = JSON.parse(serialized) as Record<string, unknown>;

    if (existing) {
      if (!user || !existing.original_author_id || existing.original_author_id !== user.userId) {
        return {
          success: false,
          error: 'You do not have permission to update this shared link.',
        };
      }

      const { error: updateError } = await admin
        .from('shared_mindmaps')
        .update({
          original_map_id: originalMapId,
          content: safeContent,
          is_shared: true,
          updated_at: now,
        })
        .eq('id', id)
        .eq('original_author_id', user.userId);

      if (updateError) {
        throw updateError;
      }

      return { success: true, id };
    }

    const { error: insertError } = await admin
      .from('shared_mindmaps')
      .insert({
        id,
        original_map_id: originalMapId,
        original_author_id: user?.userId ?? null,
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
