-- =============================================================================
-- CIRCLEO Backend Migration 002: Internal Helpers & Trusted RPC Functions
-- =============================================================================

-- Auto-create profile row on auth.users signup
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(coalesce(new.email, 'Member'), '@', 1)
  );
  insert into public.profiles (id, display_name)
  values (new.id, left(v_display_name, 60))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Append-only audit log writer (internal only)
create or replace function private.log_audit_event(
  p_actor_id uuid,
  p_circle_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, circle_id, action, entity_type, entity_id, metadata)
  values (p_actor_id, p_circle_id, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
$$;

-- =============================================================================
-- MEMBERSHIP & ACCESS HELPERS (non-exposed private schema)
-- =============================================================================
create or replace function private.is_circle_member(p_circle_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.circle_members cm
    where cm.circle_id = p_circle_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_circle_admin(p_circle_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.circle_members cm
    where cm.circle_id = p_circle_id
      and cm.user_id = (select auth.uid())
      and cm.role in ('owner', 'admin')
  );
$$;

create or replace function private.is_circle_owner(p_circle_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.circle_members cm
    where cm.circle_id = p_circle_id
      and cm.user_id = (select auth.uid())
      and cm.role = 'owner'
  );
$$;

create or replace function private.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_friend(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.friendships f
    where f.user_a = least((select auth.uid()), p_other_user_id)
      and f.user_b = greatest((select auth.uid()), p_other_user_id)
  );
$$;

create or replace function private.shares_circle_with(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.circle_members m1
    join public.circle_members m2 on m1.circle_id = m2.circle_id
    where m1.user_id = (select auth.uid())
      and m2.user_id = p_other_user_id
  );
$$;

create or replace function private.can_view_capsule(p_capsule_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.time_capsules tc
    where tc.id = p_capsule_id
      and (
        tc.created_by = (select auth.uid())
        or (
          tc.unlock_at <= now()
          and (
            private.is_circle_member(tc.circle_id)
            or exists (
              select 1
              from public.capsule_recipients cr
              where cr.capsule_id = tc.id
                and cr.user_id = (select auth.uid())
            )
          )
        )
      )
  );
$$;

-- Helper grants (only authenticated users can invoke membership checks used by RLS)
revoke all on all functions in schema private from public;
grant execute on function private.is_circle_member(uuid) to authenticated;
grant execute on function private.is_circle_admin(uuid) to authenticated;
grant execute on function private.is_circle_owner(uuid) to authenticated;
grant execute on function private.is_conversation_member(uuid) to authenticated;
grant execute on function private.is_friend(uuid) to authenticated;
grant execute on function private.shares_circle_with(uuid) to authenticated;
grant execute on function private.can_view_capsule(uuid) to authenticated;

-- Keep conversations.last_message_at updated on new message
create or replace function private.touch_conversation_last_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
  set last_message_at = new.created_at,
      updated_at = now()
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_messages_touch_conversation on public.messages;
create trigger trg_messages_touch_conversation
  after insert on public.messages
  for each row execute function private.touch_conversation_last_message();

-- =============================================================================
-- TRUSTED PUBLIC RPCs (strict auth.uid() checks + empty search_path)
-- =============================================================================

-- 1. Create a circle and atomically assign caller as owner
create or replace function public.create_circle_with_owner(
  p_name text,
  p_description text default null
)
returns public.circles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_circle public.circles;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_name is null or char_length(trim(p_name)) < 2 then
    raise exception 'Circle name must be at least 2 characters' using errcode = '22023';
  end if;

  insert into public.circles (name, description, created_by)
  values (trim(p_name), nullif(trim(p_description), ''), v_uid)
  returning * into v_circle;

  insert into public.circle_members (circle_id, user_id, role)
  values (v_circle.id, v_uid, 'owner');

  perform private.log_audit_event(v_uid, v_circle.id, 'circle.created', 'circle', v_circle.id, '{}'::jsonb);

  return v_circle;
end;
$$;

-- 2. Generate a single- or multi-use invite code (admin/owner only)
create or replace function public.create_circle_invite(
  p_circle_id uuid,
  p_expires_in_hours integer default 72,
  p_max_uses integer default 1
)
returns public.circle_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text;
  v_invite public.circle_invites;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not private.is_circle_admin(p_circle_id) then
    raise exception 'Only circle admins can create invites' using errcode = '42501';
  end if;

  v_code := 'CRCL-' || upper(encode(extensions.gen_random_bytes(6), 'hex'));

  insert into public.circle_invites (circle_id, created_by, code, max_uses, expires_at)
  values (
    p_circle_id,
    v_uid,
    v_code,
    greatest(1, least(coalesce(p_max_uses, 1), 50)),
    now() + make_interval(hours => greatest(1, least(coalesce(p_expires_in_hours, 72), 720)))
  )
  returning * into v_invite;

  perform private.log_audit_event(v_uid, p_circle_id, 'invite.created', 'circle_invite', v_invite.id, '{}'::jsonb);

  return v_invite;
end;
$$;

-- 3. Redeem an active invite code atomically
create or replace function public.redeem_circle_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invite public.circle_invites;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_invite
  from public.circle_invites
  where code = upper(trim(p_code))
  for update;

  if not found then
    raise exception 'Invalid invite code' using errcode = '22023';
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'Invite has been revoked' using errcode = '22023';
  end if;

  if v_invite.expires_at <= now() then
    raise exception 'Invite has expired' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.circle_members
    where circle_id = v_invite.circle_id and user_id = v_uid
  ) then
    return v_invite.circle_id;
  end if;

  if v_invite.uses_count >= v_invite.max_uses then
    raise exception 'Invite has reached its usage limit' using errcode = '22023';
  end if;

  insert into public.circle_members (circle_id, user_id, role)
  values (v_invite.circle_id, v_uid, 'member');

  update public.circle_invites
  set uses_count = uses_count + 1
  where id = v_invite.id;

  perform private.log_audit_event(v_uid, v_invite.circle_id, 'invite.redeemed', 'circle_invite', v_invite.id, '{}'::jsonb);

  return v_invite.circle_id;
end;
$$;

-- 4. Accept or decline a friend request atomically
create or replace function public.respond_to_friend_request(
  p_request_id uuid,
  p_accept boolean
)
returns public.friend_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_req public.friend_requests;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_req
  from public.friend_requests
  where id = p_request_id
  for update;

  if not found or v_req.recipient_id <> v_uid then
    raise exception 'Friend request not found or unauthorized' using errcode = '42501';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Friend request already handled' using errcode = '22023';
  end if;

  update public.friend_requests
  set status = case when p_accept then 'accepted'::public.friend_request_status else 'declined'::public.friend_request_status end,
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  if p_accept then
    insert into public.friendships (user_a, user_b)
    values (least(v_req.sender_id, v_req.recipient_id), greatest(v_req.sender_id, v_req.recipient_id))
    on conflict (user_a, user_b) do nothing;

    insert into public.notifications (user_id, actor_id, type, title, entity_type, entity_id)
    values (v_req.sender_id, v_uid, 'friend_accepted', 'Friend request accepted', 'friendship', v_req.id);
  end if;

  return v_req;
end;
$$;

-- 5. Create or fetch a direct conversation between friends / circle peers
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

  if not (private.is_friend(p_other_user_id) or private.shares_circle_with(p_other_user_id)) then
    raise exception 'You can only message friends or members of shared circles' using errcode = '42501';
  end if;

  select allow_direct_messages into v_allow_dm
  from public.profiles
  where id = p_other_user_id;

  if not coalesce(v_allow_dm, false) then
    raise exception 'This user is not accepting direct messages' using errcode = '42501';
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

-- 6. Cast poll vote safely respecting allow_multiple and closes_at
create or replace function public.cast_poll_vote(
  p_poll_id uuid,
  p_option_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_poll public.polls;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_poll
  from public.polls
  where id = p_poll_id;

  if not found or not private.is_circle_member(v_poll.circle_id) then
    raise exception 'Not authorized to vote on this poll' using errcode = '42501';
  end if;

  if v_poll.closes_at is not null and v_poll.closes_at <= now() then
    raise exception 'Poll is closed' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.poll_options
    where id = p_option_id and poll_id = p_poll_id
  ) then
    raise exception 'Invalid poll option' using errcode = '22023';
  end if;

  if not v_poll.allow_multiple then
    delete from public.poll_votes
    where poll_id = p_poll_id and user_id = v_uid;
  end if;

  insert into public.poll_votes (poll_id, option_id, user_id)
  values (p_poll_id, p_option_id, v_uid)
  on conflict (poll_id, option_id, user_id) do nothing;
end;
$$;

-- Restrict execute privileges on trusted RPCs strictly to authenticated users
revoke execute on function public.create_circle_with_owner(text, text) from public, anon;
revoke execute on function public.create_circle_invite(uuid, integer, integer) from public, anon;
revoke execute on function public.redeem_circle_invite(text) from public, anon;
revoke execute on function public.respond_to_friend_request(uuid, boolean) from public, anon;
revoke execute on function public.create_direct_conversation(uuid) from public, anon;
revoke execute on function public.cast_poll_vote(uuid, uuid) from public, anon;

grant execute on function public.create_circle_with_owner(text, text) to authenticated;
grant execute on function public.create_circle_invite(uuid, integer, integer) to authenticated;
grant execute on function public.redeem_circle_invite(text) to authenticated;
grant execute on function public.respond_to_friend_request(uuid, boolean) to authenticated;
grant execute on function public.create_direct_conversation(uuid) to authenticated;
grant execute on function public.cast_poll_vote(uuid, uuid) to authenticated;
