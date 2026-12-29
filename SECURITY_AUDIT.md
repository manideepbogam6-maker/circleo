# CIRCLEO Security Audit Report

**Workspace:** `c:\CIRCLE`  
**Supabase Project:** `tjdhzqgtescsakdqtjtt`  
**Date:** 2026-12-29  
**Auditors:** `db-auditor` (Database & Backend static audit), `frontend-auditor` (Frontend & AppSec audit), `fixer` (Remediation & Report Author)

> **Important Note on Live Database Verification:**  
> `supabase_mcp` and the `supabase` CLI were not available in the worker environment during this audit pass. All 12 existing migrations, RLS policies, storage bucket policies, `SECURITY DEFINER` functions, and 74 frontend source files were thoroughly audited statically. Remediation migration [`20261229001300_security_hardening.sql`](supabase/migrations/20261229001300_security_hardening.sql) has been authored and placed in `c:\CIRCLE\supabase\migrations\`, and **must be applied to `tjdhzqgtescsakdqtjtt`** (via Supabase SQL Editor, MCP, or `supabase db push`), followed by rolled-back negative SQL tests and checking `auth.users` / `public.profiles` for zero leftover test rows.

---

## Executive Summary

| Severity | DB / Backend | Frontend / AppSec | Total | Fixed in Repo |
| --- | :---: | :---: | :---: | :---: |
| **CRITICAL** | 0 | 0 | **0** | N/A |
| **HIGH** | 6 | 1 | **7** | **7** (SQL migration authored; frontend fixed; server-side Auth Hook recommended) |
| **MEDIUM** | 8 | 4 | **12** | **11** (SPA `localStorage` session persistence noted as architectural standard) |
| **LOW** | 6 | 3 | **9** | **5** (remaining documented as operational/design notes) |
| **PASS** | 11 | 3 | **14** | Verified |

---

## Coverage Across All 20 Audit Areas

| # | Audit Area | Initial Status | Post-Fix Status | Key Reference |
| --- | --- | --- | --- | --- |
| 1 | Invalid, expired, revoked & reused invite tokens | PASS (MED oracle) | HARDENED | SHA-256 `token_hash`, `FOR UPDATE` in `redeem_circle_invite`, generic failure message in `validate_circle_invite` (`20261229001300_security_hardening.sql`) |
| 2 | Unauthorized registration / invite-gate bypass | HIGH (client-side only) | MITIGATED (Dashboard action required) | `SignUpPage.tsx` clears `PENDING_INVITE_KEY` on error; `SignInPage.tsx` surfaces redemption errors; **must enable server-side Auth Hook / disable open signups in Supabase Auth** |
| 3 | Access to private profiles by outsiders | PASS | PASS | `profiles_select_visible` restricts visibility to self, friends, or shared circle members |
| 4 | Unauthorized friend requests (self, duplicate, unknown, blocked) | HIGH (blocked not checked) | FIXED (migration authored) | `private.is_blocked_between()` enforced in `send_friend_request_by_username` and `friend_requests_insert_sender` |
| 5 | Cross-circle access (circles, posts, comments, ideas, projects, tasks, events, polls) | HIGH (child insert mismatch) | FIXED (migration authored) | Parent-circle `EXISTS` checks added to `post_media`, `ideas`, `idea_attachments`, `tasks`, `project_files`, `capsule_media` |
| 6 | Cross-conversation access (DMs, group chats, attachments, reactions, search) | HIGH (blocked DM & mismatch) | FIXED (migration authored) | `is_blocked_between()` enforced in `create_direct_conversation` & `messages_insert_member`; `message_attachments` checks parent `conversation_id` |
| 7 | Unauthorized message creation (forged `sender_id`, outsider, non-friend DM) | PASS | PASS | `trg_messages_enforce_sender` + `is_conversation_member` + `is_friend` check |
| 8 | Unauthorized post/comment/idea editing & deletion | MEDIUM (mutable columns) | FIXED (migration authored) | `protect_ideas_immutable_columns()` & `protect_content_immutable_columns()` triggers + membership checks on update policies |
| 9 | Unauthorized storage/media access (all 6 buckets) | HIGH (`::uuid` cast & capsule insert) | FIXED (migration authored) | `private.try_cast_uuid()` across all storage policies; `is_capsule_creator` on `capsule-media` insert; `is_blocked_between` on `avatars` select |
| 10 | Unauthorized capsule unlocking | PASS (MED direct update) | FIXED (migration authored) | `list_time_capsules_summary()` hides body, `mark_capsule_opened()` throws `42501` early, `capsule_recipients_update_own_opened` now enforces `can_view_capsule()` |
| 11 | Role escalation (member -> admin/owner, owner self-demotion, admin-on-admin) | HIGH (direct RLS UPDATE) | FIXED (migration authored) | Dropped `circle_members_update_admin` (forced through `update_circle_member_role`); prevented owner self-delete |
| 12 | SQL injection checks | PASS (LOW LIKE wildcard) | HARDENED | Parameterized queries everywhere; `search_messages` now escapes `\`, `%`, `_` and requires non-empty input |
| 13 | Account deletion & data export | HIGH (shared circle/convo wipe) | FIXED (migration authored) | `delete_my_account()` transfers ownership before deleting solo entities; `export_my_data()` expanded to cover all user-owned tables |
| 14 | XSS risks | PASS (LOW headers) | HARDENED | 0 unsafe HTML/eval/URI sinks; added `referrer` meta tag in `index.html` and `noopener noreferrer` on `ProjectsPage.tsx` |
| 15 | CSRF risks | PASS | PASS | Bearer JWT auth via `@supabase/supabase-js`; `document.cookie` unused |
| 16 | Session handling | MEDIUM (route guards & signOut) | FIXED | `/onboarding` wrapped in `ProtectedRoute`; `ResetPasswordPage.tsx` guards missing recovery session; `AuthContext.signOut()` clears `PENDING_INVITE_KEY` |
| 17 | Rate limiting gaps | MEDIUM | DOCUMENTED (Op action) | Client-side defaults only; enable Supabase Auth rate limits + CAPTCHA (Turnstile/hCaptcha) in dashboard |
| 18 | File upload validation | MEDIUM | FIXED | Centralized `validateUploadFile()` and `BUCKET_LIMITS` in `src/services/storage.ts`; MIME/extension allowlist in `account.ts`; `accept=` on `IdeasPage.tsx` & `ProjectsPage.tsx`; removed unsafe cast in `ideas.ts` |
| 19 | Secrets exposure | PASS | PASS | 0 occurrences of `service_role`, `sb_secret`, or hardcoded JWTs; `.env.local` gitignored |
| 20 | Fake/demo users or posts | PASS (Live DB check pending) | PASS (Codebase) | 0 hardcoded fake users, posts, or messages in `src/`; confirm `auth.users`/`public.profiles` live via SQL Editor |

---

## Fixes Applied

### 1. Database Migration: `supabase/migrations/20261229001300_security_hardening.sql`
- Added `private.try_cast_uuid(text)` (regex-guarded safe cast returning `NULL` on malformed paths) and `private.is_blocked_between(uuid)` (bidirectional block lookup).
- **HIGH-1:** Added `not private.is_blocked_between(...)` to `friend_requests_insert_sender` and `public.send_friend_request_by_username`.
- **HIGH-2:** Added block checks to `public.create_direct_conversation` and `messages_insert_member` (for `type = 'direct'`). Updated `public.block_user_by_username` to cancel pending friend requests and remove existing friendships.
- **HIGH-3 / MED-1:** Dropped `circle_members_update_admin` so role changes go strictly through `update_circle_member_role`. Updated `circle_members_delete_self_or_admin` to forbid owner self-deletion (`role <> 'owner'`) and owner self-removal.
- **HIGH-4:** Added parent `circle_id` / `conversation_id` `EXISTS` checks on `post_media_insert_member`, `ideas_insert_member`, `idea_attachments_insert_member`, `tasks_insert_member`, `project_files_insert_member`, `message_attachments_insert_member`, and `capsule_media_insert_creator`.
- **HIGH-5 / MED-7:** Replaced unsafe `::uuid` casts with `private.try_cast_uuid(...)` across all `storage.objects` policies for all 6 buckets (`avatars`, `post-media`, `message-attachments`, `project-files`, `capsule-media`, `idea-attachments`). Enforced `private.is_capsule_creator(...)` on `capsule_media_storage_insert`. Added `not private.is_blocked_between(...)` on `avatars_select_visible`.
- **HIGH-6:** Updated `public.delete_my_account()` to transfer shared circles and conversations to the highest-role/earliest remaining member instead of wiping shared data.
- **MED-2:** Updated `capsule_recipients_update_own_opened` to enforce `private.can_view_capsule(capsule_id)`.
- **MED-3 / MED-4:** Added `BEFORE UPDATE` triggers `trg_ideas_protect_immutable` (locks `author_id`, `circle_id`, `board_id`; non-authors/non-admins may only update `status`) and `trg_posts_protect_immutable`, `trg_comments_protect_immutable`, `trg_idea_comments_protect_immutable`, `trg_task_comments_protect_immutable`, `trg_projects_protect_immutable`, `trg_tasks_protect_immutable`, `trg_time_capsules_protect_immutable`. Added circle membership checks to comment update policies.
- **MED-5:** Generalized failure message in `validate_circle_invite` to `'Invalid or unavailable invite token.'`.
- **MED-6:** Dropped `circle_invites_update_admin` so revocation goes strictly through `revoke_circle_invite`.
- **MED-8:** Enforced `(p.closes_at is null or p.closes_at > now())` in `poll_votes_delete_own`.
- **LOW-1:** Escaped `\`, `%`, `_` wildcards and enforced non-empty query in `public.search_messages`.
- **LOW-2:** Expanded `public.export_my_data()` to include friendships, friend requests, blocks, comments, reactions, saved memories, idea comments/votes, task comments, event RSVPs, poll votes, and capsule recipients.

### 2. Frontend Hardening (`c:\CIRCLE\src\` & `index.html`)
- [`src/services/storage.ts`](src/services/storage.ts): Added `BUCKET_LIMITS` and `validateUploadFile()` enforcing exact byte limits and MIME allowlists matching the Storage buckets.
- [`src/services/account.ts`](src/services/account.ts): Replaced raw filename extension extraction in `uploadAvatar()` with strict `AVATAR_MIME_EXTENSIONS` mapping.
- [`src/services/ideas.ts`](src/services/ideas.ts): Removed unsafe `as Parameters<typeof uploadPrivateFile>[0]` cast.
- [`src/pages/IdeasPage.tsx`](src/pages/IdeasPage.tsx): Added explicit `accept=` attribute to `#idea-files`.
- [`src/pages/ProjectsPage.tsx`](src/pages/ProjectsPage.tsx): Added explicit `accept=` attribute to `#proj-file-input` and strengthened link relation to `rel="noopener noreferrer"`.
- [`src/pages/SignUpPage.tsx`](src/pages/SignUpPage.tsx): Cleared `PENDING_INVITE_KEY` from `sessionStorage` when `signUpError` occurs.
- [`src/pages/SignInPage.tsx`](src/pages/SignInPage.tsx): Surfaced an error toast when redeeming a pending invite fails after sign-in instead of silently swallowing it.
- [`src/contexts/AuthContext.tsx`](src/contexts/AuthContext.tsx): Cleared `PENDING_INVITE_KEY` in `signOut()` and wrapped profile reset in `finally`.
- [`src/router.tsx`](src/router.tsx): Moved `/onboarding` inside `ProtectedRoute`.
- [`src/pages/ResetPasswordPage.tsx`](src/pages/ResetPasswordPage.tsx): Added loading and missing/expired recovery session guard UI.
- [`index.html`](index.html): Added `<meta name="referrer" content="strict-origin-when-cross-origin" />`.

