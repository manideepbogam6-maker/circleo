-- =============================================================================
-- CIRCLEO Backend Migration 008: Memory Wall Enhancements
-- Adds saved_memories, content_reports, server-enforced authorship triggers,
-- and circle-scoped memory wall RPC. Zero public feeds.
-- =============================================================================

do $$ begin
  create type public.report_status as enum ('open', 'reviewed', 'dismissed', 'actioned');
exception when duplicate_object then null; end $$;

-- 1. Saved / Favorite Memories
create table if not exists public.saved_memories (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint uq_saved_memory unique (post_id, user_id)
);

create index if not exists idx_saved_memories_user on public.saved_memories(user_id, created_at desc);
create index if not exists idx_saved_memories_post on public.saved_memories(post_id);

alter table public.saved_memories enable row level security;
revoke all on public.saved_memories from anon;

create policy "saved_memories_select_own" on public.saved_memories
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "saved_memories_insert_member" on public.saved_memories
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.posts p
      where p.id = saved_memories.post_id
        and private.is_circle_member(p.circle_id)
    )
  );

create policy "saved_memories_delete_own" on public.saved_memories
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- 2. Content Reports
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 2 and 120),
  details text check (details is null or char_length(details) <= 1000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now()
);

create index if not exists idx_content_reports_circle on public.content_reports(circle_id, status, created_at desc);
create index if not exists idx_content_reports_post on public.content_reports(post_id);
create index if not exists idx_content_reports_reporter on public.content_reports(reporter_id);

alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon;

create policy "content_reports_select_own_or_admin" on public.content_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "content_reports_insert_member" on public.content_reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and private.is_circle_member(circle_id)
    and exists (
      select 1 from public.posts p
      where p.id = content_reports.post_id
        and p.circle_id = content_reports.circle_id
    )
  );

create policy "content_reports_update_admin" on public.content_reports
  for update to authenticated
  using (private.is_circle_admin(circle_id))
  with check (private.is_circle_admin(circle_id));

-- 3. Server-enforced authorship triggers (never trust client-supplied author_id / user_id)
create or replace function private.enforce_author_id()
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
  new.author_id := v_uid;
  return new;
end;
$$;

drop trigger if exists trg_posts_enforce_author on public.posts;
create trigger trg_posts_enforce_author
  before insert on public.posts
  for each row execute function private.enforce_author_id();

drop trigger if exists trg_comments_enforce_author on public.comments;
create trigger trg_comments_enforce_author
  before insert on public.comments
  for each row execute function private.enforce_author_id();

-- 4. Strictly circle-scoped Memory Wall RPC
create or replace function public.list_memory_wall(
  p_circle_id uuid default null,
  p_saved_only boolean default false
)
returns table (
  id uuid,
  circle_id uuid,
  circle_name text,
  author_id uuid,
  author_display_name text,
  author_username text,
  body text,
  is_memory_pinned boolean,
  is_saved boolean,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.circle_id,
    c.name as circle_name,
    p.author_id,
    prof.display_name as author_display_name,
    prof.username as author_username,
    p.body,
    p.is_memory_pinned,
    exists (
      select 1 from public.saved_memories sm
      where sm.post_id = p.id and sm.user_id = (select auth.uid())
    ) as is_saved,
    p.created_at,
    p.updated_at
  from public.posts p
  join public.circles c on c.id = p.circle_id
  join public.profiles prof on prof.id = p.author_id
  where private.is_circle_member(p.circle_id)
    and (p_circle_id is null or p.circle_id = p_circle_id)
    and (
      not coalesce(p_saved_only, false)
      or exists (
        select 1 from public.saved_memories sm
        where sm.post_id = p.id and sm.user_id = (select auth.uid())
      )
    )
  order by p.created_at desc
  limit 100;
$$;

-- 5. Fetch comments with safe author fields for authorized posts
create or replace function public.list_post_comments_with_authors(p_post_id uuid)
returns table (
  id uuid,
  post_id uuid,
  author_id uuid,
  author_display_name text,
  author_username text,
  body text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    cm.id,
    cm.post_id,
    cm.author_id,
    prof.display_name,
    prof.username,
    cm.body,
    cm.created_at
  from public.comments cm
  join public.posts p on p.id = cm.post_id
  join public.profiles prof on prof.id = cm.author_id
  where cm.post_id = p_post_id
    and private.is_circle_member(p.circle_id)
  order by cm.created_at asc;
$$;

revoke execute on function public.list_memory_wall(uuid, boolean) from public, anon;
revoke execute on function public.list_post_comments_with_authors(uuid) from public, anon;
grant execute on function public.list_memory_wall(uuid, boolean) to authenticated;
grant execute on function public.list_post_comments_with_authors(uuid) to authenticated;
