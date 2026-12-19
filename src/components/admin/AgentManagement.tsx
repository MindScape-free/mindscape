'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Bot, Layers, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { agentBackendUrl } from '@/lib/agent-backend';
import { Button } from '@/components/ui/button';
import {
  CAPABILITY_META,
  DEFAULT_AGENT_CATALOG,
  DEFAULT_BUILTIN_AGENTS,
  type AgentCapability,
  type AgentCatalog,
  type AgentRoutingConfig,
  type AnyAgentConfig,
  type AppAgentHistoryEntry,
  type AppAgentRecord,
} from '@/lib/agent-workspace';
import { AgentDetailWorkspace, type DetailTab } from '@/components/admin/AgentDetailWorkspace';
import { AgentCatalogDialog } from '@/components/admin/AgentCatalogDialog';
import { AddAgentDialog } from '@/components/admin/AddAgentDialog';
import { AdkWorkspacePanel } from '@/components/admin/AdkWorkspacePanel';

const statusDot: Record<AppAgentRecord['status'], string> = {
  live: 'text-emerald-300',
  draft: 'text-amber-300',
  paused: 'text-zinc-400',
};

export default function AgentManagement({ standalone = false }: { standalone?: boolean }) {
  const { isAdmin, isUserLoading, session } = useAuth();
  const token = session?.access_token;

  const [mode, setMode] = useState<'studio' | 'adk'>('studio');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [agents, setAgents] = useState<AppAgentRecord[]>(DEFAULT_BUILTIN_AGENTS);
  const [persisted, setPersisted] = useState(false);
  const [catalog, setCatalog] = useState<AgentCatalog>(DEFAULT_AGENT_CATALOG);
  const [connectedProviders, setConnectedProviders] = useState({
    cloudflare: false,
    pollinations: false,
    openrouter: false,
  });

  const [selectedId, setSelectedId] = useState<string>(DEFAULT_BUILTIN_AGENTS[0].id);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [history, setHistory] = useState<AppAgentHistoryEntry[]>([]);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [search, setSearch] = useState('');
  const [isDirty, setIsDirty] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [warningMsg, setWarningMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogTab, setCatalogTab] = useState<'styles' | 'models' | 'presets'>('styles');

  const loadWorkspace = useCallback(async (signal?: AbortSignal) => {
    if (!token || !isAdmin || signal?.aborted) return;
    setErrorMsg('');
    setWarningMsg('');

    const headers = { Authorization: `Bearer ${token}` };
    const [agentsRes, catalogRes] = await Promise.allSettled([
      fetch('/api/admin/agents', { headers, cache: 'no-store', signal }).then(async r => {
        if (!r.ok) throw new Error(`Agents API returned ${r.status}`);
        return r.json();
      }),
      fetch('/api/admin/agents/catalog', { headers, cache: 'no-store', signal }).then(async r => {
        if (!r.ok) throw new Error(`Catalog API returned ${r.status}`);
        return r.json();
      }),
    ]);

    if (signal?.aborted) return;

    if (agentsRes.status === 'fulfilled' && Array.isArray(agentsRes.value?.agents)) {
      setAgents(agentsRes.value.agents);
      setPersisted(Boolean(agentsRes.value.persisted));
      if (agentsRes.value.connectedProviders) {
        setConnectedProviders(agentsRes.value.connectedProviders);
      }
      setSelectedId(prev =>
        agentsRes.value.agents.some((a: AppAgentRecord) => a.id === prev)
          ? prev
          : agentsRes.value.agents[0]?.id || ''
      );
    } else if (agentsRes.status === 'rejected') {
      setWarningMsg('Could not load saved agents; showing built-in defaults.');
    }

    if (catalogRes.status === 'fulfilled' && catalogRes.value?.catalog) {
      setCatalog(catalogRes.value.catalog);
    } else if (catalogRes.status === 'rejected') {
      setWarningMsg(prev => prev || 'Shared catalog failed to load; using default presets.');
    }
  }, [token, isAdmin]);

  const loadAgentDetail = useCallback(async (id: string, signal?: AbortSignal) => {
    if (!token || !isAdmin || !id || signal?.aborted) return;
    try {
      const res = await fetch(`/api/admin/agents/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal,
      });
      if (!res.ok) return;
      const data = await res.json();
      if (signal?.aborted) return;
      if (data.agent) {
        setAgents(prev => prev.map(a => (a.id === data.agent.id ? data.agent : a)));
      }
      setHistory(Array.isArray(data.history) ? data.history : []);
    } catch {
      // Non-fatal: keep list item state
    }
  }, [token, isAdmin]);

  useEffect(() => {
    if (!token || !isAdmin) return;
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => loadWorkspace(controller.signal))
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [loadWorkspace, token, isAdmin]);

  useEffect(() => {
    if (!selectedId || !token || !isAdmin) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => loadAgentDetail(selectedId, controller.signal));
    return () => controller.abort();
  }, [selectedId, loadAgentDetail, token, isAdmin]);

  if (isUserLoading) return <p role="status" className="p-6 text-sm text-muted-foreground">Checking permissions…</p>;
  if (!isAdmin || !token) return <p className="p-6 text-sm">Access restricted. <Link href="/">Return home</Link></p>;

  const selectedAgent = agents.find(a => a.id === selectedId) || agents[0] || null;
  const filteredAgents = agents.filter(a =>
    a.name.toLowerCase().includes(search.trim().toLowerCase()) ||
    CAPABILITY_META[a.capability].label.toLowerCase().includes(search.trim().toLowerCase())
  );

  function selectAgent(id: string) {
    if (id !== selectedId && isDirty) {
      if (!window.confirm('You have unsaved draft changes. Discard them?')) return;
    }
    setIsDirty(false);
    setErrorMsg('');
    setStatusMsg('');
    setSelectedId(id);
    setActiveTab('overview');
    setMobileShowDetail(true);
  }

  function handleBackMobile() {
    if (isDirty && !window.confirm('You have unsaved draft changes. Discard them?')) return;
    setIsDirty(false);
    setMobileShowDetail(false);
  }

  async function createAgent(name: string, capability: AgentCapability) {
    const res = await fetch('/api/admin/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, capability }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Could not create draft agent.');
    await loadWorkspace();
    if (data.id) {
      setSelectedId(data.id);
      setActiveTab('settings');
      setMobileShowDetail(true);
    }
    setStatusMsg(`Created draft "${name}". Test and publish when ready.`);
  }

  async function saveDraft(draftConfig: AnyAgentConfig, routing: AgentRoutingConfig, name: string) {
    if (!selectedAgent) return;
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch(`/api/admin/agents/${encodeURIComponent(selectedAgent.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ draftConfig, routing, name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not save draft.');
      if (data.agent) {
        setAgents(prev => prev.map(a => (a.id === data.agent.id ? data.agent : a)));
      }
      setHistory(Array.isArray(data.history) ? data.history : []);
      setStatusMsg(`Saved draft revision ${data.agent?.draftRevision ?? ''}. Run a test before publishing.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function testDraft(sampleInput: string) {
    if (!selectedAgent) return;
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch(`/api/admin/agents/${encodeURIComponent(selectedAgent.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'test', sampleInput }),
      });
      const data = await res.json();
      if (data.agent) {
        setAgents(prev => prev.map(a => (a.id === data.agent.id ? data.agent : a)));
      }
      if (!res.ok) {
        setErrorMsg(data?.testSummary?.error || data?.error || 'Draft test failed.');
      } else {
        setStatusMsg(`Draft rev ${data.agent?.draftRevision} passed testing and is ready to publish.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Test request failed.');
    } finally {
      setBusy(false);
    }
  }

  async function publishAgent() {
    if (!selectedAgent) return;
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch(`/api/admin/agents/${encodeURIComponent(selectedAgent.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'publish' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Publish failed.');
      if (data.agent) {
        setAgents(prev => prev.map(a => (a.id === data.agent.id ? data.agent : a)));
      }
      setHistory(Array.isArray(data.history) ? data.history : []);
      setStatusMsg(`Published revision ${data.agent?.publishedRevision}. Live for users.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setBusy(false);
    }
  }

  async function togglePause() {
    if (!selectedAgent) return;
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    const nextStatus = selectedAgent.status === 'paused' ? 'live' : 'paused';
    try {
      const res = await fetch(`/api/admin/agents/${encodeURIComponent(selectedAgent.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Status update failed.');
      if (data.agent) {
        setAgents(prev => prev.map(a => (a.id === data.agent.id ? data.agent : a)));
      }
      setHistory(Array.isArray(data.history) ? data.history : []);
      setStatusMsg(nextStatus === 'paused' ? 'Agent paused.' : 'Agent resumed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusy(false);
    }
  }

  async function rollbackRevision(historyId: string) {
    if (!selectedAgent) return;
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch(`/api/admin/agents/${encodeURIComponent(selectedAgent.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'rollback', historyId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Rollback failed.');
      if (data.agent) {
        setAgents(prev => prev.map(a => (a.id === data.agent.id ? data.agent : a)));
      }
      setHistory(Array.isArray(data.history) ? data.history : []);
      setIsDirty(false);
      setStatusMsg(`Rolled back to revision ${data.agent?.publishedRevision}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setBusy(false);
    }
  }

  async function saveCatalog(next: AgentCatalog) {
    const res = await fetch('/api/admin/agents/catalog', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(next),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Could not save catalog.');
    if (data.catalog) setCatalog(data.catalog);
    setStatusMsg('Shared catalog updated. Live agent defaults were not changed.');
  }

  return (
    <section
      aria-labelledby="agent-management-title"
      className={standalone ? 'mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6' : 'min-w-0 space-y-4'}
    >
      {standalone && (
        <Link href="/admin" className="inline-block text-sm font-medium text-accent hover:underline">
          Back to admin
        </Link>
      )}

      {/* Compact Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl border border-violet-400/25 bg-violet-500/15 text-accent">
            <Bot className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h1 id="agent-management-title" className="text-lg font-semibold tracking-tight text-foreground">
              Agents
            </h1>
            <p className="text-xs text-muted-foreground">
              {mode === 'studio'
                ? `${agents.length} Image Studio ${agents.length === 1 ? 'agent' : 'agents'} · Draft → Test → Publish`
                : 'External ADK agents, routing, plans & activity'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {agentBackendUrl && (
            <div className="flex rounded-lg border border-border bg-muted/20 p-0.5 text-xs">
              <button
                type="button"
                aria-pressed={mode === 'studio'}
                onClick={() => setMode('studio')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  mode === 'studio' ? 'bg-violet-500/20 text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Image Studio
              </button>
              <button
                type="button"
                aria-pressed={mode === 'adk'}
                onClick={() => setMode('adk')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                  mode === 'adk' ? 'bg-violet-500/20 text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Layers className="size-3" aria-hidden="true" />
                ADK & Billing
              </button>
            </div>
          )}

          {mode === 'studio' && (
            <>
              <Button type="button" size="sm" variant="outline" onClick={() => { setCatalogTab('styles'); setCatalogOpen(true); }}>
                <BookOpen className="mr-1.5 size-3.5" aria-hidden="true" />
                Catalog
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={loading} onClick={() => void loadWorkspace()}>
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span className="sr-only">Refresh</span>
              </Button>
              <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
                Add agent
              </Button>
            </>
          )}
        </div>
      </header>

      {mode === 'adk' ? (
        <AdkWorkspacePanel token={token} />
      ) : (
        <>
          {warningMsg && (
            <div role="status" className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2 text-xs text-amber-200">
              {warningMsg}
            </div>
          )}

          {/* Master-Detail Layout */}
          <div className="grid min-w-0 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <aside className={`${mobileShowDetail ? 'hidden lg:block' : 'block'} space-y-2.5 rounded-2xl border border-border bg-card p-3`}>
              {agents.length > 1 && (
                <input
                  type="search"
                  aria-label="Filter agents"
                  placeholder="Filter agents..."
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs text-foreground placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              )}
              {loading ? (
                <p role="status" className="p-2 text-xs text-muted-foreground">Loading agents…</p>
              ) : filteredAgents.length === 0 ? (
                <p className="p-2 text-xs text-muted-foreground">No matching agents.</p>
              ) : (
                <div className="space-y-1.5" role="list">
                  {filteredAgents.map(item => {
                    const active = selectedAgent?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={active ? 'true' : undefined}
                        onClick={() => selectAgent(item.id)}
                        className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          active
                            ? 'border-violet-400/40 bg-violet-500/15'
                            : 'border-border bg-background/40 hover:bg-muted/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-foreground">{item.name}</span>
                          <span className={`shrink-0 text-[11px] font-medium capitalize ${statusDot[item.status]}`}>
                            {item.status}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {CAPABILITY_META[item.capability].label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            <div className={`${mobileShowDetail ? 'block' : 'hidden lg:block'} min-w-0`}>
              {selectedAgent ? (
                <AgentDetailWorkspace
                  key={`${selectedAgent.id}:${selectedAgent.draftRevision}:${selectedAgent.status}`}
                  agent={selectedAgent}
                  history={history}
                  catalog={catalog}
                  persisted={persisted}
                  busy={busy}
                  activeTab={activeTab}
                  errorMsg={errorMsg}
                  statusMsg={statusMsg}
                  onTabChange={setActiveTab}
                  onBackMobile={handleBackMobile}
                  onOpenCatalog={t => { setCatalogTab(t); setCatalogOpen(true); }}
                  onSaveDraft={saveDraft}
                  onTestDraft={testDraft}
                  onPublish={publishAgent}
                  onTogglePause={togglePause}
                  onRollback={rollbackRevision}
                  onDirtyChange={setIsDirty}
                />
              ) : (
                <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
                  Select an agent or click “Add agent” to create a draft.
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <AddAgentDialog
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        onCreate={createAgent}
      />

      <AgentCatalogDialog
        key={`${catalogOpen}:${catalogTab}`}
        isOpen={catalogOpen}
        initialTab={catalogTab}
        catalog={catalog}
        connectedProviders={connectedProviders}
        onClose={() => setCatalogOpen(false)}
        onSave={saveCatalog}
      />
    </section>
  );
}