---

## Operational Recommendations (Supabase Dashboard & Hosting)

1. **Apply Migration `20261229001300_security_hardening.sql`** to project `tjdhzqgtescsakdqtjtt` and run rolled-back negative tests for all HIGH fixes + verify `SELECT count(*) FROM auth.users` / `public.profiles` has zero leftover test accounts.
2. **Server-Side Invite Gate (HIGH):** Disable open public signups or add a Supabase **Before User Created Auth Hook** that validates a hashed invite token server-side, because client-side validation in `SignUpPage.tsx` can be bypassed via direct REST calls using the public anon key.
3. **Auth Rate Limits & CAPTCHA:** Enable Cloudflare Turnstile or hCaptcha in Supabase Auth settings and tune rate limits on sign-up, sign-in, password reset, and RPC calls (especially `validate_circle_invite`).
4. **Leaked Password Protection:** Enable HaveIBeenPwned / leaked password protection in Supabase Auth password settings.
5. **Redirect URL Allowlist:** Restrict Supabase Auth Site URL and Redirect URLs strictly to exact production origins.
6. **HTTP Security Headers (Hosting Layer):** Configure `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `frame-ancestors 'none'`.
7. **Storage Orphan Cleanup:** Schedule a server-side cleanup job (Edge Function or cron) to remove Storage objects when `delete_my_account()` cascades row deletions.
8. **JWT Revocation on Deletion:** Consider short JWT TTLs and refreshing/revoking sessions on account deletion.
