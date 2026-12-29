-- =============================================================================
-- CIRCLEO Backend Migration 004: Private Storage Buckets & RLS Policies
-- All buckets are private (public = false). Signed URLs required for access.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('post-media', 'post-media', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']),
  ('message-attachments', 'message-attachments', false, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'video/mp4']),
  ('project-files', 'project-files', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain', 'application/zip']),
  ('capsule-media', 'capsule-media', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Path conventions:
--   avatars/{user_id}/{filename}
--   post-media/{circle_id}/{user_id}/{filename}
--   message-attachments/{conversation_id}/{user_id}/{filename}
--   project-files/{circle_id}/{project_id}/{user_id}/{filename}
--   capsule-media/{circle_id}/{capsule_id}/{user_id}/{filename}

-- AVATARS
create policy "avatars_select_visible" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or private.is_friend(((storage.foldername(name))[1])::uuid)
      or private.shares_circle_with(((storage.foldername(name))[1])::uuid)
    )
  );

create policy "avatars_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- POST MEDIA
create policy "post_media_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'post-media'
    and private.is_circle_member(((storage.foldername(name))[1])::uuid)
  );

create policy "post_media_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'post-media'
    and private.is_circle_member(((storage.foldername(name))[1])::uuid)
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy "post_media_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'post-media'
    and (
      (storage.foldername(name))[2] = (select auth.uid())::text
      or private.is_circle_admin(((storage.foldername(name))[1])::uuid)
    )
  );

-- MESSAGE ATTACHMENTS
create policy "message_attachments_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'message-attachments'
    and private.is_conversation_member(((storage.foldername(name))[1])::uuid)
  );

create policy "message_attachments_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'message-attachments'
    and private.is_conversation_member(((storage.foldername(name))[1])::uuid)
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy "message_attachments_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'message-attachments'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

-- PROJECT FILES
create policy "project_files_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-files'
    and private.is_circle_member(((storage.foldername(name))[1])::uuid)
  );

create policy "project_files_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-files'
    and private.is_circle_member(((storage.foldername(name))[1])::uuid)
    and (storage.foldername(name))[3] = (select auth.uid())::text
  );

create policy "project_files_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-files'
    and (
      (storage.foldername(name))[3] = (select auth.uid())::text
      or private.is_circle_admin(((storage.foldername(name))[1])::uuid)
    )
  );

-- CAPSULE MEDIA (readable only once unlocked or by creator)
create policy "capsule_media_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'capsule-media'
    and private.can_view_capsule(((storage.foldername(name))[2])::uuid)
  );

create policy "capsule_media_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'capsule-media'
    and private.is_circle_member(((storage.foldername(name))[1])::uuid)
    and (storage.foldername(name))[3] = (select auth.uid())::text
  );

create policy "capsule_media_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'capsule-media'
    and (
      (storage.foldername(name))[3] = (select auth.uid())::text
      or private.is_circle_admin(((storage.foldername(name))[1])::uuid)
    )
  );
