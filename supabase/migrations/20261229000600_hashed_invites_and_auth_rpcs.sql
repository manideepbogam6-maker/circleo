-- =============================================================================
-- CIRCLEO Backend Migration 006: Hashed Invite Tokens, Friends & Member RPCs
-- Security:
--   - Store ONLY SHA-256 hashes of cryptographically random invite tokens.
--   - Raw tokens are returned ONCE on creation and never persisted.
--   - No public user directory: friend requests match exact username only.
--   - Strict owner/admin role enforcement and anti-escalation guards.
-- =============================================================================

-- 1. Migrate circle_invites from plaintext `code` to SHA-256 `token_hash`
alter table public.circle_invites add column if not exists token_hash text;

update public.circle_invites
set token_hash = encode(extensions.digest(code, 'sha256'), 'hex')
where token_hash is null and code is not null;

alter table public.circle_invites alter column token_hash set not null;

do $$ begin
  alter table public.circle_invites add constraint uq_circle_invites_token_hash unique (token_hash);
exception when duplicate_object then null; end $$;

drop index if exists public.idx_circle_invites_active_code;
alter table public.circle_invites drop column if exists code;

create index if not exists idx_circle_invites_active_hash
  on public.circle_invites(token_hash)
  where revoked_at is null;

-- Add non-secret prefix label so admins can identify invites without knowing the token
alter table public.circle_invites add column if not exists label text;

-- 2. Replace create_circle_invite to generate secure token and store ONLY its hash
drop function if exists public.create_circle_invite(uuid, integer, integer);

create or replace function public.create_circle_invite(
  p_circle_id uuid,
  p_expires_in_hours integer default 72,
  p_max_uses integer default 1,
  p_label text default null
)
returns table (
  id uuid,
  circle_id uuid,
  raw_token text,
  max_uses integer,
  expires_at timestamptz,
  label text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_raw_token text;
  v_hash text;
  v_invite_id uuid;
  v_max integer := greatest(1, least(coalesce(p_max_uses, 1), 50));
  v_expires timestamptz := now() + make_interval(hours => greatest(1, least(coalesce(p_expires_in_hours, 72), 720)));
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not private.is_circle_admin(p_circle_id) then
    raise exception 'Only circle admins can create invites' using errcode = '42501';
  end if;

  -- 128-bit cryptographically secure random token
  v_raw_token := 'CRCL-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));
  v_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  insert into public.circle_invites (circle_id, created_by, token_hash, max_uses, expires_at, label)
  values (p_circle_id, v_uid, v_hash, v_max, v_expires, nullif(trim(p_label), ''))
  returning public.circle_invites.id into v_invite_id;

  perform private.log_audit_event(v_uid, p_circle_id, 'invite.created', 'circle_invite', v_invite_id, jsonb_build_object('max_uses', v_max));

  return query select v_invite_id, p_circle_id, v_raw_token, v_max, v_expires, nullif(trim(p_label), '');
end;
$$;

-- 3. Validate an invite token without leaking private circle info
--    Safe for gated sign-up flow: returns only { valid, reason }.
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
    return jsonb_build_object('valid', false, 'reason', 'Invalid invite token format.');
  end if;

  v_hash := encode(extensions.digest(v_normalized, 'sha256'), 'hex');

  select * into v_invite
  from public.circle_invites
  where token_hash = v_hash;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'Invite token not found.');
  end if;

  if v_invite.revoked_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'This invite has been revoked.');
  end if;

  if v_invite.expires_at <= now() then
    return jsonb_build_object('valid', false, 'reason', 'This invite has expired.');
  end if;

  if v_invite.uses_count >= v_invite.max_uses then
    return jsonb_build_object('valid', false, 'reason', 'This invite has already been used.');
  end if;

  return jsonb_build_object('valid', true, 'reason', null);
end;
$$;

-- 4. Replace redeem_circle_invite to validate hashed token atomically
drop function if exists public.redeem_circle_invite(text);

create or replace function public.redeem_circle_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_normalized text := upper(trim(coalesce(p_token, '')));
  v_hash text;
  v_invite public.circle_invites;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if char_length(v_normalized) < 8 then
    raise exception 'Invalid invite token' using errcode = '22023';
  end if;

  v_hash := encode(extensions.digest(v_normalized, 'sha256'), 'hex');

  select * into v_invite
  from public.circle_invites
  where token_hash = v_hash
  for update;

  if not found then
    raise exception 'Invalid invite token' using errcode = '22023';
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

-- 5. Revoke an invite (admin/owner only)
create or replace function public.revoke_circle_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_circle_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select circle_id into v_circle_id
  from public.circle_invites
  where id = p_invite_id;

  if v_circle_id is null or not private.is_circle_admin(v_circle_id) then
    raise exception 'Not authorized to revoke this invite' using errcode = '42501';
  end if;

  update public.circle_invites
  set revoked_at = now()
  where id = p_invite_id and revoked_at is null;

  perform private.log_audit_event(v_uid, v_circle_id, 'invite.revoked', 'circle_invite', p_invite_id, '{}'::jsonb);
end;
$$;

-- 6. Send friend request by exact username (NO public directory exposure)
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

-- 7. Remove a friend (deletes canonical friendship row)
create or replace function public.remove_friend(p_friend_user_id uuid)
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

  delete from public.friendships
  where user_a = least(v_uid, p_friend_user_id)
    and user_b = greatest(v_uid, p_friend_user_id);
end;
$$;

