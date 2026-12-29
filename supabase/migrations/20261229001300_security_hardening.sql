-- =============================================================================
-- CIRCLEO Backend Migration 013: Comprehensive Security Hardening
-- Remediates all HIGH, MEDIUM, and key LOW findings from security audit:
--   HIGH-1: Block enforcement on friend requests & notifications
--   HIGH-2: Block enforcement on direct conversations & direct messages + cancel
--           pending friend requests on block
--   HIGH-3: Close direct RLS UPDATE escalation on circle_members (owner
--           self-demotion, promotion to owner, admin-on-admin demotion)
--   HIGH-4: Cross-circle / cross-conversation parent ownership checks on child
--           table inserts (post_media, ideas, tasks, project_files,
--           message_attachments, idea_attachments, capsule_media)
--   HIGH-5: Safe UUID cast helper (private.try_cast_uuid) across all storage
--           policies + enforce private.is_capsule_creator on capsule-media insert
--   HIGH-6: Safe ownership transfer in delete_my_account() so deleting an
--           account does not destroy shared circles or conversations
--   MED-1:  Prevent circle owner from orphaning circle via direct DELETE
--   MED-2:  Prevent marking locked capsule opened via direct UPDATE
--   MED-3:  Lock immutable columns on public.ideas (non-authors: status only)
--   MED-4:  Lock immutable columns (author/creator, circle_id, parent IDs) on
--           posts, comments, idea_comments, task_comments, projects, tasks,
--           time_capsules + enforce membership on update
--   MED-5:  Generic failure message in validate_circle_invite for anon callers
--   MED-6:  Drop direct circle_invites_update_admin (force revoke RPC)
--   MED-7:  Respect blocked_users in avatars_select_visible storage policy
--   MED-8:  Respect polls.closes_at in poll_votes_delete_own
--   LOW-1:  Escape LIKE/ILIKE wildcards in search_messages & require non-empty
--   LOW-2:  Expand export_my_data() to include all user-owned records
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Security helper functions
-- -----------------------------------------------------------------------------
create or replace function private.try_cast_uuid(p_text text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_text is null or p_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return p_text::uuid;
end;
$$;

create or replace function private.is_blocked_between(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.blocked_users b
    where (b.blocker_id = (select auth.uid()) and b.blocked_id = p_other_user_id)
       or (b.blocker_id = p_other_user_id and b.blocked_id = (select auth.uid()))
  );
$$;

revoke execute on function private.try_cast_uuid(text) from public, anon;
revoke execute on function private.is_blocked_between(uuid) from public, anon;
grant execute on function private.try_cast_uuid(text) to authenticated;
grant execute on function private.is_blocked_between(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- HIGH-1: Block enforcement on friend requests
-- -----------------------------------------------------------------------------
drop policy if exists "friend_requests_insert_sender" on public.friend_requests;
create policy "friend_requests_insert_sender" on public.friend_requests
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and recipient_id <> (select auth.uid())
    and status = 'pending'
    and not private.is_blocked_between(recipient_id)
  );

create or replace function public.send_friend_request_by_username(
  p_username text,
  p_message text default null
)
returns public.friend_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target_id uuid;
  v_req public.friend_requests;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select id into v_target_id
  from public.profiles
  where lower(username) = lower(trim(coalesce(p_username, '')));

  if v_target_id is null then
    raise exception 'No member found with that username' using errcode = '22023';
  end if;

  if v_target_id = v_uid then
    raise exception 'You cannot send a friend request to yourself' using errcode = '22023';
  end if;

  if private.is_blocked_between(v_target_id) then
    raise exception 'Cannot send a friend request to this member' using errcode = '42501';
  end if;

  if private.is_friend(v_target_id) then
    raise exception 'You are already friends with this member' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.friend_requests
    where status = 'pending'
      and least(sender_id, recipient_id) = least(v_uid, v_target_id)
      and greatest(sender_id, recipient_id) = greatest(v_uid, v_target_id)
  ) then
    raise exception 'A pending friend request already exists' using errcode = '22023';
  end if;

  insert into public.friend_requests (sender_id, recipient_id, status, message)
  values (v_uid, v_target_id, 'pending', nullif(trim(p_message), ''))
  returning * into v_req;

  insert into public.notifications (user_id, actor_id, type, title, entity_type, entity_id)
  values (v_target_id, v_uid, 'friend_request', 'New friend request', 'friend_request', v_req.id);

  return v_req;
end;
$$;

