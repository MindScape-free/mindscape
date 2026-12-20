-- Public bucket for published community mind map cover thumbnails.
-- Writes go exclusively through the service role inside publishMindMapAction.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-thumbnails',
  'community-thumbnails',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read community thumbnails" on storage.objects;
create policy "Public can read community thumbnails"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'community-thumbnails');
