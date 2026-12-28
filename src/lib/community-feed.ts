import type { SupabaseClient } from '@supabase/supabase-js';
import type { PublicMindMapDBRow } from './map-mappers';
import { withRequestDeadline } from './map-request-deadline';

export type CommunitySort = 'recent' | 'views';
type CommunityRow = PublicMindMapDBRow & { id: string };
type ReadPage<T> = (offset: number, size: number, signal: AbortSignal) => Promise<T[]>;

export function readCommunityPage(client: SupabaseClient, sort: CommunitySort): ReadPage<CommunityRow> {
  return async (offset, size, signal) => {
    const { data, error } = await client.from('public_mindmaps').select('*').eq('is_public', true)
      .order(sort === 'recent' ? 'updated_at' : 'public_views', { ascending: false, nullsFirst: false })
      .order('id').range(offset, offset + size - 1).retry(false).abortSignal(signal);
    if (error) throw error;
    if (!Array.isArray(data) || data.some(row => typeof row?.id !== 'string' || !row.id)) {
      throw new Error('Invalid Community response.');
    }
    return data as CommunityRow[];
  };
}

/** Keep successfully fetched pages when a later request fails; retry starts at that offset. */
export function createCommunityScan<T extends { id: string }>(read: ReadPage<T>, timeoutMs = 12_000) {
  const rows = new Map<string, T>();
  let offset = 0;
  let complete = false;
  return async (signal: AbortSignal, onProgress: (rows: T[], complete: boolean) => void) => {
    while (!complete) {
      const size = offset === 0 ? 12 : 24;
      const page = await withRequestDeadline(batchSignal => read(offset, size, batchSignal), signal, timeoutMs);
      signal.throwIfAborted();
      for (const row of page) rows.set(row.id, row);
      offset += page.length;
      complete = page.length < size;
      onProgress([...rows.values()], complete);
    }
  };
}
