-- Optional Stripe billing. Provider objects never accepted from the browser.
create table public.adk_prices (
 id uuid primary key default gen_random_uuid(),plan_id uuid not null references public.adk_plans,
 stripe_price_id text not null unique,amount_minor bigint not null check(amount_minor>=0),currency text not null,interval text not null check(interval in ('month','year')),enabled boolean not null default false
);
create table public.adk_billing_customers (
 user_id uuid primary key references auth.users on delete cascade, customer_id text not null unique
);
create table public.adk_subscriptions (
 id text primary key, user_id uuid not null references auth.users on delete cascade,
 price_id uuid references public.adk_prices,status text not null,period_end timestamptz,
 paid boolean not null default false,cancel_at_period_end boolean not null default false,
 observed_at timestamptz not null
);
create index adk_subscriptions_user on public.adk_subscriptions(user_id);
create table public.adk_invoices (
 id text primary key,user_id uuid not null references auth.users on delete cascade,
 subscription_id text references public.adk_subscriptions on delete set null,
 amount_due bigint not null,amount_paid bigint not null,currency text not null,status text not null,
 hosted_url text,created_at timestamptz not null
);
create index adk_invoice_owner on public.adk_invoices(user_id,created_at desc);
create table public.adk_billing_events(id text primary key,created_at timestamptz not null default now());
do $$ declare t text; begin
 foreach t in array array['adk_prices','adk_billing_customers','adk_subscriptions','adk_invoices','adk_billing_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
create function public.adk_billing_sync(p_event text,p_customer text,p_subscription text,p_price text,p_status text,p_paid boolean,p_period_end timestamptz,p_cancel boolean,p_observed timestamptz,p_invoice jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare uid uuid; price uuid; entitlement uuid; expiry timestamptz; begin
 select user_id into uid from public.adk_billing_customers where customer_id=p_customer;
 if uid is null then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 insert into public.adk_billing_events(id) values(p_event) on conflict do nothing;
 if not found then return true; end if;
 select id into price from public.adk_prices where stripe_price_id=p_price;
 insert into public.adk_subscriptions(id,user_id,price_id,status,paid,period_end,cancel_at_period_end,observed_at)
 values(p_subscription,uid,price,p_status,p_paid,p_period_end,p_cancel,p_observed)
 on conflict(id) do update set price_id=excluded.price_id,status=excluded.status,paid=excluded.paid,period_end=excluded.period_end,cancel_at_period_end=excluded.cancel_at_period_end,observed_at=excluded.observed_at
 where adk_subscriptions.user_id=uid and adk_subscriptions.observed_at<=excluded.observed_at;
 if p_invoice is not null then
 insert into public.adk_invoices(id,user_id,subscription_id,amount_due,amount_paid,currency,status,hosted_url,created_at)
 values(p_invoice->>'id',uid,p_subscription,(p_invoice->>'amount_due')::bigint,(p_invoice->>'amount_paid')::bigint,p_invoice->>'currency',p_invoice->>'status',p_invoice->>'hosted_url',(p_invoice->>'created_at')::timestamptz)
 on conflict(id) do update set amount_due=excluded.amount_due,amount_paid=excluded.amount_paid,status=excluded.status,hosted_url=excluded.hosted_url where adk_invoices.user_id=uid;
 end if;
 select p.plan_id,s.period_end into entitlement,expiry from public.adk_subscriptions s join public.adk_prices p on p.id=s.price_id join public.adk_plans pl on pl.id=p.plan_id
 where s.user_id=uid and s.status='active' and s.paid and s.period_end>now() and p.enabled and pl.enabled
 order by s.period_end desc,s.id limit 1;
 if entitlement is null then delete from public.adk_entitlements where user_id=uid;
 else insert into public.adk_entitlements(user_id,plan_id,expires_at) values(uid,entitlement,expiry)
 on conflict(user_id) do update set plan_id=excluded.plan_id,expires_at=excluded.expires_at;
 end if;
 return true;
end $$;
revoke all on function public.adk_billing_sync(text,text,text,text,text,boolean,timestamptz,boolean,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.adk_billing_sync(text,text,text,text,text,boolean,timestamptz,boolean,timestamptz,jsonb) to service_role;