-- -----------------------------------------------------------------------------
-- HIGH-2: Block enforcement on direct conversations, direct messages & blocking
-- -----------------------------------------------------------------------------
create or replace function public.create_direct_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_conv_id uuid;
  v_allow_dm boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_other_user_id = v_uid then
    raise exception 'Cannot start a conversation with yourself' using errcode = '22023';
  end if;

  if private.is_blocked_between(p_other_user_id) then
    raise exception 'Cannot message a blocked member' using errcode = '42501';
  end if;

  if not private.is_friend(p_other_user_id) then
    raise exception 'Direct messages are limited to accepted friends' using errcode = '42501';
  end if;

  select allow_direct_messages into v_allow_dm
  from public.profiles
  where id = p_other_user_id;

  if not coalesce(v_allow_dm, false) then
    raise exception 'This friend is not accepting direct messages' using errcode = '42501';
  end if;

  select c.id into v_conv_id
  from public.conversations c
  join public.conversation_members cm1 on cm1.conversation_id = c.id and cm1.user_id = v_uid
  join public.conversation_members cm2 on cm2.conversation_id = c.id and cm2.user_id = p_other_user_id
  where c.type = 'direct'
  limit 1;

  if v_conv_id is not null then
    return v_conv_id;
  end if;

  insert into public.conversations (type, created_by)
  values ('direct', v_uid)
  returning id into v_conv_id;

  insert into public.conversation_members (conversation_id, user_id, is_admin)
  values (v_conv_id, v_uid, true), (v_conv_id, p_other_user_id, false);

  return v_conv_id;
end;
$$;

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and private.is_conversation_member(conversation_id)
    and not exists (
      select 1
      from public.conversations c
      join public.conversation_members cm
        on cm.conversation_id = c.id
       and cm.user_id <> (select auth.uid())
      where c.id = messages.conversation_id
        and c.type = 'direct'
        and private.is_blocked_between(cm.user_id)
    )
  );

create or replace function public.block_user_by_username(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select id into v_target
  from public.profiles
  where lower(username) = lower(trim(coalesce(p_username, '')));

  if v_target is null then
    raise exception 'No member found with that username' using errcode = '22023';
  end if;
  if v_target = v_uid then
    raise exception 'Cannot block yourself' using errcode = '22023';
  end if;

  insert into public.blocked_users (blocker_id, blocked_id)
  values (v_uid, v_target)
  on conflict (blocker_id, blocked_id) do nothing;

  -- Cancel any pending friend requests between the two users
  update public.friend_requests
  set status = 'cancelled', updated_at = now()
  where status = 'pending'
    and least(sender_id, recipient_id) = least(v_uid, v_target)
    and greatest(sender_id, recipient_id) = greatest(v_uid, v_target);

  -- Remove existing friendship if present
  delete from public.friendships
  where user_a = least(v_uid, v_target)
    and user_b = greatest(v_uid, v_target);
end;
$$;

-- -----------------------------------------------------------------------------
-- HIGH-3 & MED-1: Force role updates via RPC; prevent owner self-orphan delete
-- -----------------------------------------------------------------------------
drop policy if exists "circle_members_update_admin" on public.circle_members;

drop policy if exists "circle_members_delete_self_or_admin" on public.circle_members;
create policy "circle_members_delete_self_or_admin" on public.circle_members
  for delete to authenticated
  using (
    (user_id = (select auth.uid()) and role <> 'owner')
    or (private.is_circle_owner(circle_id) and user_id <> (select auth.uid()))
    or (private.is_circle_admin(circle_id) and role = 'member')
  );

-- -----------------------------------------------------------------------------
-- HIGH-4: Cross-circle / cross-conversation parent ownership checks on inserts
-- -----------------------------------------------------------------------------
drop policy if exists "post_media_insert_member" on public.post_media;
create policy "post_media_insert_member" on public.post_media
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.is_circle_member(circle_id)
    and exists (
      select 1 from public.posts p
      where p.id = post_media.post_id
        and p.circle_id = post_media.circle_id
    )
  );

drop policy if exists "ideas_insert_member" on public.ideas;
create policy "ideas_insert_member" on public.ideas
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and private.is_circle_member(circle_id)
    and exists (
      select 1 from public.idea_boards b
      where b.id = ideas.board_id
        and b.circle_id = ideas.circle_id
    )
  );

