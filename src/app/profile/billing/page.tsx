'use client';
import {useEffect,useState} from 'react';
import {useAuth} from '@/lib/auth-context';
import {agentRequest} from '@/lib/agent-backend';
import {Button} from '@/components/ui/button';

type Price={id:string;interval:string;amount_minor:number;currency:string;adk_plans:{name:string}};
type Billing={configured:boolean;subscriptions:{id:string;status:string;period_end:string|null;cancel_at_period_end:boolean}[];invoices:{id:string;amount_paid:number;currency:string;status:string;hosted_url:string|null}[]};
function priceLabel(minor:number,currency:string){
  const formatter=new Intl.NumberFormat(undefined,{style:'currency',currency});
  return formatter.format(minor/10**(formatter.resolvedOptions().maximumFractionDigits??2));
}
export default function BillingPage(){
  const {session,isUserLoading}=useAuth();
  const token=session?.access_token;
  const [prices,setPrices]=useState<Price[]>([]);
  const [usage,setUsage]=useState<{plan_name:string|null;monthly_executions:number|null;used_executions:number;monthly_tokens:number|null;accounted_tokens:number}|null>(null);
  const [billing,setBilling]=useState<Billing|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!token)return;
    let current=true;
    Promise.all([agentRequest('/v1/billing',token).then(r=>r.json()),agentRequest('/v1/billing/prices',token).then(r=>r.json()),agentRequest('/v1/usage/summary',token).then(r=>r.json())]).then(([b,p,u])=>{if(current){setBilling(b);setPrices(p);setUsage(u);}}).catch(e=>{if(current)setError(e.message);});
    return()=>{current=false;};
  },[token]);
  async function open(path:string,body?:object){
    if(!token||busy)return;
    setBusy(true);setError('');
    try{
      const res=await agentRequest('/v1/billing/'+path,token,{method:'POST',body:body?JSON.stringify(body):undefined});
      const {url}=await res.json();
      const dest=new URL(url);
      if(dest.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(dest.hostname))throw new Error('Invalid payment destination.');
      window.location.assign(dest.toString());
    }catch(e){setError(e instanceof Error?e.message:'Billing request failed');}
    finally{setBusy(false);}
  }
  if(isUserLoading)return <main className="p-6">Loading…</main>;
  if(!token)return <main className="p-6">Sign in to manage billing.</main>;
  return <main className="mx-auto max-w-3xl space-y-5 p-6">
    <a href="/profile" className="underline text-sm">Back to profile</a>
    <h1 className="text-2xl font-bold">Billing and subscriptions</h1>
    {error&&<p role="alert" className="text-destructive">{error}</p>}
    {usage&&<section className="rounded-lg border p-4"><h2 className="font-semibold">{usage.plan_name||"No active usage plan"}</h2><p>Executions this month: {usage.used_executions} / {usage.monthly_executions??"—"}</p><p>Accounted tokens: {usage.accounted_tokens} / {usage.monthly_tokens??"—"}</p></section>}
    {!billing?<p>Loading billing details…</p>:<>
      {!billing.configured?<p>Paid billing is not configured. No payment can be taken.</p>:<>
        <p className="text-sm text-muted-foreground">Final pricing is displayed by Stripe before confirmation. Access updates only after payment verification.</p>
        {prices.map(p=><div key={p.id} className="flex items-center justify-between rounded-lg border p-3"><span>{p.adk_plans.name} · {p.interval==='month'?'Monthly':'Annual'} · {priceLabel(p.amount_minor,p.currency)}</span><Button disabled={busy} onClick={()=>void open('checkout',{price_id:p.id})}>View checkout</Button></div>)}
        <Button variant="outline" disabled={busy||!billing.subscriptions.length} onClick={()=>void open('portal')}>Manage subscription</Button>
      </>}
      <h2 className="font-semibold">Subscription status</h2>
      {billing.subscriptions.length?billing.subscriptions.map(s=><p key={s.id}>{s.status}{s.cancel_at_period_end?' · cancels at period end':''}{s.period_end?' · '+new Date(s.period_end).toLocaleDateString():''}</p>):<p>No paid subscription.</p>}
      <h2 className="font-semibold">Invoices</h2>
      {billing.invoices.map(i=><div key={i.id} className="flex justify-between border-b py-2"><span>{priceLabel(i.amount_paid,i.currency)} · {i.status}</span>{i.hosted_url&&<a className="underline" href={i.hosted_url} target="_blank" rel="noreferrer">Invoice</a>}</div>)}
    </>}
  </main>;
}
