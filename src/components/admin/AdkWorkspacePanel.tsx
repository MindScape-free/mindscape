'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, Bot, GitBranch, Layers, RefreshCw } from 'lucide-react';
import { agentBackendUrl, agentRequest, adaptAgentStream } from '@/lib/agent-backend';
import { readChatStream } from '@/lib/stream-parser';
import { Button } from '@/components/ui/button';

type AdkAgent = { id: string; name: string; enabled: boolean; [key: string]: unknown };
type Mapping = {
  id: string;
  agent_id: string;
  target_type: string;
  target_id: string;
  priority: number;
  enabled: boolean;
  context: string;
  is_default: boolean;
  access: 'authenticated' | 'admin';
};

const initial = {
  name: '',
  description: '',
  instruction: '',
  model: '',
  credential_source: 'server',
  enabled: false,
  access: 'admin',
  timeout_seconds: 90,
  max_model_calls: 4,
  max_output_tokens: 2048,
  temperature: 0.3,
  output_format: 'text',
};

const field =
  'mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const panel = 'min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5';
const heading = 'text-base font-semibold tracking-tight text-foreground';
const sections = [
  { id: 'agents', title: 'Agents', Icon: Bot },
  { id: 'routing', title: 'Routing', Icon: GitBranch },
  { id: 'plans', title: 'Plans & billing', Icon: Layers },
  { id: 'activity', title: 'Activity', Icon: Activity },
] as const;
type Section = (typeof sections)[number]['id'];