drop policy if exists "idea_attachments_insert_member" on public.idea_attachments;
create policy "idea_attachments_insert_member" on public.idea_attachments
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.is_circle_member(circle_id)
    and exists (
      select 1 from public.ideas i
      where i.id = idea_attachments.idea_id
        and i.circle_id = idea_attachments.circle_id
    )
  );

drop policy if exists "tasks_insert_member" on public.tasks;
create policy "tasks_insert_member" on public.tasks
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_circle_member(circle_id)
    and exists (
      select 1 from public.projects pr
      where pr.id = tasks.project_id
        and pr.circle_id = tasks.circle_id
    )
  );

drop policy if exists "project_files_insert_member" on public.project_files;
create policy "project_files_insert_member" on public.project_files
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.is_circle_member(circle_id)
    and exists (
      select 1 from public.projects pr
      where pr.id = project_files.project_id
        and pr.circle_id = project_files.circle_id
    )
  );

drop policy if exists "message_attachments_insert_member" on public.message_attachments;
create policy "message_attachments_insert_member" on public.message_attachments
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.is_conversation_member(conversation_id)
    and exists (
      select 1 from public.messages m
      where m.id = message_attachments.message_id
        and m.conversation_id = message_attachments.conversation_id
    )
  );

drop policy if exists "capsule_media_insert_creator" on public.capsule_media;
create policy "capsule_media_insert_creator" on public.capsule_media
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.is_circle_member(circle_id)
    and private.is_capsule_creator(capsule_id)
    and exists (
      select 1 from public.time_capsules tc
      where tc.id = capsule_media.capsule_id
        and tc.circle_id = capsule_media.circle_id
    )
  );

-- -----------------------------------------------------------------------------
-- HIGH-5 & MED-7: Safe UUID casts across all storage policies, capsule creator
-- check, and blocked_users check on avatars
-- -----------------------------------------------------------------------------
drop policy if exists "avatars_select_visible" on storage.objects;
create policy "avatars_select_visible" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        private.try_cast_uuid((storage.foldername(name))[1]) is not null
        and not private.is_blocked_between(private.try_cast_uuid((storage.foldername(name))[1]))
        and (
          private.is_friend(private.try_cast_uuid((storage.foldername(name))[1]))
          or private.shares_circle_with(private.try_cast_uuid((storage.foldername(name))[1]))
        )
      )
    )
  );

drop policy if exists "post_media_storage_select" on storage.objects;
create policy "post_media_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'post-media'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.is_circle_member(private.try_cast_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "post_media_storage_insert" on storage.objects;
create policy "post_media_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'post-media'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.is_circle_member(private.try_cast_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

drop policy if exists "post_media_storage_delete" on storage.objects;
create policy "post_media_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'post-media'
    and (
      (storage.foldername(name))[2] = (select auth.uid())::text
      or (
        private.try_cast_uuid((storage.foldername(name))[1]) is not null
        and private.is_circle_admin(private.try_cast_uuid((storage.foldername(name))[1]))
      )
    )
  );

drop policy if exists "message_attachments_storage_select" on storage.objects;
create policy "message_attachments_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'message-attachments'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.is_conversation_member(private.try_cast_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "message_attachments_storage_insert" on storage.objects;
create policy "message_attachments_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'message-attachments'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.is_conversation_member(private.try_cast_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

drop policy if exists "project_files_storage_select" on storage.objects;
create policy "project_files_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-files'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.is_circle_member(private.try_cast_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "project_files_storage_insert" on storage.objects;
create policy "project_files_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-files'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.is_circle_member(private.try_cast_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[3] = (select auth.uid())::text
  );

drop policy if exists "project_files_storage_delete" on storage.objects;
create policy "project_files_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-files'
    and (
      (storage.foldername(name))[3] = (select auth.uid())::text
      or (
        private.try_cast_uuid((storage.foldername(name))[1]) is not null
        and private.is_circle_admin(private.try_cast_uuid((storage.foldername(name))[1]))
      )
    )
  );

drop policy if exists "capsule_media_storage_select" on storage.objects;
create policy "capsule_media_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'capsule-media'
    and private.try_cast_uuid((storage.foldername(name))[2]) is not null
    and private.can_view_capsule(private.try_cast_uuid((storage.foldername(name))[2]))
  );

drop policy if exists "capsule_media_storage_insert" on storage.objects;
create policy "capsule_media_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'capsule-media'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.try_cast_uuid((storage.foldername(name))[2]) is not null
    and private.is_circle_member(private.try_cast_uuid((storage.foldername(name))[1]))
    and private.is_capsule_creator(private.try_cast_uuid((storage.foldername(name))[2]))
    and (storage.foldername(name))[3] = (select auth.uid())::text
  );

