-- =============================================================================
-- CIRCLEO Backend Migration 001: Core Schema (32 tables)
-- Private, invite-only social networking platform
-- =============================================================================

-- Extensions
create extension if not exists pgcrypto;

-- Non-exposed schema for internal RLS helpers and security-definer utilities
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Domain Enums
do $$ begin
  create type public.circle_role as enum ('owner', 'admin', 'member');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.friend_request_status as enum ('pending', 'accepted', 'declined', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.conversation_type as enum ('direct', 'group', 'circle');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.project_status as enum ('planning', 'in_progress', 'completed', 'archived');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_status as enum ('todo', 'in_progress', 'done');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.rsvp_status as enum ('going', 'maybe', 'not_going');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_type as enum (
    'friend_request',
    'friend_accepted',
    'circle_invite',
    'circle_joined',
    'post_comment',
    'post_reaction',
    'message',
    'task_assigned',
    'capsule_unlocked',
    'event_invite',
    'poll_created'
  );
exception when duplicate_object then null; end $$;

-- Shared updated_at trigger function (in private schema)
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- 1. PROFILES
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique check (username is null or (char_length(username) between 3 and 30 and username ~ '^[a-zA-Z0-9_]+$')),
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  bio text check (bio is null or char_length(bio) <= 300),
  avatar_path text,
  allow_direct_messages boolean not null default true,
  share_presence boolean not null default false,
  email_notifications boolean not null default true,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 2. FRIEND REQUESTS
-- =============================================================================
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  status public.friend_request_status not null default 'pending',
  message text check (message is null or char_length(message) <= 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_friend_request_not_self check (sender_id <> recipient_id)
);

create unique index if not exists idx_friend_requests_pending_pair
  on public.friend_requests (least(sender_id, recipient_id), greatest(sender_id, recipient_id))
  where status = 'pending';
create index if not exists idx_friend_requests_sender on public.friend_requests(sender_id);
create index if not exists idx_friend_requests_recipient on public.friend_requests(recipient_id, status);

create trigger trg_friend_requests_updated_at
  before update on public.friend_requests
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 3. FRIENDSHIPS (canonical ordering user_a < user_b)
-- =============================================================================
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint chk_friendship_order check (user_a < user_b),
  constraint uq_friendship_pair unique (user_a, user_b)
);

create index if not exists idx_friendships_user_a on public.friendships(user_a);
create index if not exists idx_friendships_user_b on public.friendships(user_b);

-- =============================================================================
-- 4. CIRCLES
-- =============================================================================
create table if not exists public.circles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  description text check (description is null or char_length(description) <= 400),
  cover_path text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_circles_created_by on public.circles(created_by);

create trigger trg_circles_updated_at
  before update on public.circles
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 5. CIRCLE MEMBERS
-- =============================================================================
create table if not exists public.circle_members (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.circle_role not null default 'member',
  joined_at timestamptz not null default now(),
  constraint uq_circle_member unique (circle_id, user_id)
);

create index if not exists idx_circle_members_circle on public.circle_members(circle_id);
create index if not exists idx_circle_members_user on public.circle_members(user_id);

-- =============================================================================
-- 6. CIRCLE INVITES
-- =============================================================================
create table if not exists public.circle_invites (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  code text not null unique check (char_length(code) between 8 and 64),
  max_uses integer not null default 1 check (max_uses between 1 and 50),
  uses_count integer not null default 0 check (uses_count >= 0 and uses_count <= max_uses),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_circle_invites_circle on public.circle_invites(circle_id);
create index if not exists idx_circle_invites_created_by on public.circle_invites(created_by);
create index if not exists idx_circle_invites_active_code
  on public.circle_invites(code)
  where revoked_at is null;

-- =============================================================================
-- 7. CONVERSATIONS
-- =============================================================================
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  type public.conversation_type not null default 'direct',
  circle_id uuid references public.circles(id) on delete cascade,
  title text check (title is null or char_length(title) <= 80),
  created_by uuid not null references public.profiles(id) on delete restrict,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_circle_conversation_link check (
    (type = 'circle' and circle_id is not null) or (type <> 'circle')
  )
);

create index if not exists idx_conversations_circle on public.conversations(circle_id);
create index if not exists idx_conversations_created_by on public.conversations(created_by);
create index if not exists idx_conversations_last_msg on public.conversations(last_message_at desc nulls last);

create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 8. CONVERSATION MEMBERS
-- =============================================================================
create table if not exists public.conversation_members (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  is_admin boolean not null default false,
  last_read_at timestamptz,
  joined_at timestamptz not null default now(),
  constraint uq_conversation_member unique (conversation_id, user_id)
);

create index if not exists idx_conversation_members_conv on public.conversation_members(conversation_id);
create index if not exists idx_conversation_members_user on public.conversation_members(user_id);

