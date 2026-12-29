# CIRCLEO — Supabase Backend Guide

This directory contains the PostgreSQL migrations for **CIRCLEO** (`tjdhzqgtescsakdqtjtt`).

## Migrations Applied

1. `20261229000100_core_schema.sql` — 32 tables with UUID PKs, foreign keys, `ON DELETE` rules, CHECK/UNIQUE constraints, timestamps, `updated_at` triggers, and indexes.
2. `20261229000200_security_functions.sql` — Non-exposed `private` schema helpers (`is_circle_member`, `is_circle_admin`, `is_circle_owner`, `is_conversation_member`, `is_friend`, `shares_circle_with`, `can_view_capsule`) and trusted `SECURITY DEFINER` RPCs restricted to `authenticated`.
3. `20261229000300_rls_policies.sql` — `ENABLE ROW LEVEL SECURITY` on all 32 tables, `REVOKE ALL` from `anon`, and strict membership-based policies.
4. `20261229000400_storage_buckets.sql` — 5 private Storage buckets (`public = false`) and path-scoped RLS policies.
5. `20261229000500_fix_time_capsules_select_policy.sql` — Breaks mutual RLS recursion between `time_capsules` and `capsule_recipients` using `private.is_capsule_recipient` and `private.is_capsule_creator`.

## Private Storage Buckets & Path Conventions

All buckets require **signed URLs** (`getSignedMediaUrl` in `src/services/storage.ts`):

| Bucket | Max Size | Path Convention |
| --- | --- | --- |
| `avatars` | 5 MB | `{user_id}/{filename}` |
| `post-media` | 50 MB | `{circle_id}/{user_id}/{filename}` |
| `message-attachments` | 25 MB | `{conversation_id}/{user_id}/{filename}` |
| `project-files` | 50 MB | `{circle_id}/{project_id}/{user_id}/{filename}` |
| `capsule-media` | 50 MB | `{circle_id}/{capsule_id}/{user_id}/{filename}` |

## Environment Variables

Frontend (`.env.local` — never commit):

```env
VITE_SUPABASE_URL=https://tjdhzqgtescsakdqtjtt.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_APP_NAME=CIRCLEO
```

> **Security:** Never expose `SUPABASE_SERVICE_ROLE_KEY` or secret keys in frontend code or `VITE_*` variables.

## Recommended Supabase Dashboard Settings

1. **Authentication → Providers → Email:** Keep email/password enabled and configure **Confirm email** as desired for production.
2. **Authentication → URL Configuration:** Set **Site URL** and **Redirect URLs** for your local (`http://localhost:5173`) and deployed origins.
3. **Database → Replication (Realtime):** Enable Realtime on `messages`, `notifications`, and `post_reactions` when wiring live subscriptions.
4. **Storage:** Confirm all 5 buckets remain **Private** (`public = false`).

## Verification

- All 32 tables have RLS enabled and zero anonymous access.
- Multi-user simulated RLS test suite verified:
  - Owner A creates circle, invite, post, sealed future capsule, and unlocked past capsule.
  - User B cannot view circle/post before redeeming invite; after redeeming, B sees circle posts and unlocked capsules, but **cannot** view invite codes (admin-only) or sealed future capsules.
  - Outsider C sees `0` rows across `circles`, `posts`, `messages`, `profiles`, and `time_capsules`.
- Generated TypeScript types saved at [src/types/database.ts](../src/types/database.ts).
