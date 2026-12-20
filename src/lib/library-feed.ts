import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const FIRST_BATCH = 12;
const NEXT_BATCH = 24;
const BATCH_TIMEOUT_MS = 12_000;

type MindMapRow = Database['public']['Tables']['mindmaps']['Row'];
export type LibraryRow = Pick<MindMapRow, 'id' | 'user_id' | 'topic' | 'summary' | 'mode' | 'depth' | 'is_public' | 'is_sub_map' | 'parent_map_id' | 'source_file_type' | 'thumbnail_url' | 'created_at' | 'updated_at'> & {
  saved_title: string | null;
  legacy_parent: string | null;
  legacy_thumbnail: string | null;
};
type Cursor = { kind: 'recent' } | { kind: 'scan'; after: string | null };
type ReadPage<T> = (cursor: Cursor, size: number, signal: AbortSignal) => Promise<T[]>;

class LibraryPageError extends Error {
  constructor(readonly status: number) {
    super('Library page request failed.');
  }
}

export function readLibraryPage(client: SupabaseClient, owner: string): ReadPage<LibraryRow> {
  return async (cursor, size, signal) => {
    let query = client.from('mindmaps')
      .select('id, user_id, topic, summary, mode, depth, is_public, is_sub_map, parent_map_id, source_file_type, thumbnail_url, created_at, updated_at, saved_title:content->>shortTitle, legacy_parent:content->>parentMapId, legacy_thumbnail:content->>thumbnailUrl')
      .eq('user_id', owner)
      .is('parent_map_id', null)
      .not('is_sub_map', 'is', true);

    if (cursor.kind === 'recent') {
      query = query.order('updated_at', { ascending: false, nullsFirst: false });
    } else if (cursor.after) {
      query = query.gt('id', cursor.after);
    }

    const { data, error, status } = await query.order('id', { ascending: true }).limit(size).retry(false).abortSignal(signal);
    if (error) throw new LibraryPageError(status);
    if (!Array.isArray(data)) throw new Error('Invalid Library response.');
    return data as LibraryRow[];
  };
}

async function withDeadline<T>(read: (signal: AbortSignal) => Promise<T>, parent: AbortSignal, timeoutMs: number): Promise<T> {
  parent.throwIfAborted();
  const request = new AbortController();
  const cancel = () => request.abort(parent.reason);
  parent.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => request.abort(new DOMException('Library batch timed out.', 'TimeoutError')), timeoutMs);
  try {
    // Settle even if the network adapter or session lookup ignores cancellation.
    const interrupted = new Promise<never>((_, reject) => {
      request.signal.addEventListener('abort', () => reject(request.signal.reason), { once: true });
    });
    return await Promise.race([interrupted, read(request.signal)]);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener('abort', cancel);
  }
}

function isTransient(error: unknown) {
  return (error instanceof Error && error.name === 'TimeoutError')
    || error instanceof TypeError
    || (error instanceof LibraryPageError && (error.status === 0 || error.status === 408 || error.status >= 500));
}

/** One resumable walk. The recent preview stays fast; stable ID pagination cannot shift when other rows are deleted or updated. */
export function createLibraryScan<T extends { id: string }>(read: ReadPage<T>, timeoutMs = BATCH_TIMEOUT_MS) {
  let cursor: Cursor = { kind: 'recent' };
  let complete = false;
  const preview = new Map<string, T>();
  const scanned = new Map<string, T>();

  return async (signal: AbortSignal, onProgress: (rows: T[], complete: boolean) => void) => {
    while (!complete) {
      const page = cursor;
      const size = page.kind === 'recent' ? FIRST_BATCH : NEXT_BATCH;
      const attempt = () => withDeadline(batchSignal => read(page, size, batchSignal), signal, timeoutMs);
      let rows: T[];
      try {
        rows = await attempt();
      } catch (error) {
        signal.throwIfAborted();
        if (!isTransient(error)) throw error;
        rows = await attempt();
      }
      signal.throwIfAborted();

      if (rows.some(row => typeof row?.id !== 'string' || !row.id)) throw new Error('Library row is missing its ID.');

      if (page.kind === 'recent') {
        for (const row of rows) preview.set(row.id, row);
        if (rows.length < size) {
          onProgress([...preview.values()], true);
          complete = true;
          return;
        }
        cursor = { kind: 'scan', after: null };
      } else if (rows.length) {
        const last = rows[rows.length - 1].id;
        if (page.after && last <= page.after) throw new Error('Library cursor did not advance.');
        for (const row of rows) scanned.set(row.id, row);
        cursor = { kind: 'scan', after: last };
      } else {
        complete = true;
      }

      const visible = complete ? scanned : new Map([...preview, ...scanned]);
      onProgress([...visible.values()], complete);
    }
  };
}

export function getLibraryLoadFailure(error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError') return 'Loading saved maps timed out.';
  return 'Could not finish loading your saved maps.';
}
