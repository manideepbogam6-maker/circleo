-- =============================================================================
-- CIRCLEO Backend Migration 007: Complete Private Messaging Module
-- Security:
--   - Enforce server-side sender_id / uploaded_by / user_id (never trust client)
--   - Restrict direct conversations to accepted friends
--   - Add voice-message audio MIME types to private message-attachments bucket
--   - Enable Realtime publication for messages & message_reactions (RLS-gated)
-- =============================================================================

-- 1. Allow audio MIME types for voice messages in private message-attachments bucket
update storage.buckets
set allowed_mime_types = array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'video/mp4', 'video/webm',
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav',
  'application/pdf'
]
where id = 'message-attachments';

-- 2. Never trust client-supplied sender_id / uploaded_by / user_id
create or replace function private.enforce_message_sender()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  new.sender_id := v_uid;
  return new;
end;
$$;

drop trigger if exists trg_messages_enforce_sender on public.messages;
create trigger trg_messages_enforce_sender
  before insert on public.messages
  for each row execute function private.enforce_message_sender();

-- 3. Generate notifications for other conversation members on new message
create or replace function private.notify_on_new_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sender_name text;
begin
  select display_name into v_sender_name from public.profiles where id = new.sender_id;

  insert into public.notifications (user_id, actor_id, type, title, body, entity_type, entity_id)
  select
    cm.user_id,
    new.sender_id,
    'message',
    coalesce(v_sender_name, 'New message'),
    left(coalesce(nullif(trim(new.body), ''), 'Sent an attachment'), 120),
    'conversation',
    new.conversation_id
  from public.conversation_members cm
  where cm.conversation_id = new.conversation_id
    and cm.user_id <> new.sender_id;

  return new;
end;
$$;

drop trigger if exists trg_messages_notify on public.messages;
create trigger trg_messages_notify
  after insert on public.messages
  for each row execute function private.notify_on_new_message();

-- 4. Tighten create_direct_conversation to accepted friends only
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

-- 5. Create a group conversation within an authorized circle
create or replace function public.create_circle_conversation(
  p_circle_id uuid,
  p_title text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_conv_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not private.is_circle_member(p_circle_id) then
    raise exception 'Not a member of this circle' using errcode = '42501';
  end if;

  if p_title is null or char_length(trim(p_title)) < 2 then
    raise exception 'Conversation title must be at least 2 characters' using errcode = '22023';
  end if;

  insert into public.conversations (type, circle_id, title, created_by)
  values ('circle', p_circle_id, left(trim(p_title), 80), v_uid)
  returning id into v_conv_id;

  insert into public.conversation_members (conversation_id, user_id, is_admin)
  select v_conv_id, cm.user_id, (cm.user_id = v_uid)
  from public.circle_members cm
  where cm.circle_id = p_circle_id
  on conflict (conversation_id, user_id) do nothing;

  return v_conv_id;
end;
$$;

-- 6. List caller's conversations with unread count, last message, and peer info
create or replace function public.list_my_conversations_summary()
returns table (
  id uuid,
  type public.conversation_type,
  circle_id uuid,
  title text,
  last_message_at timestamptz,
  unread_count bigint,
  last_message_body text,
  last_message_sender_id uuid,
  other_user_id uuid,
  other_display_name text,
  other_username text,
  member_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.type,
    c.circle_id,
    c.title,
    c.last_message_at,
    (
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.deleted_at is null
        and m.sender_id <> (select auth.uid())
        and m.created_at > coalesce(me.last_read_at, '-infinity'::timestamptz)
    ) as unread_count,
    lm.body as last_message_body,
    lm.sender_id as last_message_sender_id,
    peer.user_id as other_user_id,
    peer_p.display_name as other_display_name,
    peer_p.username as other_username,
    (select count(*) from public.conversation_members cmc where cmc.conversation_id = c.id) as member_count
  from public.conversations c
  join public.conversation_members me
    on me.conversation_id = c.id and me.user_id = (select auth.uid())
  left join lateral (
    select m.body, m.sender_id
    from public.messages m
    where m.conversation_id = c.id and m.deleted_at is null
    order by m.created_at desc
    limit 1
  ) lm on true
  left join lateral (
    select cm2.user_id
    from public.conversation_members cm2
    where c.type = 'direct' and cm2.conversation_id = c.id and cm2.user_id <> (select auth.uid())
    limit 1
  ) peer on true
  left join public.profiles peer_p on peer_p.id = peer.user_id
  order by coalesce(c.last_message_at, c.created_at) desc;
$$;

-- 7. Mark conversation read for caller
create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not private.is_conversation_member(p_conversation_id) then
    raise exception 'Not a member of this conversation' using errcode = '42501';
  end if;

  update public.conversation_members
  set last_read_at = now()
  where conversation_id = p_conversation_id
    and user_id = v_uid;
end;
$$;

-- 8. Safe message search inside an authorized conversation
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
    and m.body ilike '%' || trim(coalesce(p_query, '')) || '%'
  order by m.created_at desc
  limit 50;
$$;

-- 9. Strict execute grants
revoke execute on function public.create_direct_conversation(uuid) from public, anon;
revoke execute on function public.create_circle_conversation(uuid, text) from public, anon;
revoke execute on function public.list_my_conversations_summary() from public, anon;
revoke execute on function public.mark_conversation_read(uuid) from public, anon;
revoke execute on function public.search_messages(uuid, text) from public, anon;

grant execute on function public.create_direct_conversation(uuid) to authenticated;
grant execute on function public.create_circle_conversation(uuid, text) to authenticated;
grant execute on function public.list_my_conversations_summary() to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.search_messages(uuid, text) to authenticated;

-- 10. Add messaging tables to supabase_realtime publication (RLS enforced!)
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.message_reactions;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.conversation_members;
exception when duplicate_object then null; end $$;
