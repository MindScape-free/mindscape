'use client';
import {useCallback,useEffect,useState} from 'react';
import {useAuth} from '@/lib/auth-context';
import {agentRequest,agentFileUrl} from '@/lib/agent-backend';
import {Button} from '@/components/ui/button';
type FileRow={id:string;name:string;size_bytes:number;status:string};
export default function StoredFiles(){
  const {session,isUserLoading}=useAuth();
  const token=session?.access_token;
  const [files,setFiles]=useState<FileRow[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const refresh=useCallback(async()=>{
    if(!token)return;
    const result=await agentRequest('/v1/files?limit=100',token);
    setFiles(await result.json());
  },[token]);
  useEffect(()=>{void refresh().catch(e=>setError(e.message));},[refresh]);
  async function remove(id:string){
    if(!token||busy||!window.confirm('Delete this file? Messages referring to it will no longer be able to open it.'))return;
    setBusy(true);
    try{await agentRequest('/v1/files/'+id,token,{method:'DELETE'});await refresh();}
    catch(e){setError(e instanceof Error?e.message:'Could not delete file.');}
    finally{setBusy(false);}
  }
  if(isUserLoading)return <main className="p-6">Loading…</main>;
  if(!token)return <main className="p-6">Sign in to manage files.</main>;
  return <main className="mx-auto max-w-3xl space-y-4 p-6">
    <a href="/profile" className="underline text-sm">Back to profile</a><h1 className="text-2xl font-bold">Stored attachments</h1>
    <p className="text-sm text-muted-foreground">Files are private and stored in Supabase. Delete files you no longer need.</p>
    {error&&<p role="alert" className="text-destructive">{error}</p>}
    {!files.length&&<p>No stored attachments.</p>}
    {files.map(f=><div key={f.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
      <span className="flex-1 truncate">{f.name} · {Math.ceil(f.size_bytes/1024)} KB · {f.status}</span>
      <Button variant="outline" disabled={busy||f.status!=='ready'} onClick={async()=>{try{const a=document.createElement('a');a.href=await agentFileUrl(token,f.id);a.target='_blank';a.rel='noreferrer';a.click();}catch(e){setError(e instanceof Error?e.message:'Download failed');}}}>Open</Button>
      <Button variant="destructive" disabled={busy} onClick={()=>void remove(f.id)}>Delete</Button>
    </div>)}
  </main>;
}
