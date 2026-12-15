'use client';

import {useEffect, useState} from 'react';
import Link from 'next/link';
import {Bot, Search, RefreshCw} from 'lucide-react';
import {useAuth} from '@/lib/auth-context';
import {agentBackendUrl, agentChatEnabled, discoverAgents, type AgentDiscovery} from '@/lib/agent-backend';
import {AgentCard} from '@/components/agents/agent-card';
import {Button} from '@/components/ui/button';

const surfaces = [
  {id:'home-chat', name:'Home chat', type:'chat'},
  {id:'canvas-chat', name:'Canvas chat', type:'chat'},
  {id:'main-chat', name:'Main chat', type:'chat'},
  {id:'generate-mind-map', name:'Mind map generation', type:'feature'},
  {id:'generate-quiz', name:'Quiz generation', type:'feature'},
] as const;
export default function AgentsPage() {
  const {session, isUserLoading} = useAuth();
  const token = session?.access_token;
  const [surface,setSurface] = useState<typeof surfaces[number]>(surfaces[0]);
  const [search,setSearch] = useState('');
  const [revision,setRevision] = useState(0);
  const [result,setResult] = useState<{key:string;data?:AgentDiscovery;error?:string} | null>(null);
  const key = (session?.user.id || '') + ':' + surface.id + ':' + revision;
  useEffect(()=>{
    if (!token || !agentBackendUrl) return;
    const controller = new AbortController();
    void discoverAgents(surface.type,surface.id,token,controller.signal).then(data=>{
      if(!controller.signal.aborted)setResult({key,data});
    }).catch(()=>{
      if(!controller.signal.aborted)setResult({key,error:'Unable to load agents. Please retry.'});
    });
    return ()=>controller.abort();
  },[surface,key,token]);
  const current = result?.key === key ? result : null;
  const agents = (current?.data?.agents || []).filter(a=>(a.name+' '+a.description).toLowerCase().includes(search.toLowerCase().trim()));
  return <main className="mx-auto min-h-[70vh] max-w-6xl px-4 py-10 sm:px-6">
    <header className="mb-8 rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-6 sm:p-9">
      <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"><Bot className="size-4" aria-hidden="true"/> MINDSCAPE AGENTS</span>
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Your AI study team</h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">Discover assistants assigned to your workspace. Each agent is configured for a specific chat or learning workflow by an administrator.</p>
    </header>
    {isUserLoading ? <p role="status">Checking your session…</p> : !token ? <section className="rounded-2xl border bg-card p-6"><h2 className="font-semibold">Sign in to discover agents</h2><p className="my-3 text-sm text-muted-foreground">Only agents accessible to your account are shown.</p><Link href="/login" className="text-sm font-semibold text-primary underline">Sign in</Link></section> : !agentBackendUrl ? <section className="rounded-2xl border bg-card p-6"><h2 className="font-semibold">Agent service is not configured yet</h2><p className="mt-2 text-sm text-muted-foreground">Your existing MindScape chats and workflows are still available.</p></section> : <>
      <div className="mb-5 flex flex-wrap gap-2" aria-label="Agent locations">{surfaces.map(s=><Button key={s.id} type="button" variant={surface.id===s.id?'default':'outline'} aria-pressed={surface.id===s.id} onClick={()=>setSurface(s)}>{s.name}</Button>)}</div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-card px-3 py-2 sm:max-w-sm"><Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true"/><input className="w-full bg-transparent text-sm outline-none" placeholder="Search agents" aria-label="Search agents" value={search} onChange={e=>setSearch(e.target.value)}/></label><Button variant="outline" type="button" onClick={()=>setRevision(n=>n+1)}><RefreshCw className="mr-2 size-4"/>Refresh</Button></div>
      <p className="mb-4 text-sm text-muted-foreground">{surface.type==='feature'?'These are configured workflow mappings; execution also depends on server rollout.':agentChatEnabled?'Choose an available assistant in a new text-only chat.':'Chat routing is not enabled yet. Configured agents are shown for discovery only.'}</p>
      {!current ? <p role="status">Loading agents…</p> : current.error ? <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-destructive">{current.error}</p> : agents.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{agents.map(agent=><AgentCard key={agent.id} agent={agent} isDefault={current.data?.default_agent_id===agent.id} status={surface.type==='feature'||!agentChatEnabled?'Mapped':'Available'}/>)}</div> : <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">{search?'No agents match your search.':'No accessible agents have been mapped to this location.'}</p>}
      <Link href="/" className="mt-6 inline-block text-sm font-semibold text-primary underline">Return to MindScape</Link>
    </>}
  </main>;
}