-- 8. Update circle member role (owner only; prevents self-demotion)
create or replace function public.update_circle_member_role(
  p_circle_id uuid,
  p_target_user_id uuid,
  p_new_role public.circle_role
)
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

  if not private.is_circle_owner(p_circle_id) then
    raise exception 'Only the circle owner can change member roles' using errcode = '42501';
  end if;

  if p_new_role = 'owner' then
    raise exception 'Ownership transfer must be performed explicitly' using errcode = '22023';
  end if;

  if p_target_user_id = v_uid then
    raise exception 'Owner cannot demote themselves' using errcode = '22023';
  end if;

  update public.circle_members
  set role = p_new_role
  where circle_id = p_circle_id and user_id = p_target_user_id;

  perform private.log_audit_event(
    v_uid, p_circle_id, 'member.role_updated', 'circle_member', p_target_user_id,
    jsonb_build_object('role', p_new_role)
  );
end;
$$;

-- 9. Remove member or leave circle (prevents sole owner abandoning circle)
create or replace function public.remove_or_leave_circle(
  p_circle_id uuid,
  p_target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target_role public.circle_role;
  v_is_self boolean := (p_target_user_id = (select auth.uid()));
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select role into v_target_role
  from public.circle_members
  where circle_id = p_circle_id and user_id = p_target_user_id;

  if v_target_role is null then
    raise exception 'Member not found in circle' using errcode = '22023';
  end if;

  if v_is_self and v_target_role = 'owner' then
    raise exception 'Circle owner cannot leave. Delete the circle instead.' using errcode = '22023';
  end if;

  if not v_is_self then
    if v_target_role = 'owner' then
      raise exception 'Cannot remove the circle owner' using errcode = '42501';
    end if;
    if v_target_role = 'admin' and not private.is_circle_owner(p_circle_id) then
      raise exception 'Only the circle owner can remove admins' using errcode = '42501';
    end if;
    if not private.is_circle_admin(p_circle_id) then
      raise exception 'Not authorized to remove members' using errcode = '42501';
    end if;
  end if;

  delete from public.circle_members
  where circle_id = p_circle_id and user_id = p_target_user_id;

  perform private.log_audit_event(
    v_uid, p_circle_id,
    case when v_is_self then 'member.left' else 'member.removed' end,
    'circle_member', p_target_user_id, '{}'::jsonb
  );
end;
$$;

-- 10. Safe read RPCs for members, friends, and requests
create or replace function public.list_circle_members_with_profiles(p_circle_id uuid)
returns table (
  user_id uuid,
  role public.circle_role,
  joined_at timestamptz,
  display_name text,
  username text,
  avatar_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select cm.user_id, cm.role, cm.joined_at, p.display_name, p.username, p.avatar_path
  from public.circle_members cm
  join public.profiles p on p.id = cm.user_id
  where cm.circle_id = p_circle_id
    and private.is_circle_member(p_circle_id)
  order by
    case cm.role when 'owner' then 0 when 'admin' then 1 else 2 end,
    cm.joined_at asc;
$$;

create or replace function public.list_my_friends()
returns table (
  friendship_id uuid,
  friend_id uuid,
  display_name text,
  username text,
  avatar_path text,
  since timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    f.id,
    case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end,
    p.display_name,
    p.username,
    p.avatar_path,
    f.created_at
  from public.friendships f
  join public.profiles p on p.id = case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end
  where f.user_a = (select auth.uid()) or f.user_b = (select auth.uid())
  order by p.display_name asc;
$$;

create or replace function public.list_my_friend_requests()
returns table (
  id uuid,
  direction text,
  other_user_id uuid,
  display_name text,
  username text,
  message text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    fr.id,
    case when fr.recipient_id = (select auth.uid()) then 'incoming' else 'outgoing' end,
    case when fr.recipient_id = (select auth.uid()) then fr.sender_id else fr.recipient_id end,
    p.display_name,
    p.username,
    fr.message,
    fr.created_at
  from public.friend_requests fr
  join public.profiles p on p.id = case when fr.recipient_id = (select auth.uid()) then fr.sender_id else fr.recipient_id end
  where fr.status = 'pending'
    and (fr.sender_id = (select auth.uid()) or fr.recipient_id = (select auth.uid()))
  order by fr.created_at desc;
$$;

-- Strict execute grants
revoke execute on function public.create_circle_invite(uuid, integer, integer, text) from public, anon;
revoke execute on function public.redeem_circle_invite(text) from public, anon;
revoke execute on function public.revoke_circle_invite(uuid) from public, anon;
revoke execute on function public.send_friend_request_by_username(text, text) from public, anon;
revoke execute on function public.remove_friend(uuid) from public, anon;
revoke execute on function public.update_circle_member_role(uuid, uuid, public.circle_role) from public, anon;
revoke execute on function public.remove_or_leave_circle(uuid, uuid) from public, anon;
revoke execute on function public.list_circle_members_with_profiles(uuid) from public, anon;
revoke execute on function public.list_my_friends() from public, anon;
revoke execute on function public.list_my_friend_requests() from public, anon;

grant execute on function public.validate_circle_invite(text) to anon, authenticated;
grant execute on function public.create_circle_invite(uuid, integer, integer, text) to authenticated;
grant execute on function public.redeem_circle_invite(text) to authenticated;
grant execute on function public.revoke_circle_invite(uuid) to authenticated;
grant execute on function public.send_friend_request_by_username(text, text) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.update_circle_member_role(uuid, uuid, public.circle_role) to authenticated;
grant execute on function public.remove_or_leave_circle(uuid, uuid) to authenticated;
grant execute on function public.list_circle_members_with_profiles(uuid) to authenticated;
grant execute on function public.list_my_friends() to authenticated;
grant execute on function public.list_my_friend_requests() to authenticated;
