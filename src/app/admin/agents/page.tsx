'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bot, Cpu, Pencil, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { AgentIcon, AGENT_ICON_CHOICES } from '@/components/agents/agent-icon';
import { hasAgentIcon, isValidAgentIcon } from '@/lib/agent-icons';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import {
  AGENT_AUTO_CATEGORIES,
  AGENT_PROVIDERS,
  readAgentCategories,
  type AgentModelCatalog,
  type AgentProvider,
  type AgentRecord,
  type AutoAgentCategory,
} from '@/types/agents';

const CATEGORY_NAMES: Record<AutoAgentCategory, string> = { chat: 'Chat', mindmap: 'Map Builder' };
const PROVIDER_NAMES: Record<AgentProvider, string> = { openrouter: 'OpenRouter', pollinations: 'Pollinations' };
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const getAgentJobs = (agent: AgentRecord) => readAgentCategories(agent.category, agent.categories ?? agent.metadata?.categories);
const isEditable = (agent: AgentRecord) => getAgentJobs(agent).length > 0;

type AgentDraft = {
  name: string;
  icon: string;
  description: string;
  temperature: number | null;
  category: AutoAgentCategory;
  categories: AutoAgentCategory[];
  provider: AgentProvider;
  systemPrompt: string;
  isActive: boolean;
};

function createDraft(agent?: AgentRecord): AgentDraft {
  const existingJobs = agent ? getAgentJobs(agent) : [];
  const categories: AutoAgentCategory[] = existingJobs.length ? existingJobs : ['chat'];
  return {
    name: agent?.name ?? '',
    icon: agent?.icon ?? '',
    description: agent?.description ?? '',
    temperature: agent?.temperature ?? null,
    category: categories[0],
    categories,
    provider: agent?.provider ?? 'pollinations',
    systemPrompt: agent?.systemPrompt ?? '',
    isActive: Boolean(agent?.isActive),
  };
}

