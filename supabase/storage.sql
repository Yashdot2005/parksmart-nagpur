-- =====================================================================
-- ParkSmart Nagpur - storage.sql
-- Private bucket for contributor photos. Run AFTER rls.sql.
--
--  * bucket is PRIVATE; files are read through signed URLs only
--  * 5 MB limit and JPEG/PNG/WebP MIME allow-list enforced by Storage
--  * uploads only into the caller's own folder: <auth.uid()>/<uuid>.<ext>
--  * randomised (UUID) file names, no overwrite (no UPDATE policy)
--  * max 40 objects per user folder (abuse limit)
--  * anyone may read a photo ONLY if it is the published photo of an
--    approved, active parking zone
--  * the client additionally verifies magic bytes before upload;
--    see docs/SECURITY.md for server-side content-verification options
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('submission-photos', 'submission-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.photo_quota_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from storage.objects o
          where o.bucket_id = 'submission-photos' and o.name like auth.uid()::text || '/%') < 40;
$$;
revoke all on function private.photo_quota_ok() from public;
grant execute on function private.photo_quota_ok() to authenticated;

drop policy if exists "photos_insert_own_folder" on storage.objects;
drop policy if exists "photos_select_own" on storage.objects;
drop policy if exists "photos_select_admin" on storage.objects;
drop policy if exists "photos_select_public_zone" on storage.objects;
drop policy if exists "photos_delete_own_unpublished" on storage.objects;

create policy "photos_insert_own_folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'submission-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
    and private.is_active_user()
    and private.photo_quota_ok()
  );

create policy "photos_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'submission-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "photos_select_admin" on storage.objects
  for select to authenticated
  using (bucket_id = 'submission-photos' and private.is_admin());

create policy "photos_select_public_zone" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'submission-photos' and private.is_public_zone_photo(name));

create policy "photos_delete_own_unpublished" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'submission-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not private.is_public_zone_photo(name)
  );
