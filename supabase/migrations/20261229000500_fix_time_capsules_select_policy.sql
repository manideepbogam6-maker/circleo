-- Break mutual RLS recursion between time_capsules and capsule_recipients
create or replace function private.is_capsule_recipient(p_capsule_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.capsule_recipients cr
    where cr.capsule_id = p_capsule_id
      and cr.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_capsule_creator(p_capsule_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.time_capsules tc
    where tc.id = p_capsule_id
      and tc.created_by = (select auth.uid())
  );
$$;

revoke all on function private.is_capsule_recipient(uuid) from public;
revoke all on function private.is_capsule_creator(uuid) from public;
grant execute on function private.is_capsule_recipient(uuid) to authenticated;
grant execute on function private.is_capsule_creator(uuid) to authenticated;

drop policy if exists "time_capsules_select_authorized" on public.time_capsules;
create policy "time_capsules_select_authorized" on public.time_capsules
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or (
      unlock_at <= now()
      and (
        private.is_circle_member(circle_id)
        or private.is_capsule_recipient(id)
      )
    )
  );

drop policy if exists "capsule_recipients_select_own_or_creator" on public.capsule_recipients;
create policy "capsule_recipients_select_own_or_creator" on public.capsule_recipients
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_capsule_creator(capsule_id)
  );

drop policy if exists "capsule_recipients_insert_creator" on public.capsule_recipients;
create policy "capsule_recipients_insert_creator" on public.capsule_recipients
  for insert to authenticated
  with check (private.is_capsule_creator(capsule_id));
