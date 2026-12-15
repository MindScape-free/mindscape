'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { agentRequest, adaptAgentStream } from '@/lib/agent-backend';
import { readChatStream } from '@/lib/stream-parser';
import { Button } from '@/components/ui/button';
import { AgentCard } from '@/components/agents/agent-card';

type Agent = { id: string; name: string; enabled: boolean; [key: string]: unknown };
type Mapping = { id: string; agent_id: string; target_type: string; target_id: string; priority: number; enabled: boolean; context: string; is_default: boolean; access: 'authenticated' | 'admin' };
const initial = { name: '', description: '', instruction: '', model: '', credential_source: 'server', enabled: false, access: 'admin', timeout_seconds: 90, max_model_calls: 4, max_output_tokens: 2048, temperature: 0.3, output_format: 'text' };
const field = 'w-full rounded-md border bg-background p-2 text-sm';

export default function AgentManagement() {
  const { isAdmin, isUserLoading, session } = useAuth();
  const token = session?.access_token;
  const [agents, setAgents] = useState<Agent[]>([]);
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
  const [plans, setPlans] = useState<{id: string; name: string; enabled: boolean; is_default: boolean; monthly_executions: number; monthly_tokens: number}[]>([]);
  const [planId, setPlanId] = useState('');
  const [planName, setPlanName] = useState('');
  const [planExecutions, setPlanExecutions] = useState('');
  const [planTokens, setPlanTokens] = useState('');
  const [planEnabled, setPlanEnabled] = useState(false);
  const [planDefault, setPlanDefault] = useState(false);
  const [stripePrice, setStripePrice] = useState('');
  const [priceInterval, setPriceInterval] = useState('month');
  const [priceEnabled, setPriceEnabled] = useState(false);
  const [prices, setPrices] = useState<{id:string;plan_id:string;stripe_price_id:string;interval:string;enabled:boolean}[]>([]);
  const [subscriptions, setSubscriptions] = useState<unknown>(null);
  const [executions, setExecutions] = useState<unknown>(null);
  const [context, setContext] = useState('');
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (!token || !isAdmin) return;
    const paths = ['agents', 'mappings', 'catalog', 'logs', 'plans', 'executions', 'billing/prices', 'billing/subscriptions'];
    const [a, m, c, l, p, x, pr, su] = await Promise.all(paths.map(async path => (await agentRequest('/v1/admin/' + path, token)).json()));
    setAgents(a); setMappings(m); setCatalog(c); setLogs(l); setPlans(p); setExecutions(x); setPrices(pr); setSubscriptions(su);
  }, [token, isAdmin]);
  useEffect(() => {
    void refresh().catch(e => setError(String(e.message)));
  }, [refresh]);
  async function act(fn: (token: string) => Promise<void>) {
    if (!token || !isAdmin || busy) return;
    setBusy(true); setError('');
    try { await fn(token); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Request failed'); }
    finally { setBusy(false); }
  }
  if (isUserLoading) return <main className="p-6">Checking permissions…</main>;
  if (!isAdmin || !token) return <main className="p-6">Access restricted. <a href="/">Return home</a></main>;
  return <main className="mx-auto max-w-5xl space-y-6 p-6">
    <a href="/admin" className="text-sm underline">Back to admin</a>
    <h1 className="text-2xl font-bold">Agent Management</h1>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Agents</h2>
      <input className={field} aria-label="Search agents" placeholder="Search agents" value={search} onChange={e => setSearch(e.target.value)} />
      <Button disabled={busy} variant="outline" onClick={() => { setSelected(''); setConfig(JSON.stringify(initial, null, 2)); }}>New agent</Button>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {agents.filter(a => a.name.toLowerCase().includes(search.toLowerCase())).map(a =>
          <AgentCard key={a.id} agent={{id:a.id,name:a.name,description:typeof a.description==='string'?a.description:''}} status={a.enabled?'Active':'Disabled'} selected={selected===a.id} disabled={busy} onSelect={() => {
            setSelected(a.id); const { id: _id, ...rest } = a; setConfig(JSON.stringify(rest, null, 2));
          }}/>)}
      </div>
      <label className="block text-sm">Configuration (JSON)<textarea aria-label="Agent configuration" className={field + ' font-mono'} rows={20} value={config} onChange={e => setConfig(e.target.value)} /></label>
      <details><summary>Available model aliases</summary><pre className="overflow-auto text-xs">{JSON.stringify(catalog, null, 2)}</pre></details>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void act(async t => {
          const result = await agentRequest('/v1/admin/agents' + (selected ? '/' + selected : ''), t, { method: selected ? 'PUT' : 'POST', body: JSON.stringify(JSON.parse(config)) });
          setSelected((await result.json()).id);
        })}>Save agent</Button>
        <Button disabled={!selected || busy} variant="outline" onClick={() => void act(async t => {
          const saved = agents.find(a => a.id === selected); if (!saved) return;
          const { id: _id, ...rest } = saved;
          const updated = { ...rest, enabled: !saved.enabled };
          await agentRequest('/v1/admin/agents/' + selected, t, { method: 'PUT', body: JSON.stringify(updated) });
          setConfig(JSON.stringify(updated, null, 2));
        })}>Toggle activation</Button>
        <Button disabled={!selected || busy} variant="destructive" onClick={() => {
          if (window.confirm('Delete this agent and its mappings?')) void act(async t => {
            await agentRequest('/v1/admin/agents/' + selected, t, { method: 'DELETE' }); setSelected(''); setConfig(JSON.stringify(initial, null, 2));
          });
        }}>Delete agent</Button>
      </div>
      <label className="block text-sm">Test prompt<textarea className={field} value={prompt} onChange={e => setPrompt(e.target.value)} /></label>
      <Button disabled={!selected || busy || !prompt.trim()} onClick={() => void act(async t => {
        setOutput(''); const r = await agentRequest('/v1/admin/agents/' + selected + '/test', t, { method: 'POST', body: JSON.stringify({ input: prompt }) });
        if (!r.body) throw new Error('Missing test stream');
        await readChatStream(adaptAgentStream(r.body), { onText: delta => setOutput(old => old + delta) });
      })}>Test saved agent</Button>
      <pre aria-live="polite" className="whitespace-pre-wrap text-sm">{output}</pre>
    </section>
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">UI mappings</h2>
      <p className="text-sm text-muted-foreground">Select an agent above. Highest priority accessible agent is the default.</p>
      <label className="block text-sm">Target type<select className={field} value={kind} onChange={e => setKind(e.target.value)}>{['screen','chat','feature','workflow'].map(k => <option key={k}>{k}</option>)}</select></label>
      <label className="block text-sm">Target identifier<input className={field} value={target} onChange={e => setTarget(e.target.value)} /></label>
      <label className="block text-sm">Priority<input type="number" className={field} value={priority} onChange={e => setPriority(e.target.value)} /></label>
      <label className="block text-sm">Mapping context<textarea className={field} value={context} onChange={e => setContext(e.target.value)} /></label>
      <label><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Enabled</label>
      <label className="block"><input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} /> Explicit default</label>
      <label className="block text-sm">Mapping access<select className={field} value={mappingAccess} onChange={e => setMappingAccess(e.target.value as 'authenticated' | 'admin')}><option value="authenticated">Authenticated</option><option value="admin">Administrators</option></select></label>
      <Button disabled={!selected || busy} onClick={() => void act(async t => {
        await agentRequest('/v1/admin/mappings', t, { method: 'POST', body: JSON.stringify({ agent_id: selected, target_type: kind, target_id: target, priority: Number(priority), enabled, context, is_default: isDefault, access: mappingAccess }) });
      })}>Save mapping</Button>
      {mappings.map(m => <div key={m.id} className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm">
        <span className="flex-1">{m.target_type}/{m.target_id} · {agents.find(a => a.id === m.agent_id)?.name} · {m.priority} · {m.enabled ? 'Enabled' : 'Disabled'}</span>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => {setSelected(m.agent_id); const a = agents.find(a => a.id === m.agent_id); if (a) { const { id: _id, ...rest } = a; setConfig(JSON.stringify(rest, null, 2)); } setTarget(m.target_id); setKind(m.target_type); setPriority(String(m.priority)); setEnabled(m.enabled); setContext(m.context); setIsDefault(m.is_default); setMappingAccess(m.access);}}>Edit</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(async t => {await agentRequest('/v1/admin/mappings/' + m.id, t, { method: 'DELETE' });})}>Remove</Button>
      </div>)}
    </section>
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Usage plans</h2>
      <p className="text-sm text-muted-foreground">Define default monthly execution and token quotas. These are access plans, not paid subscriptions.</p>
      <Button variant="outline" disabled={busy} onClick={() => {setPlanId('');setPlanName('');setPlanExecutions('');setPlanTokens('');setPlanEnabled(false);setPlanDefault(false);}}>New plan</Button>
      {plans.map(p => <Button key={p.id} variant="outline" disabled={busy} onClick={() => {setPlanId(p.id);setPlanName(p.name);setPlanExecutions(String(p.monthly_executions));setPlanTokens(String(p.monthly_tokens));setPlanEnabled(p.enabled);setPlanDefault(p.is_default);}}>{p.name}{p.is_default ? ' · Default' : ''}</Button>)}
      <label className="block text-sm">Plan name<input className={field} value={planName} onChange={e => setPlanName(e.target.value)} /></label>
      <label className="block text-sm">Monthly executions<input type="number" min="0" className={field} value={planExecutions} onChange={e => setPlanExecutions(e.target.value)} /></label>
      <label className="block text-sm">Monthly tokens<input type="number" min="0" className={field} value={planTokens} onChange={e => setPlanTokens(e.target.value)} /></label>
      <label className="block"><input type="checkbox" checked={planEnabled} onChange={e => setPlanEnabled(e.target.checked)} /> Enabled</label>
      <label className="block"><input type="checkbox" checked={planDefault} onChange={e => setPlanDefault(e.target.checked)} /> Default plan</label>
      <Button disabled={busy || !planName.trim() || !planExecutions || !planTokens} onClick={() => void act(async t => {
        const res=await agentRequest('/v1/admin/plans'+(planId?'/'+planId:''),t,{method:planId?'PUT':'POST',body:JSON.stringify({name:planName,enabled:planEnabled,is_default:planDefault,monthly_executions:Number(planExecutions),monthly_tokens:Number(planTokens)})});
        setPlanId((await res.json()).id);
      })}>Save plan</Button>
    </section>
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Paid prices and subscriptions</h2>
      <p className="text-sm text-muted-foreground">Select a usage plan above, then attach a recurring Stripe price created in Stripe. The backend validates the actual price and billing interval.</p>
      {prices.map(p=><Button variant="outline" key={p.id} disabled={busy} onClick={()=>{setPlanId(p.plan_id);setStripePrice(p.stripe_price_id);setPriceInterval(p.interval);setPriceEnabled(p.enabled);}}>{p.stripe_price_id} · {p.interval} · {p.enabled?'Enabled':'Disabled'}</Button>)}
      <label className="block text-sm">Stripe price ID<input className={field} value={stripePrice} onChange={e=>setStripePrice(e.target.value)}/></label>
      <label className="block text-sm">Interval<select className={field} value={priceInterval} onChange={e=>setPriceInterval(e.target.value)}><option value="month">Monthly</option><option value="year">Annual</option></select></label>
      <label className="block"><input type="checkbox" checked={priceEnabled} onChange={e=>setPriceEnabled(e.target.checked)}/> Enabled</label>
      <Button disabled={busy||!planId||!stripePrice} onClick={()=>void act(async t=>{await agentRequest('/v1/admin/billing/prices',t,{method:'POST',body:JSON.stringify({plan_id:planId,stripe_price_id:stripePrice,interval:priceInterval,enabled:priceEnabled})});})}>Save verified price</Button>
      <details><summary>Recent subscription records</summary><pre className="max-h-64 overflow-auto text-xs">{JSON.stringify(subscriptions,null,2)}</pre></details>
    </section>
    <section className="space-y-2 rounded-xl border p-4"><h2 className="font-semibold">Recent executions</h2><pre className="max-h-96 overflow-auto text-xs">{JSON.stringify(executions,null,2)}</pre></section>
    <section className="space-y-2 rounded-xl border p-4"><h2 className="font-semibold">Recent audit events</h2><Button disabled={busy} variant="outline" onClick={() => void act(async () => {})}>Refresh</Button><pre className="max-h-96 overflow-auto text-xs">{JSON.stringify(logs, null, 2)}</pre></section>
  </main>;
}
