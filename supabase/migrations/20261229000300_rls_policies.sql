-- =============================================================================
-- CIRCLEO Backend Migration 003: Row Level Security Policies (All 32 tables)
-- Strict membership-based isolation. Zero public/anon data exposure.
-- =============================================================================

-- Enable RLS on every public table
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.friend_requests enable row level security;
alter table public.circles enable row level security;
alter table public.circle_members enable row level security;
alter table public.circle_invites enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_attachments enable row level security;
alter table public.message_reactions enable row level security;
alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.comments enable row level security;
alter table public.post_reactions enable row level security;
alter table public.idea_boards enable row level security;
alter table public.ideas enable row level security;
alter table public.idea_comments enable row level security;
alter table public.idea_votes enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.task_comments enable row level security;
alter table public.project_files enable row level security;
alter table public.time_capsules enable row level security;
alter table public.capsule_recipients enable row level security;
alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Explicitly revoke anonymous access from all tables
revoke all on all tables in schema public from anon;

-- =============================================================================
-- PROFILES
-- =============================================================================
create policy "profiles_select_visible" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or private.is_friend(id)
    or private.shares_circle_with(id)
    or exists (
      select 1 from public.friend_requests fr
      where (fr.sender_id = (select auth.uid()) and fr.recipient_id = profiles.id)
         or (fr.recipient_id = (select auth.uid()) and fr.sender_id = profiles.id)
    )
  );

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- =============================================================================
-- FRIEND REQUESTS & FRIENDSHIPS
-- =============================================================================
create policy "friend_requests_select_participant" on public.friend_requests
  for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));

create policy "friend_requests_insert_sender" on public.friend_requests
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and recipient_id <> (select auth.uid()) and status = 'pending');

create policy "friend_requests_update_sender_cancel" on public.friend_requests
  for update to authenticated
  using (sender_id = (select auth.uid()) and status = 'pending')
  with check (sender_id = (select auth.uid()) and status = 'cancelled');

create policy "friend_requests_delete_sender" on public.friend_requests
  for delete to authenticated
  using (sender_id = (select auth.uid()) and status in ('pending', 'cancelled'));

create policy "friendships_select_own" on public.friendships
  for select to authenticated
  using (user_a = (select auth.uid()) or user_b = (select auth.uid()));

create policy "friendships_delete_own" on public.friendships
  for delete to authenticated
  using (user_a = (select auth.uid()) or user_b = (select auth.uid()));

-- =============================================================================
-- CIRCLES, MEMBERS, INVITES
-- =============================================================================
create policy "circles_select_member" on public.circles
  for select to authenticated
  using (private.is_circle_member(id));

create policy "circles_insert_creator" on public.circles
  for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy "circles_update_admin" on public.circles
  for update to authenticated
  using (private.is_circle_admin(id))
  with check (private.is_circle_admin(id));

create policy "circles_delete_owner" on public.circles
  for delete to authenticated
  using (private.is_circle_owner(id));

create policy "circle_members_select_member" on public.circle_members
  for select to authenticated
  using (private.is_circle_member(circle_id));

create policy "circle_members_update_admin" on public.circle_members
  for update to authenticated
  using (private.is_circle_owner(circle_id) or (private.is_circle_admin(circle_id) and role <> 'owner'))
  with check (private.is_circle_owner(circle_id) or (private.is_circle_admin(circle_id) and role = 'member'));

create policy "circle_members_delete_self_or_admin" on public.circle_members
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_circle_owner(circle_id)
    or (private.is_circle_admin(circle_id) and role = 'member')
  );

create policy "circle_invites_select_admin" on public.circle_invites
  for select to authenticated
  using (private.is_circle_admin(circle_id));

create policy "circle_invites_update_admin" on public.circle_invites
  for update to authenticated
  using (private.is_circle_admin(circle_id))
  with check (private.is_circle_admin(circle_id));

create policy "circle_invites_delete_admin" on public.circle_invites
  for delete to authenticated
  using (private.is_circle_admin(circle_id));

