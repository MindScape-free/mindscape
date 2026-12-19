-- Unified DB-backed Agents Workspace: draft -> test -> publish -> rollback lifecycle + shared Catalog.
-- All writes are admin-only via RLS or service-role RPCs.

create table if not exists public.app_agents (
  id text primary key,
  name text not null,
  capability text not null check (capability in ('image_studio', 'chat', 'mind_map_builder')),
  status text not null default 'draft' check (status in ('draft', 'live', 'paused')),
  is_builtin boolean not null default false,
  draft_config jsonb not null default '{}'::jsonb,
  draft_revision integer not null default 1,
  last_tested_revision integer,
  last_tested_at timestamptz,
  last_test_summary jsonb,
  published_config jsonb,
  published_revision integer,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  routing jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_agent_history (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null references public.app_agents(id) on delete cascade,
  revision integer not null,
  action text not null check (action in ('published', 'rolled_back', 'paused', 'resumed')),
  config jsonb not null,
  routing jsonb not null default '{}'::jsonb,
  actor uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists app_agent_history_agent_idx
  on public.app_agent_history(agent_id, created_at desc);

create table if not exists public.app_agent_catalog (
  id text primary key default 'default',
  styles jsonb not null default '[]'::jsonb,
  models jsonb not null default '[]'::jsonb,
  presets jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.app_agents enable row level security;
alter table public.app_agent_history enable row level security;
alter table public.app_agent_catalog enable row level security;

drop policy if exists "Admins can manage app agents" on public.app_agents;
create policy "Admins can manage app agents"
  on public.app_agents for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins can read app agent history" on public.app_agent_history;
create policy "Admins can read app agent history"
  on public.app_agent_history for select to authenticated
  using (public.is_admin());

drop policy if exists "Admins can insert app agent history" on public.app_agent_history;
create policy "Admins can insert app agent history"
  on public.app_agent_history for insert to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can manage app agent catalog" on public.app_agent_catalog;
create policy "Admins can manage app agent catalog"
  on public.app_agent_catalog for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on table public.app_agents, public.app_agent_history, public.app_agent_catalog from anon;
grant select, insert, update, delete on table public.app_agents, public.app_agent_history, public.app_agent_catalog to authenticated, service_role;

-- Transactional publish: requires draft_revision to match last_tested_revision.
create or replace function public.publish_app_agent(p_agent_id text, p_actor uuid)
returns public.app_agents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent public.app_agents;
begin
  select * into v_agent from public.app_agents where id = p_agent_id for update;
  if not found then
    raise exception 'Agent not found: %', p_agent_id;
  end if;
  if v_agent.last_tested_revision is distinct from v_agent.draft_revision then
    raise exception 'Draft revision % must be tested before publishing.', v_agent.draft_revision;
  end if;

  update public.app_agents
  set
    status = 'live',
    published_config = v_agent.draft_config,
    published_revision = v_agent.draft_revision,
    published_by = p_actor,
    published_at = now(),
    updated_at = now()
  where id = p_agent_id
  returning * into v_agent;

  insert into public.app_agent_history (agent_id, revision, action, config, routing, actor)
  values (p_agent_id, v_agent.published_revision, 'published', v_agent.published_config, v_agent.routing, p_actor);

  return v_agent;
end;
$$;

-- Transactional rollback to a previous published revision.
create or replace function public.rollback_app_agent(p_agent_id text, p_history_id uuid, p_actor uuid)
returns public.app_agents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hist public.app_agent_history;
  v_agent public.app_agents;
begin
  select * into v_hist from public.app_agent_history where id = p_history_id and agent_id = p_agent_id;
  if not found then
    raise exception 'History revision not found.';
  end if;

  select * into v_agent from public.app_agents where id = p_agent_id for update;
  if not found then
    raise exception 'Agent not found.';
  end if;

  update public.app_agents
  set
    status = 'live',
    draft_config = v_hist.config,
    draft_revision = v_agent.draft_revision + 1,
    last_tested_revision = v_agent.draft_revision + 1,
    last_tested_at = now(),
    published_config = v_hist.config,
    published_revision = v_agent.draft_revision + 1,
    published_by = p_actor,
    published_at = now(),
    routing = v_hist.routing,
    updated_at = now()
  where id = p_agent_id
  returning * into v_agent;

  insert into public.app_agent_history (agent_id, revision, action, config, routing, actor)
  values (p_agent_id, v_agent.published_revision, 'rolled_back', v_agent.published_config, v_agent.routing, p_actor);

  return v_agent;
end;
$$;

revoke all on function public.publish_app_agent(text, uuid) from public, anon, authenticated;
revoke all on function public.rollback_app_agent(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.publish_app_agent(text, uuid) to service_role;
grant execute on function public.rollback_app_agent(text, uuid, uuid) to service_role;

insert into public.app_agents (
  id, name, capability, status, is_builtin,
  draft_config, draft_revision, last_tested_revision,
  published_config, published_revision, routing
) values
(
  'builtin-image-director',
  'Image Studio',
  'image_studio',
  'live',
  true,
  '{"model":"flux-2-klein-4b","fallbackModel":"none","defaultStyle":"none","defaultAspectRatio":"16:9","enableConceptIdeation":true,"enableSafetyPreflight":true,"enableAutoStyleSuggestion":true,"maxPromptWords":65,"customInstruction":"","ideationInstruction":""}'::jsonb,
  1, 1,
  '{"model":"flux-2-klein-4b","fallbackModel":"none","defaultStyle":"none","defaultAspectRatio":"16:9","enableConceptIdeation":true,"enableSafetyPreflight":true,"enableAutoStyleSuggestion":true,"maxPromptWords":65,"customInstruction":"","ideationInstruction":""}'::jsonb,
  1,
  '{"destinations":["library-map-thumbnail","canvas-node-image"],"access":"authenticated","isDefault":true}'::jsonb
),
(
  'builtin-chat-assistant',
  'Chat Assistant',
  'chat',
  'live',
  true,
  '{"model":"auto","fallbackModel":"openai","instructions":"Answer clearly, concisely, and ground explanations in the learner’s mind map.","maxContextMessages":12,"maxOutputTokens":1200,"temperature":0.4}'::jsonb,
  1, 1,
  '{"model":"auto","fallbackModel":"openai","instructions":"Answer clearly, concisely, and ground explanations in the learner’s mind map.","maxContextMessages":12,"maxOutputTokens":1200,"temperature":0.4}'::jsonb,
  1,
  '{"destinations":["canvas-chat","home-chat"],"access":"authenticated","isDefault":true}'::jsonb
),
(
  'builtin-mindmap-builder',
  'Mind Map Builder',
  'mind_map_builder',
  'live',
  true,
  '{"model":"auto","fallbackModel":"meta-llama/llama-3.3-70b-instruct:free","instructions":"Organize concepts into clear hierarchical branches with concise, memorable labels.","defaultDepth":3,"defaultSourceMode":"topic","maxBranches":6}'::jsonb,
  1, 1,
  '{"model":"auto","fallbackModel":"meta-llama/llama-3.3-70b-instruct:free","instructions":"Organize concepts into clear hierarchical branches with concise, memorable labels.","defaultDepth":3,"defaultSourceMode":"topic","maxBranches":6}'::jsonb,
  1,
  '{"destinations":["home-create-map","canvas-expand-node"],"access":"authenticated","isDefault":true}'::jsonb
)
on conflict (id) do nothing;

insert into public.app_agent_catalog (id)
values ('default')
on conflict (id) do nothing;
