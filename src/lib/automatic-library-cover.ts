import type { SupabaseClient } from '@supabase/supabase-js';
import { buildLibraryCoverPrompt, generateStudioImage } from './image-studio-client';
import { coverJobKey, finishCoverJob, LIBRARY_COVER_SAVED, startCoverJob } from './image-studio-jobs';

export type AutomaticCoverResult = 'saved' | 'skipped' | 'failed';

/** Start only once per owner/map in this tab, without holding up Canvas. */
export async function queueAutomaticLibraryCover(
  supabase: SupabaseClient,
  ownerId: string,
  mapId: string,
  topic: string,
): Promise<AutomaticCoverResult> {
  const key = coverJobKey(ownerId, mapId);
  if (!startCoverJob(key)) return 'skipped';

  try {
    const { imageUrl } = await generateStudioImage({
      prompt: buildLibraryCoverPrompt(topic),
      model: 'auto',
      width: 512,
      height: 288,
    });
    // A manual cover from another tab, map deletion, or publication can win this race.
    const { data, error } = await supabase.from('mindmaps')
      .update({ thumbnail_url: imageUrl })
      .eq('id', mapId)
      .eq('user_id', ownerId)
      .eq('is_public', false)
      .is('thumbnail_url', null)
      .select('id')
      .maybeSingle();

    if (error) return 'failed';
    if (!data?.id) return 'skipped';
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(LIBRARY_COVER_SAVED, { detail: { ownerId, mapId, imageUrl } }));
    }
    return 'saved';
  } catch {
    return 'failed';
  } finally {
    finishCoverJob(key);
  }
}
