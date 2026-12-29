-- =============================================================================
-- CIRCLEO Backend Migration 011: Time Capsules & Circle Events/Polls
-- Security:
--   - Unlock conditions enforced strictly on Postgres server clock `now()`.
--   - Locked capsule `message` and `capsule_media` rows/URLs are NEVER exposed
--     to recipients before `unlock_at <= now()`.
-- =============================================================================

-- 1. Capsule media table (strictly gated by private.can_view_capsule)
create table if not exists public.capsule_media (
  id uuid primary key default gen_random_uuid(),
  capsule_id uuid not null references public.time_capsules(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  created_at timestamptz not null default now()
);

create index if not exists idx_capsule_media_capsule on public.capsule_media(capsule_id);
create index if not exists idx_capsule_media_circle on public.capsule_media(circle_id);
create index if not exists idx_capsule_media_uploader on public.capsule_media(uploaded_by);

alter table public.capsule_media enable row level security;
revoke all on public.capsule_media from anon;

create policy "capsule_media_select_authorized" on public.capsule_media
  for select to authenticated
  using (private.can_view_capsule(capsule_id));

create policy "capsule_media_insert_creator" on public.capsule_media
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.is_circle_member(circle_id)
    and private.is_capsule_creator(capsule_id)
  );

create policy "capsule_media_delete_creator" on public.capsule_media
  for delete to authenticated
  using (uploaded_by = (select auth.uid()) or private.is_circle_admin(circle_id));

