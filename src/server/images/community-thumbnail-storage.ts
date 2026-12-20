import type { SupabaseClient } from '@supabase/supabase-js';

export const COMMUNITY_THUMBNAILS_BUCKET = 'community-thumbnails';
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;
const DATA_IMAGE_REGEX = /^data:(image\/(jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

const EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/**
 * If `thumbnailUrl` is an inline base64 data URI, upload it to the public
 * `community-thumbnails` Supabase Storage bucket and return its public URL.
 *
 * Non-data URLs pass through unchanged. On any upload failure (for example if
 * the bucket migration has not been applied yet), falls back to the original
 * value so publishing never fails.
 */
export async function uploadCommunityThumbnailIfDataUrl(
  supabase: SupabaseClient,
  mapId: string,
  thumbnailUrl?: string | null
): Promise<string | undefined> {
  if (!thumbnailUrl || typeof thumbnailUrl !== 'string') return undefined;
  const trimmed = thumbnailUrl.trim();
  if (!trimmed) return undefined;

  const match = DATA_IMAGE_REGEX.exec(trimmed);
  if (!match) return trimmed;

  const storage = (supabase as { storage?: SupabaseClient['storage'] }).storage;
  if (!storage || typeof storage.from !== 'function') {
    return trimmed;
  }

  try {
    const rawMime = match[1].toLowerCase();
    const contentType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const ext = EXT_MAP[rawMime] || 'jpg';
    const base64 = match[3].replace(/\s+/g, '');
    const buffer = Buffer.from(base64, 'base64');

    if (buffer.length === 0 || buffer.length > MAX_THUMBNAIL_BYTES) {
      return trimmed;
    }

    const safeMapId = mapId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'map';
    const objectPath = `${safeMapId}.${ext}`;

    const bucket = storage.from(COMMUNITY_THUMBNAILS_BUCKET);
    const { error } = await bucket.upload(objectPath, buffer, {
      contentType,
      upsert: true,
      cacheControl: '31536000',
    });

    if (error) {
      console.warn('[community-thumbnails] Upload failed, keeping inline data URL:', error.message);
      return trimmed;
    }

    const { data } = bucket.getPublicUrl(objectPath);
    return data?.publicUrl || trimmed;
  } catch (err) {
    console.warn('[community-thumbnails] Unexpected upload error, keeping inline data URL:', err);
    return trimmed;
  }
}
