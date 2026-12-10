-- Restore the original application schema for fresh Supabase databases.
-- Reconstructed from the two schema files in c7d4901^ and checked against
-- database.types.ts and the later migrations. Keep this historical version so
-- linked databases that already recorded it continue with their pending migrations.
-- Supabase provides the auth and storage schemas and API roles.

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  is_admin boolean default false,
  display_name text,
  photo_url text,
  preferences jsonb default '{}'::jsonb,
  statistics jsonb default '{}'::jsonb,
  activity jsonb default '{}'::jsonb,
  unlocked_achievements text[] default '{}',
  last_active timestamptz default now(),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.user_settings (
  user_id uuid primary key references public.users(id) on delete cascade,
  pollinations_api_key text,
  image_model text default 'flux',
  text_model text default 'openai',
  api_key_created_at bigint,
  api_key_last_used bigint,
  updated_at timestamptz default now()
);

create table if not exists public.mindmaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  topic text,
  summary text,
  mode text default 'single',
  depth text default 'medium',
  ai_persona text default 'Teacher',
  source_file_type text,
  source_url text,
  thumbnail_url text,
  thumbnail_prompt text,
  node_count int default 0,
  is_public boolean default false,
  is_sub_map boolean default false,
  parent_map_id uuid references public.mindmaps(id) on delete set null,
  content jsonb default '{}'::jsonb,
  pinned_messages jsonb default '[]'::jsonb,
  search_sources jsonb,
  search_timestamp text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.chat_sessions (
  id text primary key,
  user_id uuid references public.users(id) on delete cascade,
  map_id uuid,
  map_title text,
  title text,
  messages jsonb default '[]'::jsonb,
  weak_tags text[] default '{}',
  quiz_history jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.public_mindmaps (
  id uuid primary key,
  original_author_id uuid references public.users(id) on delete cascade,
  author_name text,
  topic text,
  summary text,
  public_categories text[] default '{}',
  is_public boolean default true,
  views int default 0,
  public_views int default 0,
  content jsonb default '{}'::jsonb,
  published_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.shared_mindmaps (
  id text primary key,
  original_map_id uuid,
  original_author_id uuid references public.users(id) on delete cascade,
  content jsonb default '{}'::jsonb,
  is_shared boolean default true,
  shared_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.admin_activity_log (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  target_id text,
  target_type text,
  details text,
  performed_by text,
  performed_by_email text,
  metadata jsonb,
  timestamp timestamptz default now()
);

create table if not exists public.user_points (
  user_id uuid primary key references public.users(id) on delete cascade,
  ledger jsonb default '{}'::jsonb,
  daily_caps jsonb default '{}'::jsonb,
  history_days jsonb default '{}'::jsonb,
  updated_at timestamptz default now()
);

create table if not exists public.point_transactions (
  id text primary key,
  user_id uuid references public.users(id) on delete cascade,
  type text,
  base_points int,
  bonus_points int,
  total_points int,
  multiplier float,
  timestamp bigint,
  metadata jsonb
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  type text,
  status text default 'OPEN',
  priority text,
  tracking_id text,
  message text,
  admin_notes text,
  upvotes int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.feedback_counters (
  id text primary key,
  last_number int default 0,
  last_updated timestamptz default now()
);

create table if not exists public.ai_calls (
  id text primary key default gen_random_uuid()::text,
  task_type text not null,
  provider text not null,
  model text not null,
  capability text,
  latency_ms integer not null,
  success boolean not null default true,
  repair_applied boolean default false,
  salvaged boolean default false,
  error_class text,
  input_tokens integer,
  output_tokens integer,
  is_shadow boolean default false,
  user_id uuid,
  created_at timestamptz default now()
);

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  event_name text not null,
  category text not null,
  properties jsonb default '{}'::jsonb,
  timestamp bigint,
  session_id text,
  user_id uuid references public.users(id) on delete set null,
  duration numeric,
  metadata jsonb default '{}'::jsonb,
  received_at timestamptz default now(),
  date text,
  month text
);

-- Client access policies are added by later migrations. Enable RLS before
-- exposing tables to the API so no legacy permissive policies are restored.
alter table public.users enable row level security;
alter table public.user_settings enable row level security;
alter table public.mindmaps enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.public_mindmaps enable row level security;
alter table public.shared_mindmaps enable row level security;
alter table public.admin_activity_log enable row level security;
alter table public.user_points enable row level security;
alter table public.point_transactions enable row level security;
alter table public.feedback enable row level security;
alter table public.feedback_counters enable row level security;
alter table public.ai_calls enable row level security;
alter table public.analytics_events enable row level security;

create index if not exists idx_mindmaps_user_topic on public.mindmaps(user_id, topic);
create index if not exists idx_mindmaps_parent on public.mindmaps(parent_map_id);
create index if not exists chat_sessions_user_id_idx on public.chat_sessions(user_id);
create index if not exists point_transactions_user_id_idx on public.point_transactions(user_id);

-- Supabase installations can disable automatic grants for new public tables.
grant select, insert, update, delete on public.users, public.user_settings,
  public.mindmaps, public.chat_sessions, public.public_mindmaps,
  public.shared_mindmaps, public.admin_activity_log, public.user_points,
  public.point_transactions, public.feedback, public.feedback_counters,
  public.ai_calls, public.analytics_events to service_role;

grant select, insert, update, delete on public.users, public.user_settings,
  public.mindmaps, public.chat_sessions, public.public_mindmaps,
  public.shared_mindmaps, public.admin_activity_log, public.user_points,
  public.point_transactions, public.feedback to authenticated;
grant select on public.public_mindmaps, public.feedback to anon;
grant select, insert on public.shared_mindmaps to anon;

create or replace function public.bootstrap_mindscape_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email, display_name, photo_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.bootstrap_mindscape_user() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'auth.users'::regclass
      and tgname = 'on_auth_user_created'
      and not tgisinternal
  ) then
    create trigger on_auth_user_created
      after insert on auth.users
      for each row execute function public.bootstrap_mindscape_user();
  end if;
end;
$$;