-- =============================================================================
-- CONVERSATIONS, MEMBERS, MESSAGES, ATTACHMENTS, REACTIONS
-- =============================================================================
create policy "conversations_select_member" on public.conversations
  for select to authenticated
  using (private.is_conversation_member(id));

create policy "conversations_insert_creator" on public.conversations
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (circle_id is null or private.is_circle_member(circle_id))
  );

create policy "conversations_update_member_admin" on public.conversations
  for update to authenticated
  using (
    created_by = (select auth.uid())
    or (circle_id is not null and private.is_circle_admin(circle_id))
  )
  with check (
    created_by = (select auth.uid())
    or (circle_id is not null and private.is_circle_admin(circle_id))
  );

create policy "conversation_members_select_member" on public.conversation_members
  for select to authenticated
  using (private.is_conversation_member(conversation_id));

create policy "conversation_members_update_self" on public.conversation_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "conversation_members_delete_self" on public.conversation_members
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "messages_select_member" on public.messages
  for select to authenticated
  using (private.is_conversation_member(conversation_id));

create policy "messages_insert_member" on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and private.is_conversation_member(conversation_id)
  );

create policy "messages_update_sender" on public.messages
  for update to authenticated
  using (sender_id = (select auth.uid()) and private.is_conversation_member(conversation_id))
  with check (sender_id = (select auth.uid()) and private.is_conversation_member(conversation_id));

create policy "messages_delete_sender" on public.messages
  for delete to authenticated
  using (sender_id = (select auth.uid()));

create policy "message_attachments_select_member" on public.message_attachments
  for select to authenticated
  using (private.is_conversation_member(conversation_id));

create policy "message_attachments_insert_member" on public.message_attachments
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and private.is_conversation_member(conversation_id)
  );

create policy "message_attachments_delete_uploader" on public.message_attachments
  for delete to authenticated
  using (uploaded_by = (select auth.uid()));

create policy "message_reactions_select_member" on public.message_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_reactions.message_id
        and private.is_conversation_member(m.conversation_id)
    )
  );

create policy "message_reactions_insert_member" on public.message_reactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.messages m
      where m.id = message_reactions.message_id
        and private.is_conversation_member(m.conversation_id)
    )
  );

create policy "message_reactions_delete_own" on public.message_reactions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- =============================================================================
-- POSTS, POST MEDIA, COMMENTS, POST REACTIONS
-- =============================================================================
create policy "posts_select_member" on public.posts
  for select to authenticated
  using (private.is_circle_member(circle_id));

create policy "posts_insert_member" on public.posts
  for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_circle_member(circle_id));

create policy "posts_update_author" on public.posts
  for update to authenticated
  using (author_id = (select auth.uid()) and private.is_circle_member(circle_id))
  with check (author_id = (select auth.uid()) and private.is_circle_member(circle_id));

create policy "posts_delete_author_or_admin" on public.posts
  for delete to authenticated
  using (author_id = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "post_media_select_member" on public.post_media
  for select to authenticated
  using (private.is_circle_member(circle_id));

create policy "post_media_insert_member" on public.post_media
  for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and private.is_circle_member(circle_id));

create policy "post_media_delete_uploader_or_admin" on public.post_media
  for delete to authenticated
  using (uploaded_by = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "comments_select_member" on public.comments
  for select to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = comments.post_id and private.is_circle_member(p.circle_id)
    )
  );

create policy "comments_insert_member" on public.comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.posts p
      where p.id = comments.post_id and private.is_circle_member(p.circle_id)
    )
  );

create policy "comments_update_author" on public.comments
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

create policy "comments_delete_author_or_admin" on public.comments
  for delete to authenticated
  using (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.posts p
      where p.id = comments.post_id and private.is_circle_admin(p.circle_id)
    )
  );

create policy "post_reactions_select_member" on public.post_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_reactions.post_id and private.is_circle_member(p.circle_id)
    )
  );

create policy "post_reactions_insert_member" on public.post_reactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.posts p
      where p.id = post_reactions.post_id and private.is_circle_member(p.circle_id)
    )
  );

