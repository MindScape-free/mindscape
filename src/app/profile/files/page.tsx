'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { agentBackendUrl, agentFileUrl, agentRequest } from '@/lib/agent-backend';
import { Button } from '@/components/ui/button';

type FileRow = { id: string; name: string; size_bytes: number; status: string };

export default function StoredFiles() {
  const { session, isUserLoading } = useAuth();
  const token = session?.access_token;
  const [files, setFiles] = useState<FileRow[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchFiles = useCallback(async (authToken: string) => {
    const result = await agentRequest('/v1/files?limit=100', authToken);
    return (await result.json()) as FileRow[];
  }, []);

  useEffect(() => {
    if (!token || !agentBackendUrl) return;
    let active = true;
    fetchFiles(token)
      .then(rows => {
        if (active) setFiles(rows);
      })
      .catch(e => {
        if (active) setError(e instanceof Error ? e.message : 'Could not load files.');
      });
    return () => {
      active = false;
    };
  }, [token, fetchFiles]);

  async function remove(id: string) {
    if (!token || busy || !window.confirm('Delete this file? Messages referring to it will no longer be able to open it.')) return;
    setBusy(true);
    try {
      await agentRequest('/v1/files/' + id, token, { method: 'DELETE' });
      const rows = await fetchFiles(token);
      setFiles(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete file.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground pt-24 pb-16 px-4 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-4">
        <Link href="/profile" className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Back to profile
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Stored attachments</h1>

        {isUserLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : !token ? (
          <div className="rounded-xl border border-border bg-card p-6 space-y-3">
            <p className="text-sm text-muted-foreground">Sign in to manage stored attachments.</p>
            <Button asChild size="sm">
              <Link href="/login?redirect=%2Fprofile%2Ffiles">Sign in</Link>
            </Button>
          </div>
        ) : !agentBackendUrl ? (
          <div className="rounded-xl border border-border bg-card p-6 space-y-2">
            <p className="text-sm font-medium">Stored attachment management is not enabled in this deployment.</p>
            <p className="text-sm text-muted-foreground">
              Uploaded sources are stored with each saved mind map in your Library.
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Files are private and stored in Supabase. Delete files you no longer need.
            </p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {!files.length && !error && <p className="text-sm text-muted-foreground">No stored attachments.</p>}
            {files.map(f => (
              <div key={f.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
                <span className="flex-1 truncate text-sm">
                  {f.name} · {Math.ceil(f.size_bytes / 1024)} KB · {f.status}
                </span>
                <Button
                  variant="outline"
                  disabled={busy || f.status !== 'ready'}
                  onClick={async () => {
                    try {
                      const a = document.createElement('a');
                      a.href = await agentFileUrl(token, f.id);
                      a.target = '_blank';
                      a.rel = 'noreferrer';
                      a.click();
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Download failed');
                    }
                  }}
                >
                  Open
                </Button>
                <Button variant="destructive" disabled={busy} onClick={() => void remove(f.id)}>
                  Delete
                </Button>
              </div>
            ))}
          </>
        )}
      </div>
    </main>
  );
}