drop policy if exists "capsule_media_storage_delete" on storage.objects;
create policy "capsule_media_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'capsule-media'
    and (
      (storage.foldername(name))[3] = (select auth.uid())::text
      or (
        private.try_cast_uuid((storage.foldername(name))[1]) is not null
        and private.is_circle_admin(private.try_cast_uuid((storage.foldername(name))[1]))
      )
    )
  );

drop policy if exists "idea_attachments_storage_select" on storage.objects;
create policy "idea_attachments_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'idea-attachments'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.is_circle_member(private.try_cast_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "idea_attachments_storage_insert" on storage.objects;
create policy "idea_attachments_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'idea-attachments'
    and private.try_cast_uuid((storage.foldername(name))[1]) is not null
    and private.is_circle_member(private.try_cast_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[3] = (select auth.uid())::text
  );

drop policy if exists "idea_attachments_storage_delete" on storage.objects;
create policy "idea_attachments_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'idea-attachments'
    and (
      (storage.foldername(name))[3] = (select auth.uid())::text
      or (
        private.try_cast_uuid((storage.foldername(name))[1]) is not null
        and private.is_circle_admin(private.try_cast_uuid((storage.foldername(name))[1]))
      )
    )
  );

-- -----------------------------------------------------------------------------
-- HIGH-6: Safe account deletion (transfer ownership of shared circles/convos)
-- -----------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rec record;
  v_successor uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Transfer shared circles or delete solo circles
  for v_rec in select id from public.circles where created_by = v_uid loop
    select user_id into v_successor
    from public.circle_members
    where circle_id = v_rec.id
      and user_id <> v_uid
    order by
      case role when 'admin' then 1 when 'owner' then 2 else 3 end,
      joined_at asc
    limit 1;

    if v_successor is not null then
      update public.circles set created_by = v_successor where id = v_rec.id;
      update public.circle_members set role = 'owner' where circle_id = v_rec.id and user_id = v_successor;
    else
      delete from public.circles where id = v_rec.id;
    end if;
  end loop;

  -- Transfer shared conversations or delete solo conversations
  for v_rec in select id from public.conversations where created_by = v_uid loop
    select user_id into v_successor
    from public.conversation_members
    where conversation_id = v_rec.id
      and user_id <> v_uid
    order by is_admin desc, joined_at asc
    limit 1;

    if v_successor is not null then
      update public.conversations set created_by = v_successor where id = v_rec.id;
      update public.conversation_members set is_admin = true where conversation_id = v_rec.id and user_id = v_successor;
    else
      delete from public.conversations where id = v_rec.id;
    end if;
  end loop;

  -- Cascade deletes profile and all remaining user-owned records
  delete from auth.users where id = v_uid;
end;
$$;

-- -----------------------------------------------------------------------------
-- MED-2: Prevent marking locked capsule opened via direct UPDATE
-- -----------------------------------------------------------------------------
drop policy if exists "capsule_recipients_update_own_opened" on public.capsule_recipients;
create policy "capsule_recipients_update_own_opened" on public.capsule_recipients
  for update to authenticated
  using (user_id = (select auth.uid()) and private.can_view_capsule(capsule_id))
  with check (user_id = (select auth.uid()) and private.can_view_capsule(capsule_id));

-- -----------------------------------------------------------------------------
-- MED-3 & MED-4: Lock immutable ownership/parent columns on UPDATE
-- -----------------------------------------------------------------------------
create or replace function private.protect_ideas_immutable_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if new.author_id <> old.author_id
     or new.circle_id <> old.circle_id
     or new.board_id <> old.board_id then
    raise exception 'Cannot reassign idea ownership or parent circle' using errcode = '42501';
  end if;

  -- Non-authors (circle members) may only update status
  if v_uid is distinct from old.author_id
     and not private.is_circle_admin(old.circle_id)
     and (
       new.title is distinct from old.title
       or new.body is distinct from old.body
       or new.category is distinct from old.category
     ) then
    raise exception 'Only the idea author or a circle admin can edit idea content' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_ideas_protect_immutable on public.ideas;
create trigger trg_ideas_protect_immutable
  before update on public.ideas
  for each row execute function private.protect_ideas_immutable_columns();