create policy "post_reactions_delete_own" on public.post_reactions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- =============================================================================
-- IDEA BOARDS, IDEAS, IDEA COMMENTS, IDEA VOTES
-- =============================================================================
create policy "idea_boards_select_member" on public.idea_boards
  for select to authenticated using (private.is_circle_member(circle_id));
create policy "idea_boards_insert_member" on public.idea_boards
  for insert to authenticated with check (created_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy "idea_boards_update_creator_or_admin" on public.idea_boards
  for update to authenticated
  using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id))
  with check (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));
create policy "idea_boards_delete_creator_or_admin" on public.idea_boards
  for delete to authenticated using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "ideas_select_member" on public.ideas
  for select to authenticated using (private.is_circle_member(circle_id));
create policy "ideas_insert_member" on public.ideas
  for insert to authenticated with check (author_id = (select auth.uid()) and private.is_circle_member(circle_id));
create policy "ideas_update_author" on public.ideas
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy "ideas_delete_author_or_admin" on public.ideas
  for delete to authenticated using (author_id = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "idea_comments_select_member" on public.idea_comments
  for select to authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_comments.idea_id and private.is_circle_member(i.circle_id)));
create policy "idea_comments_insert_member" on public.idea_comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.ideas i where i.id = idea_comments.idea_id and private.is_circle_member(i.circle_id))
  );
create policy "idea_comments_update_author" on public.idea_comments
  for update to authenticated using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "idea_comments_delete_author" on public.idea_comments
  for delete to authenticated using (author_id = (select auth.uid()));

create policy "idea_votes_select_member" on public.idea_votes
  for select to authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_votes.idea_id and private.is_circle_member(i.circle_id)));
create policy "idea_votes_insert_member" on public.idea_votes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.ideas i where i.id = idea_votes.idea_id and private.is_circle_member(i.circle_id))
  );
create policy "idea_votes_update_own" on public.idea_votes
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "idea_votes_delete_own" on public.idea_votes
  for delete to authenticated using (user_id = (select auth.uid()));

-- =============================================================================
-- PROJECTS, TASKS, TASK COMMENTS, PROJECT FILES
-- =============================================================================
create policy "projects_select_member" on public.projects
  for select to authenticated using (private.is_circle_member(circle_id));
create policy "projects_insert_member" on public.projects
  for insert to authenticated with check (created_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy "projects_update_member" on public.projects
  for update to authenticated
  using (private.is_circle_member(circle_id))
  with check (private.is_circle_member(circle_id));
create policy "projects_delete_creator_or_admin" on public.projects
  for delete to authenticated using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "tasks_select_member" on public.tasks
  for select to authenticated using (private.is_circle_member(circle_id));
create policy "tasks_insert_member" on public.tasks
  for insert to authenticated with check (created_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy "tasks_update_member" on public.tasks
  for update to authenticated
  using (private.is_circle_member(circle_id))
  with check (private.is_circle_member(circle_id));
create policy "tasks_delete_creator_or_admin" on public.tasks
  for delete to authenticated using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "task_comments_select_member" on public.task_comments
  for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_comments.task_id and private.is_circle_member(t.circle_id)));
create policy "task_comments_insert_member" on public.task_comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.tasks t where t.id = task_comments.task_id and private.is_circle_member(t.circle_id))
  );
create policy "task_comments_update_author" on public.task_comments
  for update to authenticated using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "task_comments_delete_author" on public.task_comments
  for delete to authenticated using (author_id = (select auth.uid()));

create policy "project_files_select_member" on public.project_files
  for select to authenticated using (private.is_circle_member(circle_id));
create policy "project_files_insert_member" on public.project_files
  for insert to authenticated with check (uploaded_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy "project_files_delete_uploader_or_admin" on public.project_files
  for delete to authenticated using (uploaded_by = (select auth.uid()) or private.is_circle_admin(circle_id));

-- =============================================================================
-- TIME CAPSULES & RECIPIENTS (content strictly hidden until unlock_at!)
-- =============================================================================
create policy "time_capsules_select_authorized" on public.time_capsules
  for select to authenticated
  using (private.can_view_capsule(id));

create policy "time_capsules_insert_member" on public.time_capsules
  for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_circle_member(circle_id));

