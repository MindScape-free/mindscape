-- Persistence table for built-in app agent settings (e.g. builtin-image-director).
-- App code falls back to safe built-in defaults if this migration has not yet been applied.

create table if not exists public.builtin_agent_settings (
  agent_id text primary key,
  config jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.builtin_agent_settings enable row level security;

drop policy if exists "Admins can manage builtin agent settings" on public.builtin_agent_settings;
create policy "Admins can manage builtin agent settings"
  on public.builtin_agent_settings
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on table public.builtin_agent_settings from anon;
grant select, insert, update, delete on table public.builtin_agent_settings to authenticated, service_role;

insert into public.builtin_agent_settings (agent_id, config)
values (
  'builtin-image-director',
  '{
    "enabled": true,
    "enableConceptIdeation": true,
    "enableSafetyPreflight": true,
    "enableAutoStyleSuggestion": true,
    "defaultStyle": "none",
    "maxPromptWords": 65,
    "customInstruction": "",
    "ideationInstruction": "",
    "enableThumbnailTarget": true,
    "enableNodeTarget": true
  }'::jsonb
)
on conflict (agent_id) do nothing;