-- =============================================================================
-- 9. MESSAGES
-- =============================================================================
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text check (body is null or char_length(body) <= 4000),
  reply_to_id uuid references public.messages(id) on delete set null,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_created on public.messages(conversation_id, created_at desc);
create index if not exists idx_messages_sender on public.messages(sender_id);
create index if not exists idx_messages_reply_to on public.messages(reply_to_id) where reply_to_id is not null;

create trigger trg_messages_updated_at
  before update on public.messages
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 10. MESSAGE ATTACHMENTS
-- =============================================================================
create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  created_at timestamptz not null default now()
);

create index if not exists idx_msg_attachments_message on public.message_attachments(message_id);
create index if not exists idx_msg_attachments_conv on public.message_attachments(conversation_id);
create index if not exists idx_msg_attachments_uploader on public.message_attachments(uploaded_by);

-- =============================================================================
-- 11. MESSAGE REACTIONS
-- =============================================================================
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  constraint uq_message_reaction unique (message_id, user_id, emoji)
);

create index if not exists idx_message_reactions_msg on public.message_reactions(message_id);
create index if not exists idx_message_reactions_user on public.message_reactions(user_id);

-- =============================================================================
-- 12. POSTS
-- =============================================================================
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text check (body is null or char_length(body) <= 5000),
  is_memory_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_posts_circle_created on public.posts(circle_id, created_at desc);
create index if not exists idx_posts_author on public.posts(author_id);
create index if not exists idx_posts_memory_wall on public.posts(circle_id, created_at desc) where is_memory_pinned = true;

create trigger trg_posts_updated_at
  before update on public.posts
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 13. POST MEDIA
-- =============================================================================
create table if not exists public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  caption text check (caption is null or char_length(caption) <= 300),
  sort_order integer not null default 0,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  created_at timestamptz not null default now()
);

create index if not exists idx_post_media_post on public.post_media(post_id, sort_order);
create index if not exists idx_post_media_circle on public.post_media(circle_id);
create index if not exists idx_post_media_uploader on public.post_media(uploaded_by);

-- =============================================================================
-- 14. COMMENTS
-- =============================================================================
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_comments_post_created on public.comments(post_id, created_at);
create index if not exists idx_comments_author on public.comments(author_id);
create index if not exists idx_comments_parent on public.comments(parent_id) where parent_id is not null;

create trigger trg_comments_updated_at
  before update on public.comments
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 15. POST REACTIONS
-- =============================================================================
create table if not exists public.post_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  constraint uq_post_reaction unique (post_id, user_id, emoji)
);

create index if not exists idx_post_reactions_post on public.post_reactions(post_id);
create index if not exists idx_post_reactions_user on public.post_reactions(user_id);

-- =============================================================================
-- 16. IDEA BOARDS
-- =============================================================================
create table if not exists public.idea_boards (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 80),
  description text check (description is null or char_length(description) <= 400),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_idea_boards_circle on public.idea_boards(circle_id);
create index if not exists idx_idea_boards_created_by on public.idea_boards(created_by);

