'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { getPendingGuestMapIds, GUEST_MAPS_IMPORTED, importGuestMaps } from '@/lib/guest-map-import';
import { ghostGetAllMeta } from '@/lib/ghost-storage';
import { Button } from '@/components/ui/button';

type ImportState = { userId: string; busy?: boolean; saved?: number; failed?: number };

export function GuestMapImportNotice() {
  const { session, supabase } = useAuth();
  const userId = session?.user.id;
  const email = session?.user.email;
  const provider = session?.user.app_metadata.provider;
  const [count, setCount] = useState(0);
  const [state, setState] = useState<ImportState>();
  const runToken = useRef<symbol | null>(null);

  const start = useCallback(async (ids: string[]) => {
    if (!userId || !supabase || !ids.length || runToken.current) return;
    const token = Symbol();
    runToken.current = token;
    const isCurrent = () => runToken.current === token;
    setState({ userId, busy: true });
    const result = await importGuestMaps(supabase, userId, ids, isCurrent);
    if (!isCurrent()) return;
    runToken.current = null;
    setCount(ghostGetAllMeta().length);
    setState({ userId, ...result });
    if (result.saved) window.dispatchEvent(new Event(GUEST_MAPS_IMPORTED));
  }, [userId, supabase]);

  useEffect(() => {
    if (!userId) return;
    const sync = () => setCount(ghostGetAllMeta().length);
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || !supabase) return;
    const timer = window.setTimeout(() => {
      const onCallback = window.location.pathname === '/auth/callback' &&
        !new URLSearchParams(window.location.search).has('error');
      const ids = getPendingGuestMapIds({ id: userId, email, app_metadata: { provider } }, onCallback);
      void start(ids);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      runToken.current = null;
    };
  }, [userId, email, provider, supabase, start]);

  const current = state?.userId === userId ? state : undefined;
  if (!userId || (!count && !current?.saved && !current?.failed && !current?.busy)) return null;

  const status = current?.busy
    ? 'Saving guest maps to your Library…'
    : current?.failed
      ? (current.saved ? `Saved ${current.saved}. Some guest maps could not be saved. Try again before they expire.` : 'Could not save your guest maps. Try again before they expire.')
      : current?.saved
        ? `Saved ${current.saved} guest ${current.saved === 1 ? 'map' : 'maps'} privately to your Library.`
        : `${count} guest ${count === 1 ? 'map is' : 'maps are'} still in this browser.`;

  return (
    <aside aria-label="Guest maps" className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
      <p role="status" className="text-sm text-muted-foreground">{status}</p>
      {count > 0 && !current?.busy && (
        <Button type="button" size="sm" onClick={() => void start(ghostGetAllMeta().map(({ id }) => id))}>
          {current?.failed ? 'Retry saving guest maps' : 'Save guest maps to Library'}
        </Button>
      )}
      {!!current?.saved && <Link className="text-sm font-medium underline" href="/library">Open Library</Link>}
      {!!current?.saved && !count && !current.failed && (
        <Button type="button" size="sm" variant="ghost" onClick={() => setState(undefined)}>Dismiss</Button>
      )}
    </aside>
  );
}
