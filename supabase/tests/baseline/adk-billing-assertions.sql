begin;
insert into public.adk_plans(id,name,enabled,is_default,monthly_executions,monthly_tokens)
values('18000000-0000-4000-8000-000000000005','Paid',true,false,100,1000000);
insert into public.adk_prices(id,plan_id,stripe_price_id,amount_minor,currency,interval,enabled)
values('18000000-0000-4000-8000-000000000006','18000000-0000-4000-8000-000000000005','price_fixture',1000,'usd','month',true);
insert into public.adk_billing_customers(user_id,customer_id) values('2a10f8b8-11b1-44ca-bca3-000000000001','cus_fixture');
set local role service_role;
do $$ begin
 if not public.adk_billing_sync('evt_fixture_1','cus_fixture','sub_fixture','price_fixture','active',true,now()+interval '30 days',false,now(),null) then raise exception 'Billing sync failed'; end if;
 if not exists(select 1 from public.adk_entitlements where user_id='2a10f8b8-11b1-44ca-bca3-000000000001') then raise exception 'Verified paid entitlement missing'; end if;
 perform public.adk_billing_sync('evt_fixture_1','cus_fixture','sub_fixture','price_fixture','canceled',false,now(),false,now()+interval '1 second',null);
 if not exists(select 1 from public.adk_entitlements where user_id='2a10f8b8-11b1-44ca-bca3-000000000001') then raise exception 'Duplicate event modified entitlement'; end if;
 perform public.adk_billing_sync('evt_fixture_2','cus_fixture','sub_fixture','price_fixture','canceled',false,now(),false,now()+interval '2 seconds',null);
 if exists(select 1 from public.adk_entitlements where user_id='2a10f8b8-11b1-44ca-bca3-000000000001') then raise exception 'Canceled subscription retained entitlement'; end if;
 perform public.adk_billing_sync('evt_fixture_3','cus_fixture','sub_fixture','price_fixture','active',true,now()+interval '30 days',false,now(),null);
 if exists(select 1 from public.adk_entitlements where user_id='2a10f8b8-11b1-44ca-bca3-000000000001') then raise exception 'Old snapshot restored access'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
 if has_table_privilege('authenticated','public.adk_billing_customers','SELECT') or has_function_privilege('authenticated','public.adk_billing_sync(text,text,text,text,text,boolean,timestamptz,boolean,timestamptz,jsonb)','EXECUTE') then raise exception 'Private billing privileges leaked'; end if;
end $$;
reset role;
rollback;