create trigger trg_idea_boards_updated_at
  before update on public.idea_boards
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 17. IDEAS
-- =============================================================================
create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.idea_boards(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 120),
  body text check (body is null or char_length(body) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ideas_board on public.ideas(board_id, created_at desc);
create index if not exists idx_ideas_circle on public.ideas(circle_id);
create index if not exists idx_ideas_author on public.ideas(author_id);

create trigger trg_ideas_updated_at
  before update on public.ideas
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 18. IDEA COMMENTS
-- =============================================================================
create table if not exists public.idea_comments (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_idea_comments_idea on public.idea_comments(idea_id, created_at);
create index if not exists idx_idea_comments_author on public.idea_comments(author_id);

create trigger trg_idea_comments_updated_at
  before update on public.idea_comments
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 19. IDEA VOTES
-- =============================================================================
create table if not exists public.idea_votes (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  value smallint not null default 1 check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  constraint uq_idea_vote unique (idea_id, user_id)
);

create index if not exists idx_idea_votes_idea on public.idea_votes(idea_id);
create index if not exists idx_idea_votes_user on public.idea_votes(user_id);

-- =============================================================================
-- 20. PROJECTS
-- =============================================================================
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 100),
  summary text check (summary is null or char_length(summary) <= 1000),
  status public.project_status not null default 'planning',
  created_by uuid not null references public.profiles(id) on delete cascade,
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_circle_status on public.projects(circle_id, status);
create index if not exists idx_projects_created_by on public.projects(created_by);

create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 21. TASKS
-- =============================================================================
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text check (description is null or char_length(description) <= 2000),
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'medium',
  assignee_id uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_project_status on public.tasks(project_id, status);
create index if not exists idx_tasks_circle on public.tasks(circle_id);
create index if not exists idx_tasks_assignee on public.tasks(assignee_id) where assignee_id is not null;
create index if not exists idx_tasks_created_by on public.tasks(created_by);

create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 22. TASK COMMENTS
-- =============================================================================
create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_task_comments_task on public.task_comments(task_id, created_at);
create index if not exists idx_task_comments_author on public.task_comments(author_id);

create trigger trg_task_comments_updated_at
  before update on public.task_comments
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 23. PROJECT FILES
-- =============================================================================
create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  circle_id uuid not null references public.circles(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  created_at timestamptz not null default now()
);

create index if not exists idx_project_files_project on public.project_files(project_id);
create index if not exists idx_project_files_circle on public.project_files(circle_id);
create index if not exists idx_project_files_uploader on public.project_files(uploaded_by);

-- =============================================================================
-- 24. TIME CAPSULES
-- =============================================================================
create table if not exists public.time_capsules (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 120),
  message text not null check (char_length(trim(message)) between 1 and 10000),
  unlock_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_time_capsules_circle_unlock on public.time_capsules(circle_id, unlock_at);
create index if not exists idx_time_capsules_creator on public.time_capsules(created_by);

create trigger trg_time_capsules_updated_at
  before update on public.time_capsules
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 25. CAPSULE RECIPIENTS
-- =============================================================================
create table if not exists public.capsule_recipients (
  id uuid primary key default gen_random_uuid(),
  capsule_id uuid not null references public.time_capsules(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  constraint uq_capsule_recipient unique (capsule_id, user_id)
);

create index if not exists idx_capsule_recipients_capsule on public.capsule_recipients(capsule_id);
create index if not exists idx_capsule_recipients_user on public.capsule_recipients(user_id);

-- =============================================================================
-- 26. EVENTS
-- =============================================================================
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 120),
  description text check (description is null or char_length(description) <= 2000),
  location text check (location is null or char_length(location) <= 240),
  starts_at timestamptz not null,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_event_time_order check (ends_at is null or ends_at >= starts_at)
);

create index if not exists idx_events_circle_starts on public.events(circle_id, starts_at);
create index if not exists idx_events_creator on public.events(created_by);

create trigger trg_events_updated_at
  before update on public.events
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 27. EVENT RSVPS
-- =============================================================================
create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status public.rsvp_status not null default 'going',
  updated_at timestamptz not null default now(),
  constraint uq_event_rsvp unique (event_id, user_id)
);

create index if not exists idx_event_rsvps_event on public.event_rsvps(event_id);
create index if not exists idx_event_rsvps_user on public.event_rsvps(user_id);

create trigger trg_event_rsvps_updated_at
  before update on public.event_rsvps
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 28. POLLS
-- =============================================================================
create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  question text not null check (char_length(trim(question)) between 3 and 240),
  closes_at timestamptz,
  allow_multiple boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_polls_circle_created on public.polls(circle_id, created_at desc);
create index if not exists idx_polls_creator on public.polls(created_by);

create trigger trg_polls_updated_at
  before update on public.polls
  for each row execute function private.set_updated_at();

-- =============================================================================
-- 29. POLL OPTIONS
-- =============================================================================
create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 120),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_poll_options_poll on public.poll_options(poll_id, sort_order);

-- =============================================================================
-- 30. POLL VOTES
-- =============================================================================
create table if not exists public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null references public.poll_options(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint uq_poll_vote_option unique (poll_id, option_id, user_id)
);

create index if not exists idx_poll_votes_poll on public.poll_votes(poll_id);
create index if not exists idx_poll_votes_option on public.poll_votes(option_id);
create index if not exists idx_poll_votes_user on public.poll_votes(user_id);

-- =============================================================================
-- 31. NOTIFICATIONS
-- =============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  circle_id uuid references public.circles(id) on delete cascade,
  type public.notification_type not null,
  title text not null check (char_length(trim(title)) between 1 and 160),
  body text check (body is null or char_length(body) <= 500),
  entity_type text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread on public.notifications(user_id, created_at desc) where read_at is null;
create index if not exists idx_notifications_user_created on public.notifications(user_id, created_at desc);
create index if not exists idx_notifications_actor on public.notifications(actor_id) where actor_id is not null;
create index if not exists idx_notifications_circle on public.notifications(circle_id) where circle_id is not null;

-- =============================================================================
-- 32. AUDIT LOGS (append-only, written via trusted server-side functions)
-- =============================================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  circle_id uuid references public.circles(id) on delete set null,
  action text not null check (char_length(action) between 2 and 100),
  entity_type text not null check (char_length(entity_type) between 2 and 60),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_actor on public.audit_logs(actor_id, created_at desc);
create index if not exists idx_audit_logs_circle on public.audit_logs(circle_id, created_at desc);
create index if not exists idx_audit_logs_action on public.audit_logs(action, created_at desc);