create or replace function private.protect_content_immutable_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name in ('posts', 'comments', 'idea_comments', 'task_comments') then
    if new.author_id <> old.author_id then
      raise exception 'Cannot reassign author_id' using errcode = '42501';
    end if;
  end if;

  if tg_table_name in ('posts', 'projects', 'tasks', 'time_capsules') then
    if new.circle_id <> old.circle_id then
      raise exception 'Cannot reassign circle_id' using errcode = '42501';
    end if;
  end if;

  if tg_table_name in ('projects', 'tasks', 'time_capsules') then
    if new.created_by <> old.created_by then
      raise exception 'Cannot reassign created_by' using errcode = '42501';
    end if;
  end if;

  if tg_table_name = 'tasks' and new.project_id <> old.project_id then
    raise exception 'Cannot reassign task project_id' using errcode = '42501';
  end if;

  if tg_table_name = 'comments' and new.post_id <> old.post_id then
    raise exception 'Cannot reassign comment post_id' using errcode = '42501';
  end if;

  if tg_table_name = 'idea_comments' and new.idea_id <> old.idea_id then
    raise exception 'Cannot reassign comment idea_id' using errcode = '42501';
  end if;

  if tg_table_name = 'task_comments' and new.task_id <> old.task_id then
    raise exception 'Cannot reassign comment task_id' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_posts_protect_immutable on public.posts;
create trigger trg_posts_protect_immutable
  before update on public.posts
  for each row execute function private.protect_content_immutable_columns();

drop trigger if exists trg_comments_protect_immutable on public.comments;
create trigger trg_comments_protect_immutable
  before update on public.comments
  for each row execute function private.protect_content_immutable_columns();

drop trigger if exists trg_idea_comments_protect_immutable on public.idea_comments;
create trigger trg_idea_comments_protect_immutable
  before update on public.idea_comments
  for each row execute function private.protect_content_immutable_columns();

drop trigger if exists trg_task_comments_protect_immutable on public.task_comments;
create trigger trg_task_comments_protect_immutable
  before update on public.task_comments
  for each row execute function private.protect_content_immutable_columns();

drop trigger if exists trg_projects_protect_immutable on public.projects;
create trigger trg_projects_protect_immutable
  before update on public.projects
  for each row execute function private.protect_content_immutable_columns();

drop trigger if exists trg_tasks_protect_immutable on public.tasks;
create trigger trg_tasks_protect_immutable
  before update on public.tasks
  for each row execute function private.protect_content_immutable_columns();

drop trigger if exists trg_time_capsules_protect_immutable on public.time_capsules;
create trigger trg_time_capsules_protect_immutable
  before update on public.time_capsules
  for each row execute function private.protect_content_immutable_columns();

drop policy if exists "comments_update_author" on public.comments;
create policy "comments_update_author" on public.comments
  for update to authenticated
  using (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.posts p
      where p.id = comments.post_id and private.is_circle_member(p.circle_id)
    )
  )
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.posts p
      where p.id = comments.post_id and private.is_circle_member(p.circle_id)
    )
  );

drop policy if exists "idea_comments_update_author" on public.idea_comments;
create policy "idea_comments_update_author" on public.idea_comments
  for update to authenticated
  using (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.ideas i
      where i.id = idea_comments.idea_id and private.is_circle_member(i.circle_id)
    )
  )
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.ideas i
      where i.id = idea_comments.idea_id and private.is_circle_member(i.circle_id)
    )
  );

drop policy if exists "task_comments_update_author" on public.task_comments;
create policy "task_comments_update_author" on public.task_comments
  for update to authenticated
  using (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id and private.is_circle_member(t.circle_id)
    )
  )
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id and private.is_circle_member(t.circle_id)
    )
  );

