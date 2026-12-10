-- Community and public Canvas links use public_mindmaps. Editable map rows
-- contain private workspace data even when a copy has been published.
drop policy if exists "Public mindmaps readable by all" on public.mindmaps;
drop policy if exists "mindmaps_public_view" on public.mindmaps;
drop policy if exists "Users can read own or public mindmaps" on public.mindmaps;
drop policy if exists "Users can read own mindmaps" on public.mindmaps;

create policy "Users can read own mindmaps"
  on public.mindmaps for select
  to authenticated
  using (user_id = (select auth.uid()));