-- 2. Capsule summary RPC (NEVER exposes message while locked to non-creator)
create or replace function public.list_time_capsules_summary()
returns table (
  id uuid,
  circle_id uuid,
  circle_name text,
  created_by uuid,
  creator_display_name text,
  title text,
  message text,
  unlock_at timestamptz,
  server_now timestamptz,
  is_unlocked boolean,
  recipient_count bigint,
  media_count bigint,
  my_opened_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    tc.id,
    tc.circle_id,
    c.name as circle_name,
    tc.created_by,
    p.display_name as creator_display_name,
    tc.title,
    case
      when tc.created_by = (select auth.uid()) or tc.unlock_at <= now() then tc.message
      else null
    end as message,
    tc.unlock_at,
    now() as server_now,
    (tc.unlock_at <= now()) as is_unlocked,
    (select count(*) from public.capsule_recipients cr where cr.capsule_id = tc.id) as recipient_count,
    (select count(*) from public.capsule_media cm where cm.capsule_id = tc.id) as media_count,
    (select cr.opened_at from public.capsule_recipients cr where cr.capsule_id = tc.id and cr.user_id = (select auth.uid()) limit 1) as my_opened_at,
    tc.created_at
  from public.time_capsules tc
  join public.circles c on c.id = tc.circle_id
  join public.profiles p on p.id = tc.created_by
  where tc.created_by = (select auth.uid())
     or private.is_circle_member(tc.circle_id)
     or private.is_capsule_recipient(tc.id)
  order by tc.unlock_at asc;
$$;

-- 3. Mark capsule opened & notify unlocked recipients (idempotent)
create or replace function public.mark_capsule_opened(p_capsule_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tc public.time_capsules;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_tc from public.time_capsules where id = p_capsule_id;
  if not found or v_tc.unlock_at > now() then
    raise exception 'Capsule is still locked' using errcode = '42501';
  end if;

  if not private.can_view_capsule(p_capsule_id) then
    raise exception 'Not authorized to open this capsule' using errcode = '42501';
  end if;

  insert into public.capsule_recipients (capsule_id, user_id, opened_at)
  values (p_capsule_id, v_uid, now())
  on conflict (capsule_id, user_id) do update set opened_at = coalesce(public.capsule_recipients.opened_at, now());
end;
$$;

-- 4. Events summary RPC with RSVP counts
create or replace function public.list_events_with_summary(p_circle_id uuid default null)
returns table (
  id uuid,
  circle_id uuid,
  circle_name text,
  created_by uuid,
  creator_display_name text,
  title text,
  description text,
  location text,
  starts_at timestamptz,
  ends_at timestamptz,
  going_count bigint,
  maybe_count bigint,
  not_going_count bigint,
  my_rsvp public.rsvp_status,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    e.id,
    e.circle_id,
    c.name as circle_name,
    e.created_by,
    p.display_name as creator_display_name,
    e.title,
    e.description,
    e.location,
    e.starts_at,
    e.ends_at,
    (select count(*) from public.event_rsvps r where r.event_id = e.id and r.status = 'going') as going_count,
    (select count(*) from public.event_rsvps r where r.event_id = e.id and r.status = 'maybe') as maybe_count,
    (select count(*) from public.event_rsvps r where r.event_id = e.id and r.status = 'not_going') as not_going_count,
    (select r.status from public.event_rsvps r where r.event_id = e.id and r.user_id = (select auth.uid()) limit 1) as my_rsvp,
    e.created_at
  from public.events e
  join public.circles c on c.id = e.circle_id
  join public.profiles p on p.id = e.created_by
  where private.is_circle_member(e.circle_id)
    and (p_circle_id is null or e.circle_id = p_circle_id)
  order by e.starts_at asc;
$$;

-- 5. Send event reminders to circle members (creator or admin only)
create or replace function public.send_event_reminder(p_event_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ev public.events;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_ev from public.events where id = p_event_id;
  if not found or (v_ev.created_by <> v_uid and not private.is_circle_admin(v_ev.circle_id)) then
    raise exception 'Not authorized to send reminders for this event' using errcode = '42501';
  end if;

  insert into public.notifications (user_id, actor_id, circle_id, type, title, body, entity_type, entity_id)
  select
    cm.user_id,
    v_uid,
    v_ev.circle_id,
    'event_invite',
    'Event reminder: ' || left(v_ev.title, 100),
    to_char(v_ev.starts_at, 'YYYY-MM-DD HH24:MI UTC'),
    'event',
    v_ev.id
  from public.circle_members cm
  where cm.circle_id = v_ev.circle_id
    and cm.user_id <> v_uid;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 6. Polls with aggregated option results RPC
create or replace function public.list_polls_with_results(p_circle_id uuid default null)
returns table (
  id uuid,
  circle_id uuid,
  circle_name text,
  created_by uuid,
  question text,
  closes_at timestamptz,
  allow_multiple boolean,
  total_votes bigint,
  options jsonb,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    po.id,
    po.circle_id,
    c.name as circle_name,
    po.created_by,
    po.question,
    po.closes_at,
    po.allow_multiple,
    (select count(*) from public.poll_votes pv where pv.poll_id = po.id) as total_votes,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', opt.id,
          'label', opt.label,
          'vote_count', (select count(*) from public.poll_votes pv where pv.option_id = opt.id),
          'voted_by_me', exists (select 1 from public.poll_votes pv where pv.option_id = opt.id and pv.user_id = (select auth.uid()))
        )
        order by opt.sort_order asc
      )
      from public.poll_options opt
      where opt.poll_id = po.id
    ), '[]'::jsonb) as options,
    po.created_at
  from public.polls po
  join public.circles c on c.id = po.circle_id
  where private.is_circle_member(po.circle_id)
    and (p_circle_id is null or po.circle_id = p_circle_id)
  order by po.created_at desc;
$$;

revoke execute on function public.list_time_capsules_summary() from public, anon;
revoke execute on function public.mark_capsule_opened(uuid) from public, anon;
revoke execute on function public.list_events_with_summary(uuid) from public, anon;
revoke execute on function public.send_event_reminder(uuid) from public, anon;
revoke execute on function public.list_polls_with_results(uuid) from public, anon;

grant execute on function public.list_time_capsules_summary() to authenticated;
grant execute on function public.mark_capsule_opened(uuid) to authenticated;
grant execute on function public.list_events_with_summary(uuid) to authenticated;
grant execute on function public.send_event_reminder(uuid) to authenticated;
grant execute on function public.list_polls_with_results(uuid) to authenticated;