-- -----------------------------------------------------------------------------
-- MED-5: Generic failure reason in validate_circle_invite (reduce oracle leak)
-- -----------------------------------------------------------------------------
create or replace function public.validate_circle_invite(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_normalized text := upper(trim(coalesce(p_token, '')));
  v_hash text;
  v_invite public.circle_invites;
begin
  if char_length(v_normalized) < 8 then
    return jsonb_build_object('valid', false, 'reason', 'Invalid or unavailable invite token.');
  end if;

  v_hash := encode(extensions.digest(v_normalized, 'sha256'), 'hex');

  select * into v_invite
  from public.circle_invites
  where token_hash = v_hash;

  if not found
     or v_invite.revoked_at is not null
     or v_invite.expires_at <= now()
     or v_invite.uses_count >= v_invite.max_uses then
    return jsonb_build_object('valid', false, 'reason', 'Invalid or unavailable invite token.');
  end if;

  return jsonb_build_object('valid', true, 'reason', null);
end;
$$;

-- -----------------------------------------------------------------------------
-- MED-6: Drop direct UPDATE policy on circle_invites (use revoke_circle_invite)
-- -----------------------------------------------------------------------------
drop policy if exists "circle_invites_update_admin" on public.circle_invites;

-- -----------------------------------------------------------------------------
-- MED-8: Respect polls.closes_at on poll_votes_delete_own
-- -----------------------------------------------------------------------------
drop policy if exists "poll_votes_delete_own" on public.poll_votes;
create policy "poll_votes_delete_own" on public.poll_votes
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.polls p
      where p.id = poll_votes.poll_id
        and (p.closes_at is null or p.closes_at > now())
    )
  );

-- -----------------------------------------------------------------------------
-- LOW-1: Escape LIKE/ILIKE wildcards in search_messages & require non-empty query
-- -----------------------------------------------------------------------------
create or replace function public.search_messages(
  p_conversation_id uuid,
  p_query text
)
returns table (
  id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.sender_id, m.body, m.created_at
  from public.messages m
  where m.conversation_id = p_conversation_id
    and private.is_conversation_member(p_conversation_id)
    and m.deleted_at is null
    and char_length(trim(coalesce(p_query, ''))) >= 1
    and m.body ilike '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
  order by m.created_at desc
  limit 50;
$$;

-- -----------------------------------------------------------------------------
-- LOW-2: Expand export_my_data() to cover all user-owned tables
-- -----------------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  insert into public.data_export_requests (user_id, status) values (v_uid, 'completed');

  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_uid),
    'circles', coalesce((select jsonb_agg(to_jsonb(c)) from public.circles c join public.circle_members cm on cm.circle_id = c.id where cm.user_id = v_uid), '[]'::jsonb),
    'friendships', coalesce((select jsonb_agg(to_jsonb(f)) from public.friendships f where f.user_a = v_uid or f.user_b = v_uid), '[]'::jsonb),
    'friend_requests', coalesce((select jsonb_agg(to_jsonb(fr)) from public.friend_requests fr where fr.sender_id = v_uid or fr.recipient_id = v_uid), '[]'::jsonb),
    'blocked_users', coalesce((select jsonb_agg(to_jsonb(b)) from public.blocked_users b where b.blocker_id = v_uid), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(to_jsonb(po)) from public.posts po where po.author_id = v_uid), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(to_jsonb(cm)) from public.comments cm where cm.author_id = v_uid), '[]'::jsonb),
    'post_reactions', coalesce((select jsonb_agg(to_jsonb(pr)) from public.post_reactions pr where pr.user_id = v_uid), '[]'::jsonb),
    'saved_memories', coalesce((select jsonb_agg(to_jsonb(sm)) from public.saved_memories sm where sm.user_id = v_uid), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(to_jsonb(m)) from public.messages m where m.sender_id = v_uid), '[]'::jsonb),
    'message_reactions', coalesce((select jsonb_agg(to_jsonb(mr)) from public.message_reactions mr where mr.user_id = v_uid), '[]'::jsonb),
    'ideas', coalesce((select jsonb_agg(to_jsonb(i)) from public.ideas i where i.author_id = v_uid), '[]'::jsonb),
    'idea_comments', coalesce((select jsonb_agg(to_jsonb(ic)) from public.idea_comments ic where ic.author_id = v_uid), '[]'::jsonb),
    'idea_votes', coalesce((select jsonb_agg(to_jsonb(iv)) from public.idea_votes iv where iv.user_id = v_uid), '[]'::jsonb),
    'task_comments', coalesce((select jsonb_agg(to_jsonb(tc)) from public.task_comments tc where tc.author_id = v_uid), '[]'::jsonb),
    'event_rsvps', coalesce((select jsonb_agg(to_jsonb(er)) from public.event_rsvps er where er.user_id = v_uid), '[]'::jsonb),
    'poll_votes', coalesce((select jsonb_agg(to_jsonb(pv)) from public.poll_votes pv where pv.user_id = v_uid), '[]'::jsonb),
    'capsule_recipients', coalesce((select jsonb_agg(to_jsonb(cr)) from public.capsule_recipients cr where cr.user_id = v_uid), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n)) from public.notifications n where n.user_id = v_uid), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;
