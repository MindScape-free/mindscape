'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { agentRequest, adaptAgentStream } from '@/lib/agent-backend';
import { readChatStream } from '@/lib/stream-parser';
import { Button } from '@/components/ui/button';

type Agent = { id: string; name: string; enabled: boolean; [key: string]: unknown };
type Mapping = { id: string; agent_id: string; target_type: string; target_id: string; priority: number; enabled: boolean; context: string };
const initial = { name: '', description: '', instruction: '', model: '', credential_source: 'server', tools: [], skills: [], mcp: [], sub_agents: [], enabled: false, access: 'admin', timeout_seconds: 90, max_model_calls: 4, max_output_tokens: 2048, temperature: 0.3, output_format: 'text' };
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
  const [context, setContext] = useState('');
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (!token || !isAdmin) return;
    const paths = ['agents', 'mappings', 'catalog', 'logs'];
    const [a, m, c, l] = await Promise.all(paths.map(async path => (await agentRequest('/v1/admin/' + path, token)).json()));
    setAgents(a); setMappings(m); setCatalog(c); setLogs(l);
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
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} variant="outline" onClick={() => { setSelected(''); setConfig(JSON.stringify(initial, null, 2)); }}>New agent</Button>
        {agents.filter(a => a.name.toLowerCase().includes(search.toLowerCase())).map(a =>
          <Button key={a.id} disabled={busy} variant={selected === a.id ? 'default' : 'outline'} onClick={() => {
            setSelected(a.id); const { id: _id, ...rest } = a; setConfig(JSON.stringify(rest, null, 2));
          }}>{a.name} · {a.enabled ? 'Active' : 'Disabled'}</Button>)}
      </div>
      <label className="block text-sm">Configuration (JSON)<textarea aria-label="Agent configuration" className={field + ' font-mono'} rows={20} value={config} onChange={e => setConfig(e.target.value)} /></label>
      <details><summary>Available model, tool, skill and MCP aliases</summary><pre className="overflow-auto text-xs">{JSON.stringify(catalog, null, 2)}</pre></details>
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
      <label className="block text-sm">Target type<select className={field} value={kind} onChange={e => setKind(e.target.value)}>{['screen','chat','feature'].map(k => <option key={k}>{k}</option>)}</select></label>
      <label className="block text-sm">Target identifier<input className={field} value={target} onChange={e => setTarget(e.target.value)} /></label>
      <label className="block text-sm">Priority<input type="number" className={field} value={priority} onChange={e => setPriority(e.target.value)} /></label>
      <label className="block text-sm">Mapping context<textarea className={field} value={context} onChange={e => setContext(e.target.value)} /></label>
      <label><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Enabled</label>
      <Button disabled={!selected || busy} onClick={() => void act(async t => {
        await agentRequest('/v1/admin/mappings', t, { method: 'POST', body: JSON.stringify({ agent_id: selected, target_type: kind, target_id: target, priority: Number(priority), enabled, context }) });
      })}>Save mapping</Button>
      {mappings.map(m => <div key={m.id} className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm">
        <span className="flex-1">{m.target_type}/{m.target_id} · {agents.find(a => a.id === m.agent_id)?.name} · {m.priority} · {m.enabled ? 'Enabled' : 'Disabled'}</span>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => {setSelected(m.agent_id); const a = agents.find(a => a.id === m.agent_id); if (a) { const { id: _id, ...rest } = a; setConfig(JSON.stringify(rest, null, 2)); } setTarget(m.target_id); setKind(m.target_type); setPriority(String(m.priority)); setEnabled(m.enabled); setContext(m.context);}}>Edit</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(async t => {await agentRequest('/v1/admin/mappings/' + m.id, t, { method: 'DELETE' });})}>Remove</Button>
      </div>)}
    </section>
    <section className="space-y-2 rounded-xl border p-4"><h2 className="font-semibold">Recent audit events</h2><Button disabled={busy} variant="outline" onClick={() => void act(async () => {})}>Refresh</Button><pre className="max-h-96 overflow-auto text-xs">{JSON.stringify(logs, null, 2)}</pre></section>
  </main>;
}
