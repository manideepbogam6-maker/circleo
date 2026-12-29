-- =============================================================================
-- CIRCLEO Backend Migration 009: Idea Space Module
-- Adds idea_status, category, idea_attachments, private storage bucket,
-- server-enforced authorship triggers, and circle-scoped RPCs.
-- =============================================================================

do $$ begin
  create type public.idea_status as enum ('new', 'discussing', 'approved', 'in_progress', 'completed');
exception when duplicate_object then null; end $$;

alter table public.ideas
  add column if not exists category text check (category is null or char_length(category) <= 40),
  add column if not exists status public.idea_status not null default 'new';

create index if not exists idx_ideas_status on public.ideas(circle_id, status);

-- 1. Idea attachments table
create table if not exists public.idea_attachments (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  created_at timestamptz not null default now()
);

create index if not exists idx_idea_attachments_idea on public.idea_attachments(idea_id);
create index if not exists idx_idea_attachments_circle on public.idea_attachments(circle_id);
create index if not exists idx_idea_attachments_uploader on public.idea_attachments(uploaded_by);

alter table public.idea_attachments enable row level security;
revoke all on public.idea_attachments from anon;

create policy "idea_attachments_select_member" on public.idea_attachments
  for select to authenticated using (private.is_circle_member(circle_id));

create policy "idea_attachments_insert_member" on public.idea_attachments
  for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and private.is_circle_member(circle_id));

create policy "idea_attachments_delete_uploader_or_admin" on public.idea_attachments
  for delete to authenticated
  using (uploaded_by = (select auth.uid()) or private.is_circle_admin(circle_id));

-- 2. Private storage bucket for idea attachments
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'idea-attachments',
  'idea-attachments',
  false,
  26214400,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'application/zip']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "idea_attachments_storage_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'idea-attachments' and private.is_circle_member(((storage.foldername(name))[1])::uuid));

create policy "idea_attachments_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'idea-attachments'
    and private.is_circle_member(((storage.foldername(name))[1])::uuid)
    and (storage.foldername(name))[3] = (select auth.uid())::text
  );

create policy "idea_attachments_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'idea-attachments'
    and (
      (storage.foldername(name))[3] = (select auth.uid())::text
      or private.is_circle_admin(((storage.foldername(name))[1])::uuid)
    )
  );

-- 3. Authorship enforcement triggers
drop trigger if exists trg_ideas_enforce_author on public.ideas;
create trigger trg_ideas_enforce_author
  before insert on public.ideas
  for each row execute function private.enforce_author_id();

drop trigger if exists trg_idea_comments_enforce_author on public.idea_comments;
create trigger trg_idea_comments_enforce_author
  before insert on public.idea_comments
  for each row execute function private.enforce_author_id();

create or replace function private.enforce_user_id()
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
  new.user_id := v_uid;
  return new;
end;
$$;

drop trigger if exists trg_idea_votes_enforce_user on public.idea_votes;
create trigger trg_idea_votes_enforce_user
  before insert on public.idea_votes
  for each row execute function private.enforce_user_id();

-- 4. Allow circle members to update status of ideas in their circle
drop policy if exists "ideas_update_author" on public.ideas;
create policy "ideas_update_member" on public.ideas
  for update to authenticated
  using (private.is_circle_member(circle_id))
  with check (private.is_circle_member(circle_id));

-- 5. Safe RPCs
create or replace function public.list_ideas_with_meta(
  p_circle_id uuid default null,
  p_board_id uuid default null,
  p_status public.idea_status default null
)
returns table (
  id uuid,
  board_id uuid,
  board_title text,
  circle_id uuid,
  circle_name text,
  author_id uuid,
  author_display_name text,
  title text,
  body text,
  category text,
  status public.idea_status,
  vote_score bigint,
  my_vote smallint,
  comment_count bigint,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    i.id,
    i.board_id,
    b.title as board_title,
    i.circle_id,
    c.name as circle_name,
    i.author_id,
    p.display_name as author_display_name,
    i.title,
    i.body,
    i.category,
    i.status,
    coalesce((select sum(v.value)::bigint from public.idea_votes v where v.idea_id = i.id), 0) as vote_score,
    (select v.value from public.idea_votes v where v.idea_id = i.id and v.user_id = (select auth.uid()) limit 1) as my_vote,
    (select count(*) from public.idea_comments ic where ic.idea_id = i.id) as comment_count,
    i.created_at,
    i.updated_at
  from public.ideas i
  join public.idea_boards b on b.id = i.board_id
  join public.circles c on c.id = i.circle_id
  join public.profiles p on p.id = i.author_id
  where private.is_circle_member(i.circle_id)
    and (p_circle_id is null or i.circle_id = p_circle_id)
    and (p_board_id is null or i.board_id = p_board_id)
    and (p_status is null or i.status = p_status)
  order by i.created_at desc;
$$;

create or replace function public.list_idea_comments_with_authors(p_idea_id uuid)
returns table (
  id uuid,
  idea_id uuid,
  author_id uuid,
  author_display_name text,
  body text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select ic.id, ic.idea_id, ic.author_id, p.display_name, ic.body, ic.created_at
  from public.idea_comments ic
  join public.ideas i on i.id = ic.idea_id
  join public.profiles p on p.id = ic.author_id
  where ic.idea_id = p_idea_id
    and private.is_circle_member(i.circle_id)
  order by ic.created_at asc;
$$;

revoke execute on function public.list_ideas_with_meta(uuid, uuid, public.idea_status) from public, anon;
revoke execute on function public.list_idea_comments_with_authors(uuid) from public, anon;
grant execute on function public.list_ideas_with_meta(uuid, uuid, public.idea_status) to authenticated;
grant execute on function public.list_idea_comments_with_authors(uuid) to authenticated;
