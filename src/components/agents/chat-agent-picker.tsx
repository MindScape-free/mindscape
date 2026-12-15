'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {Bot} from 'lucide-react';
import {agentChatEnabled,chatAgentTarget,discoverAgents,type AgentDiscovery} from '@/lib/agent-backend';
import {AgentCard} from './agent-card';

export function ChatAgentPicker({token,pathname,value,onChange,disabled}: {token?:string;pathname:string;value:string;onChange:(id:string)=>void;disabled:boolean}) {
  const target=chatAgentTarget(pathname);
  const [result,setResult]=useState<{target:string;data?:AgentDiscovery;error?:boolean}|null>(null);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(!agentChatEnabled||!token)return;
    const c=new AbortController();
    void discoverAgents('chat',target,token,c.signal).then(data=>{if(!c.signal.aborted)setResult({target,data});}).catch(()=>{if(!c.signal.aborted)setResult({target,error:true});});
    return ()=>c.abort();
  },[target,token]);
  if(!agentChatEnabled||!token)return null;
  const current=result?.target===target?result:null;
  const agents=current?.data?.agents||[];
  const selected=agents.find(a=>a.id===value);
  return <section className="shrink-0 border-b border-border px-3 py-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button type="button" className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium disabled:opacity-60" disabled={disabled} aria-expanded={open} onClick={()=>setOpen(!open)}><Bot className="size-4 shrink-0 text-primary"/><span className="truncate">{selected?.name||(value?'Selected agent':'Automatic agent')}</span></button>
      <Link href="/agents" className="text-xs font-medium text-primary underline">Browse agents</Link>
    </div>
    {open&&!disabled&&<div className="mt-2 max-h-64 space-y-2 overflow-y-auto rounded-xl border bg-background p-3">
      <p className="text-xs text-muted-foreground">Select an agent before the first message. Explicit selections support text-only chat.</p>
      <button type="button" aria-pressed={!value} disabled={disabled} onClick={()=>{onChange('');setOpen(false);}} className="w-full rounded-xl border p-3 text-left text-sm font-medium">Automatic · admin default</button>
      {!current?<p role="status" className="text-xs">Loading agents…</p>:current.error?<p role="alert" className="text-xs text-destructive">Unable to load agents.</p>:agents.length?agents.map(a=><AgentCard key={a.id} agent={a} selected={value===a.id} isDefault={current.data?.default_agent_id===a.id} disabled={disabled} onSelect={()=>{onChange(a.id);setOpen(false);}}/>):<p className="text-xs text-muted-foreground">No mapped agents available.</p>}
    </div>}
  </section>;
}
