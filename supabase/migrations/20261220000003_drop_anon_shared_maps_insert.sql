-- Drop direct anonymous INSERT policy on public.shared_mindmaps now that
-- sharing flows route through the rate-limited shareMindMapAction server action
-- using the service role.

drop policy if exists "Anonymous can insert shared maps" on public.shared_mindmaps;
revoke insert on table public.shared_mindmaps from anon;
