-- =============================================================================
-- CIRCLEO Backend Migration 012: Notifications, User Blocks, Reports,
-- Data Export, and Account Deletion
-- =============================================================================

-- 1. Blocked users (strictly private to blocker)
create table if not exists public.blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint chk_block_not_self check (blocker_id <> blocked_id),
  constraint uq_blocked_pair unique (blocker_id, blocked_id)
);

create index if not exists idx_blocked_users_blocker on public.blocked_users(blocker_id);
create index if not exists idx_blocked_users_blocked on public.blocked_users(blocked_id);

alter table public.blocked_users enable row level security;
revoke all on public.blocked_users from anon;

create policy "blocked_users_select_own" on public.blocked_users
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy "blocked_users_insert_own" on public.blocked_users
  for insert to authenticated with check (blocker_id = (select auth.uid()) and blocked_id <> (select auth.uid()));
create policy "blocked_users_delete_own" on public.blocked_users
  for delete to authenticated using (blocker_id = (select auth.uid()));

-- 2. User reports
create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 2 and 120),
  details text check (details is null or char_length(details) <= 1000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  constraint chk_user_report_not_self check (reporter_id <> reported_user_id)
);

create index if not exists idx_user_reports_reporter on public.user_reports(reporter_id);
create index if not exists idx_user_reports_reported on public.user_reports(reported_user_id);

alter table public.user_reports enable row level security;
revoke all on public.user_reports from anon;

create policy "user_reports_select_own" on public.user_reports
  for select to authenticated using (reporter_id = (select auth.uid()));
create policy "user_reports_insert_own" on public.user_reports
  for insert to authenticated with check (reporter_id = (select auth.uid()) and reported_user_id <> (select auth.uid()));

-- 3. Data export requests
create table if not exists public.data_export_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'completed' check (status in ('pending', 'completed', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_data_export_user on public.data_export_requests(user_id, created_at desc);

alter table public.data_export_requests enable row level security;
revoke all on public.data_export_requests from anon;

create policy "data_export_select_own" on public.data_export_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy "data_export_insert_own" on public.data_export_requests
  for insert to authenticated with check (user_id = (select auth.uid()));

-- 4. Triggers for memory comments & reactions notifications
create or replace function private.notify_on_post_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts;
  v_actor_name text;
begin
  select * into v_post from public.posts where id = new.post_id;
  if not found or v_post.author_id = new.author_id then
    return new;
  end if;
  select display_name into v_actor_name from public.profiles where id = new.author_id;
  insert into public.notifications (user_id, actor_id, circle_id, type, title, body, entity_type, entity_id)
  values (v_post.author_id, new.author_id, v_post.circle_id, 'post_comment', coalesce(v_actor_name, 'A member') || ' commented on your memory', left(new.body, 140), 'post', v_post.id);
  return new;
end;
$$;

drop trigger if exists trg_comments_notify on public.comments;
create trigger trg_comments_notify
  after insert on public.comments
  for each row execute function private.notify_on_post_comment();

create or replace function private.notify_on_post_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts;
  v_actor_name text;
begin
  select * into v_post from public.posts where id = new.post_id;
  if not found or v_post.author_id = new.user_id then
    return new;
  end if;
  select display_name into v_actor_name from public.profiles where id = new.user_id;
  insert into public.notifications (user_id, actor_id, circle_id, type, title, body, entity_type, entity_id)
  values (v_post.author_id, new.user_id, v_post.circle_id, 'post_reaction', coalesce(v_actor_name, 'A member') || ' reacted ' || new.emoji || ' to your memory', null, 'post', v_post.id);
  return new;
end;
$$;

drop trigger if exists trg_post_reactions_notify on public.post_reactions;
create trigger trg_post_reactions_notify
  after insert on public.post_reactions
  for each row execute function private.notify_on_post_reaction();

-- 5. Export caller's own data bundle (logs request row)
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
    'posts', coalesce((select jsonb_agg(to_jsonb(po)) from public.posts po where po.author_id = v_uid), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(to_jsonb(m)) from public.messages m where m.sender_id = v_uid), '[]'::jsonb),
    'ideas', coalesce((select jsonb_agg(to_jsonb(i)) from public.ideas i where i.author_id = v_uid), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n)) from public.notifications n where n.user_id = v_uid), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- 6. Safe account deletion (deletes caller's auth.users row)
create or replace function public.delete_my_account()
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

  -- Clean up conversations created by caller before deleting auth user
  delete from public.conversations where created_by = v_uid;
  -- Clean up circles created by caller
  delete from public.circles where created_by = v_uid;
  -- Cascade deletes profile and all owned records
  delete from auth.users where id = v_uid;
end;
$$;

-- 7. Block user by exact username (no directory exposure)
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

  select id into v_target from public.profiles where lower(username) = lower(trim(coalesce(p_username, '')));
  if v_target is null then
    raise exception 'No member found with that username' using errcode = '22023';
  end if;
  if v_target = v_uid then
    raise exception 'Cannot block yourself' using errcode = '22023';
  end if;

  insert into public.blocked_users (blocker_id, blocked_id)
  values (v_uid, v_target)
  on conflict (blocker_id, blocked_id) do nothing;

  -- Remove any existing friendship
  delete from public.friendships
  where user_a = least(v_uid, v_target) and user_b = greatest(v_uid, v_target);
end;
$$;

-- 8. List blocked users with safe profile fields
create or replace function public.list_blocked_users()
returns table (
  id uuid,
  blocked_id uuid,
  display_name text,
  username text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.blocked_id, p.display_name, p.username, b.created_at
  from public.blocked_users b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = (select auth.uid())
  order by b.created_at desc;
$$;

-- 9. Realtime notifications
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; end $$;

revoke execute on function public.export_my_data() from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
revoke execute on function public.block_user_by_username(text) from public, anon;
revoke execute on function public.list_blocked_users() from public, anon;

grant execute on function public.export_my_data() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.block_user_by_username(text) to authenticated;
grant execute on function public.list_blocked_users() to authenticated;
