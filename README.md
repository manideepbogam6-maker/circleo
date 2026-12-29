# CIRCLEO

> Your circle. Your memories. Your world.

CIRCLEO is an invite-only, friends-only private social networking web application. There are no public profiles and no public discovery.

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript
- **Styling:** Tailwind CSS, shadcn/ui (Radix primitives), Lucide icons
- **Routing:** React Router
- **Validation:** Zod
- **Backend:** Supabase (Auth, PostgreSQL, Storage, Realtime)
- **Tooling:** ESLint, Prettier

## Project Structure

```text
src/
├── components/
│   ├── common/          # BrandMark, EmptyState, ErrorState, ErrorBoundary, LoadingState
│   ├── layout/          # Sidebar, MobileNav, PageHeader
│   └── ui/              # Reusable shadcn/ui primitives (Button, Card, Input, etc.)
├── config/
│   └── navigation.ts    # Primary, secondary, and mobile navigation config
├── contexts/
│   └── AuthContext.tsx  # Supabase Auth session provider
├── layouts/
│   ├── AppLayout.tsx    # Responsive authenticated shell (desktop sidebar + mobile bars)
│   └── AuthLayout.tsx   # Minimal centered layout for sign-in and invite redemption
├── lib/
│   ├── env.ts           # Zod-validated environment configuration
│   ├── schemas.ts       # Zod validation schemas and shared domain types
│   ├── supabase.ts      # Supabase client initialization
│   └── utils.ts         # Class name merging helper (cn)
├── pages/               # Route-level pages (Home, Memories, Circles, Messages, etc.)
├── App.tsx              # Root providers and router mount
├── index.css            # Dark premium design tokens and global styles
├── main.tsx             # Application entrypoint
└── router.tsx           # React Router configuration
```

## Getting Started

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:

   ```bash
   cp .env.example .env.local
   ```

   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
   VITE_APP_NAME=CIRCLEO
   ```

3. **Start the development server:**

   ```bash
   npm run dev
   ```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build locally |
| `npm run typecheck` | Run TypeScript type checking |
| `npm run lint` | Run ESLint across the repository |
| `npm run lint:fix` | Automatically fix ESLint issues |
| `npm run format` | Format source files with Prettier |
| `npm run format:check` | Check formatting with Prettier |

## Integration Status

This repository currently contains the **application foundation**:

- **Completed:** Design system, responsive app shell, React Router routes, reusable UI & state components (`Loading`, `Empty`, `Error`, `ErrorBoundary`), Zod environment/form schemas, Supabase client initialization, and Auth session context (`signInWithPassword` wired on `/sign-in`).
- **Not yet implemented (requires database schema & backend setup):** PostgreSQL tables and Row Level Security policies (`profiles`, `circles`, `memberships`, `invites`, `posts`, `memories`, `messages`, `notifications`), invite redemption RPC/Edge Function, Storage buckets for media, and Realtime subscriptions.