function AgentEditor({ agent, opener, token, close, onSaved }: {
  agent?: AgentRecord;
  opener: HTMLButtonElement;
  token: string;
  close: () => void;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(() => createDraft(agent));
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const iconTrigger = useRef<HTMLInputElement>(null);
  const validIcon = isValidAgentIcon(draft.icon) || Boolean(agent?.icon?.trim() === draft.icon.trim() && hasAgentIcon(agent?.icon));
  const invalidIcon = Boolean(draft.icon.trim() && !validIcon);
  const [aiOpen, setAiOpen] = useState(false);
  const [brief, setBrief] = useState('');
  const [running, setRunning] = useState(false);
  const [aiError, setAiError] = useState('');
  const [suggestion, setSuggestion] = useState<Pick<AgentDraft, 'name' | 'systemPrompt' | 'description'>>();
  const aiRequest = useRef<AbortController | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ key: string; catalog: AgentModelCatalog }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { category } = draft;
  const [provider, setDraftingProvider] = useState<AgentProvider | ''>('');
  const key = provider + ':' + category + ':' + refresh;
  const catalog = result?.key === key ? result.catalog : undefined;
  const checking = !!provider && !catalog;
  const eligible = Boolean(catalog && !catalog.error && (catalog.nativeAuto || catalog.models.length));

  useEffect(() => {
    if (!provider) return;
    const request = new AbortController();
    const query = new URLSearchParams({ provider, category });
    if (refresh) query.set('refresh', '1');
    const timeout = window.setTimeout(() => {
      request.abort();
      setResult({ key, catalog: { models: [], nativeAuto: false, fetchedAt: null, error: 'Model discovery timed out. Try Refresh.' } });
    }, 15_000);
    void fetch('/api/admin/agents/provider-catalog?' + query, {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store',
      signal: request.signal,
    })
      .then(async response => {
        const payload = await response.json() as AgentModelCatalog;
        if (!response.ok || !Array.isArray(payload.models)) {
          throw new Error(payload.error || 'Could not check the provider.');
        }
        if (!request.signal.aborted) setResult({ key, catalog: payload });
      })
      .catch((err: unknown) => {
        if (!request.signal.aborted) {
          setResult({ key, catalog: { models: [], nativeAuto: false, fetchedAt: null, error: err instanceof Error ? err.message : 'Could not check the provider.' } });
        }
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      window.clearTimeout(timeout);
      request.abort();
    };
  }, [provider, category, key, refresh, token]);

  useEffect(() => () => aiRequest.current?.abort(), []);

  function resetSuggestion() {
    aiRequest.current?.abort();
    setRunning(false);
    setAiError('');
    setSuggestion(undefined);
  }

  async function generate() {
    if (!provider || !eligible || !brief.trim() || running) return;
    resetSuggestion();
    const request = new AbortController();
    const timeout = AbortSignal.timeout(45_000);
    aiRequest.current = request;
    setRunning(true);
    try {
      const response = await fetch('/api/admin/agents/draft', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        signal: AbortSignal.any([request.signal, timeout]),
        body: JSON.stringify({ category, provider, brief: brief.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.draft) throw new Error(payload.error || 'Could not generate a draft.');
      const { name, systemPrompt, description } = payload.draft;
      if (typeof name !== 'string' || typeof systemPrompt !== 'string' || typeof description !== 'string') throw new Error('The suggestion was incomplete.');
      if (!request.signal.aborted) setSuggestion({ name, systemPrompt, description });
    } catch (err) {
      if (!request.signal.aborted) setAiError(timeout.aborted ? 'Generation timed out. Your brief is still here.' : err instanceof Error ? err.message : 'Could not generate a draft.');
    } finally {
      if (!request.signal.aborted) setRunning(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim() || !validIcon || !draft.categories.length) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(agent ? '/api/admin/agents/' + encodeURIComponent(agent.id) : '/api/admin/agents', {
        method: agent ? 'PATCH' : 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draft,
          category: draft.categories[0],
          categories: draft.categories,
          icon: agent?.icon === draft.icon ? undefined : draft.icon,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Could not save Agent.');
      }
      await onSaved();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Agent.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open onOpenChange={open => { if (!open && !saving) close(); }}>
      <SheetContent side="right" onEscapeKeyDown={event => { if (iconPickerOpen) { event.preventDefault(); setIconPickerOpen(false); iconTrigger.current?.focus(); } }} onCloseAutoFocus={event => { event.preventDefault(); opener.focus(); }} className="flex h-dvh w-full flex-col gap-0 overflow-hidden rounded-none bg-background p-0 sm:max-w-[480px] motion-reduce:animate-none">
        <div className="flex min-h-0 flex-1 flex-col">
          <header className="shrink-0 space-y-4 border-b border-border bg-card px-5 pb-4 pt-5 sm:px-6">
            <div className="space-y-1 pr-8">
              <SheetTitle>{agent ? 'Edit Agent' : 'Add Agent'}</SheetTitle>
              <SheetDescription>Choose what your agent does and how it teaches.</SheetDescription>
            </div>
          </header>
          <form id="agent-form" onSubmit={submit} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="space-y-2">
              <Label htmlFor="agent-name">Agent name <span aria-hidden="true">*</span></Label>
              <Input id="agent-name" autoComplete="off" required maxLength={120} placeholder="e.g. Biology Tutor" value={draft.name} disabled={saving} onChange={e => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-icon">Icon <span aria-hidden="true">*</span></Label>
              <div className="relative">
                {validIcon && <AgentIcon icon={draft.icon} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />}
                <Input id="agent-icon" ref={iconTrigger} autoComplete="off" spellCheck={false} required maxLength={80} placeholder="e.g. 📚 or BT" value={draft.icon} disabled={saving} aria-invalid={invalidIcon || undefined} aria-describedby="agent-icon-hint" className={validIcon ? 'pr-9' : undefined} onChange={e => setDraft({ ...draft, icon: e.target.value })} />
              </div>
              <p id="agent-icon-hint" className={invalidIcon ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{invalidIcon ? 'Enter one emoji or a short text icon, not a link or image.' : 'Paste an emoji, a symbol, or up to three letters or numbers.'}</p>
              <Button type="button" variant="ghost" size="sm" className="h-7 px-1" aria-expanded={iconPickerOpen} aria-controls={iconPickerOpen ? 'agent-icon-choices' : undefined} disabled={saving} onClick={() => setIconPickerOpen(open => !open)}>
                {iconPickerOpen ? 'Hide suggestions' : 'Suggested icons'}
              </Button>
            </div>
            {iconPickerOpen && (
              <fieldset id="agent-icon-choices" className="rounded-lg border border-border bg-card px-3 pb-3 pt-1">
                <legend className="px-1.5 text-xs font-medium">Choose an icon</legend>
                <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
                  {AGENT_ICON_CHOICES.map(({ id, label }) => (
                    <Button key={id} type="button" variant={draft.icon === id ? 'secondary' : 'ghost'} size="icon" aria-label={label} title={label} aria-pressed={draft.icon === id} className="mx-auto" onClick={() => {
                      setDraft({ ...draft, icon: id }); setIconPickerOpen(false); iconTrigger.current?.focus();
                    }}>
                      <AgentIcon icon={id} className="size-4" />
                    </Button>
                  ))}
                </div>
              </fieldset>
            )}
            <fieldset className="space-y-2" disabled={saving}>
              <legend className="text-sm font-medium leading-none">Jobs <span aria-hidden="true">*</span></legend>
              <div className="grid grid-cols-2 gap-2">
                {AGENT_AUTO_CATEGORIES.map(item => {
                  const selected = draft.categories.includes(item);
                  const isOnlySelected = selected && draft.categories.length === 1;
                  return (
                    <label
                      key={item}
                      className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm transition-colors ${
                        selected
                          ? 'border-primary/60 bg-primary/10 text-foreground'
                          : 'border-input bg-background text-muted-foreground hover:bg-muted/40'
                      } ${saving ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="checkbox"
                        className="size-4 rounded border-input accent-primary"
                        checked={selected}
                        disabled={saving || isOnlySelected}
                        onChange={e => {
                          resetSuggestion();
                          setResult(undefined);
                          setDraft(current => {
                            const next = e.target.checked
                              ? [...new Set([...current.categories, item])]
                              : current.categories.filter(entry => entry !== item);
                            if (!next.length) return current;
                            return { ...current, categories: next, category: next[0] };
                          });
                        }}
                      />
                      <span className="font-medium">{CATEGORY_NAMES[item]}</span>
                    </label>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">Select one or more places where this persona can be used.</p>
            </fieldset>

            <div className="space-y-2 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="agent-style">Persona instructions</Label>
                {!agent && <Button type="button" variant="ghost" size="sm" aria-expanded={aiOpen} aria-controls={aiOpen ? 'agent-ai-draft' : undefined} disabled={saving} onClick={() => setAiOpen(open => !open)}>
                  <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" /> {aiOpen ? 'Hide AI drafting' : 'Draft with AI'}
                </Button>}
              </div>
              <Textarea id="agent-style" rows={4} maxLength={8000} placeholder="e.g. Explain in plain language and use short examples." disabled={saving} value={draft.systemPrompt} onChange={e => setDraft({ ...draft, systemPrompt: e.target.value })} />
              {aiOpen && !agent && (
                <div id="agent-ai-draft" className="space-y-3 rounded-lg border border-border bg-card p-4">
                  <div className="space-y-2">
                    <Label htmlFor="agent-provider">Drafting provider</Label>
                    <select id="agent-provider" className={selectClass} disabled={saving} value={provider} onChange={e => { resetSuggestion(); setResult(undefined); setDraftingProvider(e.target.value as AgentProvider | ''); }}>
                      <option value="">Select a provider</option>
                      {AGENT_PROVIDERS.map(item => <option key={item} value={item}>{PROVIDER_NAMES[item]}</option>)}
                    </select>
                  </div>
                  {provider && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <p role="status">{checking ? 'Checking the connection.' : catalog?.error || (eligible ? 'Ready to draft.' : 'No eligible drafting model. You can still write the instructions yourself.')}</p>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setRefresh(value => value + 1)} disabled={checking || saving}>
                        <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" /> Refresh
                      </Button>
                    </div>
                  )}
                  <Label htmlFor="agent-brief">What should this agent do?</Label>
                  <Textarea id="agent-brief" rows={3} maxLength={1000} placeholder="e.g. Help beginners understand biology through everyday examples." value={brief} aria-describedby="agent-brief-hint" onChange={e => { resetSuggestion(); setBrief(e.target.value); }} />
                  <p id="agent-brief-hint" className="text-xs text-muted-foreground">
                    {provider === 'pollinations' ? 'Uses eligible Quest Pollen only.' : provider === 'openrouter' ? 'Uses an eligible zero-cost OpenRouter model.' : 'Choose a provider first.'}
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => void generate()} disabled={!eligible || !brief.trim() || running}>
                    {running ? 'Generating…' : 'Generate draft'}
                  </Button>
                  {running && <p className="text-xs text-muted-foreground" role="status">Creating a suggestion. Nothing will be saved.</p>}
                  {aiError && <p role="alert" className="text-sm text-destructive">{aiError}</p>}
                  {suggestion && (
                    <div className="space-y-2 rounded-lg border border-border bg-muted/25 p-3">
                      <p className="text-sm font-medium" role="status">Suggestion ready</p>
                      <p className="text-xs text-muted-foreground">Using this suggestion replaces your name, persona and description. The job, icon and temperature stay the same.</p>
                      <p className="break-words text-sm">{suggestion.name}</p>
                      <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-xs text-muted-foreground">{suggestion.systemPrompt}</p>
                      {suggestion.description && <p className="break-words text-xs text-muted-foreground">{suggestion.description}</p>}
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" onClick={() => { setDraft(current => ({ ...current, ...suggestion })); setSuggestion(undefined); setAiOpen(false); }}>Use suggestion</Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setSuggestion(undefined)}>Keep my edits</Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <details className="space-y-4 rounded-lg border border-border px-3 py-2.5 text-sm">
              <summary className="cursor-pointer rounded-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring">Optional settings</summary>
              <div className="space-y-2">
                <Label htmlFor="agent-description">Description</Label>
                <Input id="agent-description" maxLength={600} value={draft.description} disabled={saving} placeholder="A short note about this agent" onChange={e => setDraft({ ...draft, description: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="agent-temperature-mode">Temperature</Label>
                <select id="agent-temperature-mode" className={selectClass} disabled={saving} aria-describedby="agent-temperature-hint" value={draft.temperature === null ? 'auto' : 'custom'} onChange={e => setDraft({ ...draft, temperature: e.target.value === 'auto' ? null : 0.5 })}>
                  <option value="auto">Auto</option>
                  <option value="custom">Custom</option>
                </select>
                <p id="agent-temperature-hint" className="text-xs text-muted-foreground">Auto uses the model’s default. Lower values are more consistent; higher values vary more.</p>
                {draft.temperature !== null && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="agent-temperature">Custom temperature</Label>
                      <output htmlFor="agent-temperature" className="tabular-nums text-muted-foreground">{draft.temperature.toFixed(1)}</output>
                    </div>
                    <input id="agent-temperature" type="range" min={0} max={1} step={0.1} value={draft.temperature} disabled={saving} onChange={e => setDraft({ ...draft, temperature: e.currentTarget.valueAsNumber })} className="block w-full accent-primary" />
                    <div aria-hidden="true" className="flex justify-between text-xs text-muted-foreground"><span>0.0</span><span>1.0</span></div>
                  </div>
                )}
              </div>
            </details>
          </form>
          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
            <Button type="button" variant="outline" onClick={close} disabled={saving}>Cancel</Button>
            <Button type="submit" form="agent-form" disabled={saving || !draft.name.trim() || !validIcon}>
              {saving ? 'Saving…' : draft.isActive ? 'Save changes' : 'Save draft'}
            </Button>
          </footer>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function AdminAgentsPage() {
  const { session, isUserLoading } = useAuth();
  const token = session?.access_token;
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [query, setQuery] = useState('');
  const [job, setJob] = useState<AutoAgentCategory | ''>('');
  const search = query.trim().toLocaleLowerCase();
  const visibleAgents = agents.filter(agent => (!job || getAgentJobs(agent).includes(job)) && (!search || [agent.name, agent.description].some(value => value?.toLocaleLowerCase().includes(search))));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingAgent, setPendingAgent] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ agent?: AgentRecord; opener: HTMLButtonElement } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/agents', { cache: 'no-store', signal, headers: { Authorization: 'Bearer ' + token } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load Agents.');
      if (!signal?.aborted) setAgents(Array.isArray(data.agents) ? data.agents : []);
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : 'Could not load Agents.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const request = new AbortController();
    queueMicrotask(() => { if (!request.signal.aborted) void load(request.signal); });
    return () => request.abort();
  }, [load]);

  async function setVisibility(agent: AgentRecord) {
    if (!token || pendingAgent) return;
    setPendingAgent(agent.id);
    setError(null);
    try {
      const response = await fetch('/api/admin/agents/' + encodeURIComponent(agent.id), {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !agent.isActive }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.agent) throw new Error(payload.error || 'Could not update Agent availability.');
      setAgents(current => current.map(item => item.id === agent.id ? payload.agent : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update Agent availability.');
    } finally {
      setPendingAgent(null);
    }
  }

  async function removeAgent(agent: AgentRecord) {
    if (!token || pendingAgent) return;
    if (!window.confirm(`Remove "${agent.name || 'Unnamed agent'}" permanently? This cannot be undone.`)) return;
    setPendingAgent(agent.id);
    setError(null);
    try {
      const response = await fetch('/api/admin/agents/' + encodeURIComponent(agent.id), {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + token },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Could not remove Agent.');
      setAgents(current => current.filter(item => item.id !== agent.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove Agent.');
    } finally {
      setPendingAgent(null);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Admin</Link>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-semibold"><Bot className="size-6" /> Agents</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage agent personas and provider connections.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href="/admin/models"><Cpu className="mr-2 size-4" /> Legacy models</Link></Button>
          <Button type="button" variant="outline" onClick={() => void load()} disabled={!token || loading}><RefreshCw className="mr-2 size-4" /> Refresh</Button>
          <Button type="button" onClick={event => setEditor({ opener: event.currentTarget })} disabled={!token}><Plus className="mr-2 size-4" /> Add Agent</Button>
        </div>
      </header>
      {error && <p className="rounded-md border border-destructive/30 p-3 text-sm text-destructive" role="alert">{error}</p>}
      {token && !!agents.length && (
        <div className="grid gap-3 rounded-xl border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-center">
          <Input type="search" aria-label="Search agents" placeholder="Search agents" value={query} onChange={event => setQuery(event.target.value)} />
          <select className={selectClass} aria-label="Filter by job" value={job} onChange={event => setJob(event.target.value as AutoAgentCategory | '')}>
            <option value="">All jobs</option>
            {AGENT_AUTO_CATEGORIES.map(category => <option key={category} value={category}>{CATEGORY_NAMES[category]}</option>)}
          </select>
          <p className="px-1 text-xs text-muted-foreground" aria-live="polite">{visibleAgents.length} of {agents.length} agents</p>
        </div>
      )}
      {isUserLoading || (token && loading) ? <p className="text-sm text-muted-foreground" role="status">Loading Agents…</p>
        : !token ? <p className="text-sm text-muted-foreground">Sign in as an admin to manage Agents.</p>
        : !agents.length ? <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No Agents configured.</p>
        : !visibleAgents.length ? <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No agents match your filters.</p>
        : <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {visibleAgents.map(agent => {
            const editable = isEditable(agent);
            const active = agent.isActive;
            const needsIcon = !hasAgentIcon(agent.icon);
            return (
              <article key={agent.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 p-4 md:grid-cols-[minmax(0,1.8fr)_minmax(5rem,.75fr)_minmax(6rem,1fr)_auto_auto] md:items-center">
                <div className="col-start-1 flex min-w-0 items-center gap-3">
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-muted">
                    <AgentIcon icon={agent.icon} className="size-4 text-foreground" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="break-words text-sm font-semibold">{agent.name || 'Unnamed agent'}</h2>
                    {agent.description && <p className="line-clamp-1 text-xs text-muted-foreground">{agent.description}</p>}
                  </div>
                </div>
                <p className="col-start-1 row-start-2 truncate pl-12 text-xs text-muted-foreground md:col-start-2 md:row-start-1 md:pl-0">{editable ? getAgentJobs(agent).map(item => CATEGORY_NAMES[item]).join(' · ') : agent.category === 'image' ? 'Image Studio' : agent.category}</p>
                <p className="col-start-1 row-start-3 truncate pl-12 text-xs text-muted-foreground md:col-start-3 md:row-start-1 md:pl-0">{editable ? 'Personal key + Quest backup' : agent.model?.name || 'Legacy routing'}</p>
                <span className={active ? 'col-start-2 row-start-1 justify-self-end rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700 dark:text-emerald-300 md:col-start-4' : 'col-start-2 row-start-1 justify-self-end rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground md:col-start-4'}>{active ? 'Active' : 'Draft'}</span>
                {editable ? (
                  <div className="col-start-2 row-span-2 row-start-2 flex flex-col items-end justify-end gap-1 md:col-start-5 md:row-span-1 md:row-start-1 md:flex-row md:items-center">
                    <Button type="button" variant="ghost" size="sm" title={'Edit ' + agent.name} onClick={event => setEditor({ agent, opener: event.currentTarget })} disabled={Boolean(pendingAgent)}><Pencil className="mr-1 size-3.5" aria-hidden="true" /> Edit</Button>
                    <Button type="button" variant="outline" size="sm" disabled={Boolean(pendingAgent)} onClick={event => {
                      if (!agent.isActive && needsIcon) setEditor({ agent, opener: event.currentTarget });
                      else void setVisibility(agent);
                    }} title={!agent.isActive && needsIcon ? 'Choose an icon before activation' : undefined}>{pendingAgent === agent.id ? 'Updating.' : agent.isActive ? 'Deactivate' : 'Activate'}</Button>
                    <Button type="button" variant="ghost" size="icon" className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive" title={'Remove ' + agent.name} aria-label={'Remove ' + agent.name} disabled={Boolean(pendingAgent)} onClick={() => void removeAgent(agent)}>
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ) : <span className="col-start-2 row-start-2 justify-self-end text-xs text-muted-foreground md:col-start-5 md:row-start-1">Legacy</span>}
              </article>
            );
          })}
        </div>}
      {editor && token && <AgentEditor agent={editor.agent} opener={editor.opener} token={token} close={() => setEditor(null)} onSaved={load} />}
    </main>
  );
}