create policy "time_capsules_update_creator_before_unlock" on public.time_capsules
  for update to authenticated
  using (created_by = (select auth.uid()) and unlock_at > now())
  with check (created_by = (select auth.uid()));

create policy "time_capsules_delete_creator" on public.time_capsules
  for delete to authenticated
  using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "capsule_recipients_select_own_or_creator" on public.capsule_recipients
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.time_capsules tc
      where tc.id = capsule_recipients.capsule_id and tc.created_by = (select auth.uid())
    )
  );

create policy "capsule_recipients_insert_creator" on public.capsule_recipients
  for insert to authenticated
  with check (
    exists (
      select 1 from public.time_capsules tc
      where tc.id = capsule_recipients.capsule_id and tc.created_by = (select auth.uid())
    )
  );

create policy "capsule_recipients_update_own_opened" on public.capsule_recipients
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- =============================================================================
-- EVENTS, RSVPS, POLLS, OPTIONS, VOTES
-- =============================================================================
create policy "events_select_member" on public.events
  for select to authenticated using (private.is_circle_member(circle_id));
create policy "events_insert_member" on public.events
  for insert to authenticated with check (created_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy "events_update_creator_or_admin" on public.events
  for update to authenticated
  using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id))
  with check (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));
create policy "events_delete_creator_or_admin" on public.events
  for delete to authenticated using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "event_rsvps_select_member" on public.event_rsvps
  for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_rsvps.event_id and private.is_circle_member(e.circle_id)));
create policy "event_rsvps_insert_own" on public.event_rsvps
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.events e where e.id = event_rsvps.event_id and private.is_circle_member(e.circle_id))
  );
create policy "event_rsvps_update_own" on public.event_rsvps
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "event_rsvps_delete_own" on public.event_rsvps
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "polls_select_member" on public.polls
  for select to authenticated using (private.is_circle_member(circle_id));
create policy "polls_insert_member" on public.polls
  for insert to authenticated with check (created_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy "polls_update_creator_or_admin" on public.polls
  for update to authenticated
  using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id))
  with check (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));
create policy "polls_delete_creator_or_admin" on public.polls
  for delete to authenticated using (created_by = (select auth.uid()) or private.is_circle_admin(circle_id));

create policy "poll_options_select_member" on public.poll_options
  for select to authenticated
  using (exists (select 1 from public.polls p where p.id = poll_options.poll_id and private.is_circle_member(p.circle_id)));
create policy "poll_options_insert_creator" on public.poll_options
  for insert to authenticated
  with check (exists (select 1 from public.polls p where p.id = poll_options.poll_id and p.created_by = (select auth.uid())));
create policy "poll_options_delete_creator_or_admin" on public.poll_options
  for delete to authenticated
  using (exists (select 1 from public.polls p where p.id = poll_options.poll_id and (p.created_by = (select auth.uid()) or private.is_circle_admin(p.circle_id))));

create policy "poll_votes_select_member" on public.poll_votes
  for select to authenticated
  using (exists (select 1 from public.polls p where p.id = poll_votes.poll_id and private.is_circle_member(p.circle_id)));
create policy "poll_votes_delete_own" on public.poll_votes
  for delete to authenticated using (user_id = (select auth.uid()));

-- =============================================================================
-- NOTIFICATIONS & AUDIT LOGS
-- =============================================================================
create policy "notifications_select_own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "notifications_update_own" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "notifications_delete_own" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

-- Audit logs: read-only for circle admins (for their circle) or own actor logs
create policy "audit_logs_select_authorized" on public.audit_logs
  for select to authenticated
  using (
    actor_id = (select auth.uid())
    or (circle_id is not null and private.is_circle_admin(circle_id))
  );