function Inspector({ title, value, empty }: { title: string; value: unknown; empty: string }) {
  return (
    <div className={panel}>
      <h3 className={heading}>{title}</h3>
      {value == null || (Array.isArray(value) && value.length === 0) ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <details className="rounded-lg border border-white/10 bg-black/20 p-3">
          <summary className="cursor-pointer text-sm font-medium text-accent">View records</summary>
          <pre className="mt-3 max-h-72 overflow-auto text-xs text-zinc-300">{JSON.stringify(value, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}

export function AdkWorkspacePanel({ token }: { token: string }) {
  const [section, setSection] = useState<Section>('agents');
  const [loading, setLoading] = useState(Boolean(agentBackendUrl));
  const [agents, setAgents] = useState<AdkAgent[]>([]);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [catalog, setCatalog] = useState<unknown>(null);
  const [logs, setLogs] = useState<unknown>(null);
  const [selected, setSelected] = useState('');
  const [config, setConfig] = useState(JSON.stringify(initial, null, 2));
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState('home-chat');
  const [kind, setKind] = useState('chat');
  const [priority, setPriority] = useState('100');
  const [enabled, setEnabled] = useState(true);
  const [isDefault, setIsDefault] = useState(false);
  const [mappingAccess, setMappingAccess] = useState<'authenticated' | 'admin'>('authenticated');
  const [plans, setPlans] = useState<
    { id: string; name: string; enabled: boolean; is_default: boolean; monthly_executions: number; monthly_tokens: number }[]
  >([]);
  const [planId, setPlanId] = useState('');
  const [planName, setPlanName] = useState('');
  const [planExecutions, setPlanExecutions] = useState('');
  const [planTokens, setPlanTokens] = useState('');
  const [planEnabled, setPlanEnabled] = useState(false);
  const [planDefault, setPlanDefault] = useState(false);
  const [stripePrice, setStripePrice] = useState('');
  const [priceInterval, setPriceInterval] = useState('month');
  const [priceEnabled, setPriceEnabled] = useState(false);
  const [prices, setPrices] = useState<
    { id: string; plan_id: string; stripe_price_id: string; interval: string; enabled: boolean }[]
  >([]);
  const [subscriptions, setSubscriptions] = useState<unknown>(null);
  const [executions, setExecutions] = useState<unknown>(null);
  const [context, setContext] = useState('');
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!token || !agentBackendUrl || signal?.aborted) return;
    const paths = ['agents', 'mappings', 'catalog', 'logs', 'plans', 'executions', 'billing/prices', 'billing/subscriptions'];
    const results = await Promise.allSettled(
      paths.map(async path => (await agentRequest('/v1/admin/' + path, token, { signal })).json())
    );
    if (signal?.aborted) return;
    const val = <T,>(idx: number, fallback: T): T =>
      results[idx]?.status === 'fulfilled' ? (results[idx].value as T) : fallback;

    setAgents(val(0, []));
    setMappings(val(1, []));
    setCatalog(val(2, null));
    setLogs(val(3, null));
    setPlans(val(4, []));
    setExecutions(val(5, null));
    setPrices(val(6, []));
    setSubscriptions(val(7, null));

    const failedCount = results.filter(r => r.status === 'rejected').length;
    if (failedCount === results.length) {
      setError('Could not reach the ADK agent service.');
    } else if (failedCount > 0) {
      setError('Some ADK sections (logs or billing) could not be loaded.');
    } else {
      setError('');
    }
  }, [token]);

  useEffect(() => {
    if (!token || !agentBackendUrl) return;
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => refresh(controller.signal))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Unable to load ADK service.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refresh, token]);

  async function act(fn: (t: string) => Promise<void>) {
    if (!token || !agentBackendUrl || busy || loading) return;
    setBusy(true);
    setError('');
    try {
      await fn(token);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  if (!agentBackendUrl) {
    return (
      <div role="status" className={panel}>
        <h3 className={heading}>ADK agent service is not configured</h3>
        <p className="text-sm text-muted-foreground">
          Set NEXT_PUBLIC_AGENT_BACKEND_URL to manage external ADK agents, routing, plans, and billing. Built-in Image Studio works without it.
        </p>
      </div>
    );
  }

  const selectedAgent = agents.find(agent => agent.id === selected);
  const matchingAgents = agents.filter(agent => agent.name.toLowerCase().includes(search.trim().toLowerCase()));
  const openAgent = (agent: AdkAgent) => {
    setSelected(agent.id);
    const { id: _id, ...rest } = agent;
    setConfig(JSON.stringify(rest, null, 2));
  };
  const newAgent = () => {
    setSelected('');
    setConfig(JSON.stringify(initial, null, 2));
    setOutput('');
  };

  let draft: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(config);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) draft = parsed;
  } catch {
    /* Invalid JSON until user finishes editing */
  }

  function updateDraft(fieldName: string, value: string) {
    if (draft) setConfig(JSON.stringify({ ...draft, [fieldName]: value }, null, 2));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">External ADK Service: {agentBackendUrl}</p>
        <Button size="sm" variant="outline" disabled={busy || loading} onClick={() => void act(async () => {})}>
          <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
          Refresh ADK
        </Button>
      </div>

      {loading && <p role="status" className="text-sm text-muted-foreground">Loading ADK workspace…</p>}
      {error && <div role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>}

      <nav aria-label="ADK workspace" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-card p-1 sm:grid-cols-4">
        {sections.map(({ id, title, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={section === id}
            onClick={() => setSection(id)}
            className={`flex min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              section === id ? 'bg-violet-500/15 text-violet-100' : 'text-muted-foreground hover:bg-white/5 hover:text-foreground'
            }`}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {title}
          </button>
        ))}
      </nav>

      <fieldset disabled={busy || loading} className="m-0 min-w-0 border-0 p-0">
        {section === 'agents' && (
          <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)]">
            <section className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className={heading}>ADK library</h3>
                <Button size="sm" variant="outline" onClick={newAgent}>New agent</Button>
              </div>
              <input type="search" className={field} aria-label="Search ADK agents" placeholder="Search ADK agents" value={search} onChange={e => setSearch(e.target.value)} />
              {matchingAgents.length === 0 && !loading && (
                <p className="text-sm text-muted-foreground">{search.trim() ? 'No matching agents.' : 'No ADK agents yet.'}</p>
              )}
              <div className="grid gap-2">
                {matchingAgents.map(agent => (
                  <button
                    key={agent.id}
                    type="button"
                    aria-pressed={selected === agent.id}
                    onClick={() => openAgent(agent)}
                    className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected === agent.id ? 'border-violet-400/35 bg-violet-500/10' : 'border-white/10 hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate font-medium text-foreground">{agent.name}</span>
                    <span className={`shrink-0 text-xs ${agent.enabled ? 'text-emerald-300' : 'text-muted-foreground'}`}>
                      {agent.enabled ? 'Active' : 'Disabled'}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className={panel}>
              <h3 className={heading}>{selectedAgent?.name || 'New ADK agent'}</h3>
              {draft && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm">
                    ADK agent name
                    <input className={field} value={String(draft.name ?? '')} onChange={e => updateDraft('name', e.target.value)} />
                  </label>
                  <label className="block text-sm">
                    Model alias
                    <input className={field} value={String(draft.model ?? '')} onChange={e => updateDraft('model', e.target.value)} />
                  </label>
                  <label className="block text-sm sm:col-span-2">
                    Instructions
                    <textarea rows={3} className={field} value={String(draft.instruction ?? '')} onChange={e => updateDraft('instruction', e.target.value)} />
                  </label>
                </div>
              )}
              <details className="rounded-lg border border-white/10 bg-black/20 p-3">
                <summary className="cursor-pointer text-sm font-medium text-accent">Advanced configuration (JSON)</summary>
                <textarea aria-label="ADK agent configuration" className={field + ' font-mono'} rows={10} value={config} onChange={e => setConfig(e.target.value)} />
              </details>
              <details className="rounded-lg border border-white/10 bg-black/20 p-3">
                <summary className="cursor-pointer text-sm font-medium text-accent">Available model aliases</summary>
                <pre className="mt-3 max-h-48 overflow-auto text-xs text-zinc-300">{JSON.stringify(catalog, null, 2)}</pre>
              </details>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy || !draft}
                  onClick={() =>
                    void act(async t => {
                      const result = await agentRequest('/v1/admin/agents' + (selected ? '/' + selected : ''), t, {
                        method: selected ? 'PUT' : 'POST',
                        body: JSON.stringify(JSON.parse(config)),
                      });
                      setSelected((await result.json()).id);
                    })
                  }
                >
                  Save ADK agent
                </Button>
                <Button
                  disabled={!selected || busy}
                  variant="outline"
                  onClick={() =>
                    void act(async t => {
                      const saved = agents.find(a => a.id === selected);
                      if (!saved) return;
                      const { id: _id, ...rest } = saved;
                      const updated = { ...rest, enabled: !saved.enabled };
                      await agentRequest('/v1/admin/agents/' + selected, t, { method: 'PUT', body: JSON.stringify(updated) });
                      setConfig(JSON.stringify(updated, null, 2));
                    })
                  }
                >
                  {selectedAgent?.enabled ? 'Disable agent' : 'Enable agent'}
                </Button>
                <Button
                  disabled={!selected || busy}
                  variant="destructive"
                  onClick={() => {
                    if (window.confirm('Delete this ADK agent and its mappings?'))
                      void act(async t => {
                        await agentRequest('/v1/admin/agents/' + selected, t, { method: 'DELETE' });
                        setSelected('');
                        setConfig(JSON.stringify(initial, null, 2));
                      });
                  }}
                >
                  Delete agent
                </Button>
              </div>
              <div className="space-y-3 border-t border-white/10 pt-4">
                <h4 className={heading}>Test saved ADK agent</h4>
                <label className="block text-sm">
                  Test prompt
                  <textarea className={field} value={prompt} onChange={e => setPrompt(e.target.value)} />
                </label>
                <Button
                  disabled={!selected || busy || !prompt.trim()}
                  onClick={() =>
                    void act(async t => {
                      setOutput('');
                      const r = await agentRequest('/v1/admin/agents/' + selected + '/test', t, {
                        method: 'POST',
                        body: JSON.stringify({ input: prompt }),
                      });
                      if (!r.body) throw new Error('Missing test stream');
                      await readChatStream(adaptAgentStream(r.body), { onText: delta => setOutput(old => old + delta) });
                    })
                  }
                >
                  Test ADK agent
                </Button>
                <div aria-live="polite">
                  {output && <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-black/20 p-3 text-sm text-zinc-200">{output}</pre>}
                </div>
              </div>
            </section>
          </div>
        )}

        {section === 'routing' && (
          <section className={panel}>
            <h3 className={heading}>Feature routing</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                Agent
                <select
                  className={field}
                  value={selected}
                  onChange={e => {
                    const agent = agents.find(item => item.id === e.target.value);
                    if (agent) openAgent(agent);
                    else newAgent();
                  }}
                >
                  <option value="">Select an agent</option>
                  {agents.map(agent => (
                    <option key={agent.id} value={agent.id}>{agent.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                Target type
                <select className={field} value={kind} onChange={e => setKind(e.target.value)}>
                  {['screen', 'chat', 'feature', 'workflow'].map(k => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                Target identifier
                <input className={field} value={target} onChange={e => setTarget(e.target.value)} />
              </label>
              <label className="block text-sm">
                Priority
                <input type="number" className={field} value={priority} onChange={e => setPriority(e.target.value)} />
              </label>
              <label className="block text-sm">
                Mapping context
                <textarea className={field} value={context} onChange={e => setContext(e.target.value)} />
              </label>
              <label className="block text-sm">
                Mapping access
                <select className={field} value={mappingAccess} onChange={e => setMappingAccess(e.target.value as 'authenticated' | 'admin')}>
                  <option value="authenticated">Authenticated</option>
                  <option value="admin">Administrators</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Enabled
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} /> Explicit default
              </label>
            </div>
            <Button
              disabled={!selected || busy}
              onClick={() =>
                void act(async t => {
                  await agentRequest('/v1/admin/mappings', t, {
                    method: 'POST',
                    body: JSON.stringify({
                      agent_id: selected,
                      target_type: kind,
                      target_id: target,
                      priority: Number(priority),
                      enabled,
                      context,
                      is_default: isDefault,
                      access: mappingAccess,
                    }),
                  });
                })
              }
            >
              Save mapping
            </Button>
            {mappings.map(m => (
              <div key={m.id} className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-sm">
                <span className="flex-1">
                  {m.target_type}/{m.target_id} · {agents.find(a => a.id === m.agent_id)?.name} · {m.priority} · {m.enabled ? 'Enabled' : 'Disabled'}
                </span>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(async t => { await agentRequest('/v1/admin/mappings/' + m.id, t, { method: 'DELETE' }); })}>
                  Remove
                </Button>
              </div>
            ))}
          </section>
        )}

        {section === 'plans' && (
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <section className={panel}>
              <h3 className={heading}>Usage plans</h3>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setPlanId('');
                    setPlanName('');
                    setPlanExecutions('');
                    setPlanTokens('');
                    setPlanEnabled(false);
                    setPlanDefault(false);
                  }}
                >
                  New plan
                </Button>
                {plans.map(p => (
                  <Button
                    key={p.id}
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setPlanId(p.id);
                      setPlanName(p.name);
                      setPlanExecutions(String(p.monthly_executions));
                      setPlanTokens(String(p.monthly_tokens));
                      setPlanEnabled(p.enabled);
                      setPlanDefault(p.is_default);
                    }}
                  >
                    {p.name}
                    {p.is_default ? ' · Default' : ''}
                  </Button>
                ))}
              </div>
              <label className="block text-sm">
                Plan name
                <input className={field} value={planName} onChange={e => setPlanName(e.target.value)} />
              </label>
              <label className="block text-sm">
                Monthly executions
                <input type="number" min="0" className={field} value={planExecutions} onChange={e => setPlanExecutions(e.target.value)} />
              </label>
              <label className="block text-sm">
                Monthly tokens
                <input type="number" min="0" className={field} value={planTokens} onChange={e => setPlanTokens(e.target.value)} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={planEnabled} onChange={e => setPlanEnabled(e.target.checked)} /> Enabled
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={planDefault} onChange={e => setPlanDefault(e.target.checked)} /> Default plan
              </label>
              <Button
                disabled={busy || !planName.trim() || !planExecutions || !planTokens}
                onClick={() =>
                  void act(async t => {
                    const res = await agentRequest('/v1/admin/plans' + (planId ? '/' + planId : ''), t, {
                      method: planId ? 'PUT' : 'POST',
                      body: JSON.stringify({
                        name: planName,
                        enabled: planEnabled,
                        is_default: planDefault,
                        monthly_executions: Number(planExecutions),
                        monthly_tokens: Number(planTokens),
                      }),
                    });
                    setPlanId((await res.json()).id);
                  })
                }
              >
                Save plan
              </Button>
            </section>

            <section className={panel}>
              <h3 className={heading}>Paid prices and subscriptions</h3>
              <div className="flex flex-wrap gap-2">
                {prices.map(p => (
                  <Button
                    variant="outline"
                    size="sm"
                    key={p.id}
                    disabled={busy}
                    onClick={() => {
                      setPlanId(p.plan_id);
                      setStripePrice(p.stripe_price_id);
                      setPriceInterval(p.interval);
                      setPriceEnabled(p.enabled);
                    }}
                  >
                    {p.stripe_price_id} · {p.interval} · {p.enabled ? 'Enabled' : 'Disabled'}
                  </Button>
                ))}
              </div>
              <label className="block text-sm">
                Stripe price ID
                <input className={field} value={stripePrice} onChange={e => setStripePrice(e.target.value)} />
              </label>
              <label className="block text-sm">
                Interval
                <select className={field} value={priceInterval} onChange={e => setPriceInterval(e.target.value)}>
                  <option value="month">Monthly</option>
                  <option value="year">Annual</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={priceEnabled} onChange={e => setPriceEnabled(e.target.checked)} /> Enabled
              </label>
              <Button
                disabled={busy || !planId || !stripePrice}
                onClick={() =>
                  void act(async t => {
                    await agentRequest('/v1/admin/billing/prices', t, {
                      method: 'POST',
                      body: JSON.stringify({
                        plan_id: planId,
                        stripe_price_id: stripePrice,
                        interval: priceInterval,
                        enabled: priceEnabled,
                      }),
                    });
                  })
                }
              >
                Save verified price
              </Button>
              <details>
                <summary className="cursor-pointer text-sm text-accent">Recent subscription records</summary>
                <pre className="max-h-64 overflow-auto text-xs">{JSON.stringify(subscriptions, null, 2)}</pre>
              </details>
            </section>
          </div>
        )}

        {section === 'activity' && (
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <Inspector title="Recent executions" value={executions} empty="No execution records yet." />
            <Inspector title="Audit events" value={logs} empty="No audit events yet." />
          </div>
        )}
      </fieldset>
    </div>
  );
}
