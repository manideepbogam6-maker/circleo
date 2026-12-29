-- =============================================================================
-- CIRCLEO Backend Migration 010: Project Collaboration System
-- Adds 'review' task status, start_date, project_activity timeline,
-- task assignment notification trigger, and progress RPCs.
-- =============================================================================

alter type public.task_status add value if not exists 'review' after 'in_progress';

alter table public.tasks
  add column if not exists start_date date;

do $$ begin
  alter table public.tasks
    add constraint chk_task_date_order
    check (start_date is null or due_date is null or due_date >= start_date);
exception when duplicate_object then null; end $$;

-- 1. Project activity timeline
create table if not exists public.project_activity (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (char_length(action) between 2 and 60),
  summary text not null check (char_length(summary) between 1 and 300),
  created_at timestamptz not null default now()
);

create index if not exists idx_project_activity_project on public.project_activity(project_id, created_at desc);
create index if not exists idx_project_activity_circle on public.project_activity(circle_id);

alter table public.project_activity enable row level security;
revoke all on public.project_activity from anon;

create policy "project_activity_select_member" on public.project_activity
  for select to authenticated using (private.is_circle_member(circle_id));

-- 2. Triggers for task notifications and activity timeline
create or replace function private.handle_task_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := coalesce((select auth.uid()), new.created_by);
  v_actor_name text;
begin
  select display_name into v_actor_name from public.profiles where id = v_uid;

  if tg_op = 'INSERT' then
    insert into public.project_activity (project_id, circle_id, actor_id, action, summary)
    values (new.project_id, new.circle_id, v_uid, 'task.created', coalesce(v_actor_name, 'A member') || ' created task "' || left(new.title, 120) || '"');

    if new.assignee_id is not null and new.assignee_id <> v_uid then
      insert into public.notifications (user_id, actor_id, circle_id, type, title, body, entity_type, entity_id)
      values (new.assignee_id, v_uid, new.circle_id, 'task_assigned', 'Task assigned to you', left(new.title, 160), 'task', new.id);
    end if;
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      insert into public.project_activity (project_id, circle_id, actor_id, action, summary)
      values (new.project_id, new.circle_id, v_uid, 'task.status_changed', coalesce(v_actor_name, 'A member') || ' moved "' || left(new.title, 100) || '" to ' || replace(new.status::text, '_', ' '));
    end if;

    if new.assignee_id is distinct from old.assignee_id and new.assignee_id is not null and new.assignee_id <> v_uid then
      insert into public.notifications (user_id, actor_id, circle_id, type, title, body, entity_type, entity_id)
      values (new.assignee_id, v_uid, new.circle_id, 'task_assigned', 'Task assigned to you', left(new.title, 160), 'task', new.id);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_tasks_events on public.tasks;
create trigger trg_tasks_events
  after insert or update on public.tasks
  for each row execute function private.handle_task_events();

-- 3. Authorship enforcement on task_comments
drop trigger if exists trg_task_comments_enforce_author on public.task_comments;
create trigger trg_task_comments_enforce_author
  before insert on public.task_comments
  for each row execute function private.enforce_author_id();

-- 4. Safe RPCs
create or replace function public.list_projects_with_progress(p_circle_id uuid default null)
returns table (
  id uuid,
  circle_id uuid,
  circle_name text,
  name text,
  summary text,
  status public.project_status,
  created_by uuid,
  due_date date,
  total_tasks bigint,
  completed_tasks bigint,
  progress_pct integer,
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
    p.name,
    p.summary,
    p.status,
    p.created_by,
    p.due_date,
    coalesce(ts.total_cnt, 0) as total_tasks,
    coalesce(ts.done_cnt, 0) as completed_tasks,
    case when coalesce(ts.total_cnt, 0) = 0 then 0 else ((coalesce(ts.done_cnt, 0) * 100) / ts.total_cnt)::integer end as progress_pct,
    p.created_at,
    p.updated_at
  from public.projects p
  join public.circles c on c.id = p.circle_id
  left join lateral (
    select
      count(*) as total_cnt,
      count(*) filter (where t.status = 'done') as done_cnt
    from public.tasks t
    where t.project_id = p.id
  ) ts on true
  where private.is_circle_member(p.circle_id)
    and (p_circle_id is null or p.circle_id = p_circle_id)
  order by p.created_at desc;
$$;

create or replace function public.list_tasks_with_meta(p_project_id uuid default null)
returns table (
  id uuid,
  project_id uuid,
  project_name text,
  circle_id uuid,
  circle_name text,
  title text,
  description text,
  status public.task_status,
  priority public.task_priority,
  assignee_id uuid,
  assignee_display_name text,
  created_by uuid,
  start_date date,
  due_date date,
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
    t.id,
    t.project_id,
    pr.name as project_name,
    t.circle_id,
    c.name as circle_name,
    t.title,
    t.description,
    t.status,
    t.priority,
    t.assignee_id,
    ap.display_name as assignee_display_name,
    t.created_by,
    t.start_date,
    t.due_date,
    (select count(*) from public.task_comments tc where tc.task_id = t.id) as comment_count,
    t.created_at,
    t.updated_at
  from public.tasks t
  join public.projects pr on pr.id = t.project_id
  join public.circles c on c.id = t.circle_id
  left join public.profiles ap on ap.id = t.assignee_id
  where private.is_circle_member(t.circle_id)
    and (p_project_id is null or t.project_id = p_project_id)
  order by
    case t.priority when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,
    t.created_at desc;
$$;

create or replace function public.list_task_comments_with_authors(p_task_id uuid)
returns table (
  id uuid,
  task_id uuid,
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
  select tc.id, tc.task_id, tc.author_id, p.display_name, tc.body, tc.created_at
  from public.task_comments tc
  join public.tasks t on t.id = tc.task_id
  join public.profiles p on p.id = tc.author_id
  where tc.task_id = p_task_id and private.is_circle_member(t.circle_id)
  order by tc.created_at asc;
$$;

revoke execute on function public.list_projects_with_progress(uuid) from public, anon;
revoke execute on function public.list_tasks_with_meta(uuid) from public, anon;
revoke execute on function public.list_task_comments_with_authors(uuid) from public, anon;

grant execute on function public.list_projects_with_progress(uuid) to authenticated;
grant execute on function public.list_tasks_with_meta(uuid) to authenticated;
grant execute on function public.list_task_comments_with_authors(uuid) to authenticated;
