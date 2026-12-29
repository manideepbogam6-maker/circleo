import { Link, useOutletContext } from 'react-router-dom';
import {
  CalendarHeart,
  FolderKanban,
  Hourglass,
  Images,
  Lightbulb,
  MessageCircle,
  PenSquare,
  Sparkles,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { IntegrationNote } from '@/components/common/IntegrationNote';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface OutletCtx {
  openComposer?: () => void;
}

const quickSpaces = [
  { label: 'My Circles', description: 'Private friend groups', to: '/circles', icon: Users },
  { label: 'Memory Wall', description: 'Shared photo gallery', to: '/memories', icon: Images },
  { label: 'Messages', description: 'Private conversations', to: '/messages', icon: MessageCircle },
  { label: 'Idea Space', description: 'Capture shared ideas', to: '/ideas', icon: Lightbulb },
  { label: 'Projects', description: 'Collaborate together', to: '/projects', icon: FolderKanban },
  { label: 'Time Capsule', description: 'Locked future memories', to: '/capsules', icon: Hourglass },
  { label: 'Events & Polls', description: 'Plan hangouts & vote', to: '/events', icon: CalendarHeart },
];

export function HomePage() {
  const outlet = useOutletContext<OutletCtx>();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Your private overview across circles, memories, and shared spaces."
        actions={
          <Button
            onClick={() => outlet?.openComposer?.()}
            className="bg-gradient-brand text-white shadow-glow-sm"
          >
            <PenSquare className="h-4 w-4" />
            New post
          </Button>
        }
      />

      <IntegrationNote message="Feed, circles, and notifications are ready for Supabase tables and RLS policies. No sample users or fake posts are shown." />

      <section aria-label="Quick access">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickSpaces.map(({ label, description, to, icon: Icon }) => (
            <Link key={to} to={to} className="group focus-ring rounded-xl">
              <Card className="h-full border-border/80 bg-card/80 transition-all group-hover:border-primary/45 group-hover:bg-secondary/70">
                <CardContent className="flex items-center gap-3.5 p-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/15 text-lavender transition-transform group-hover:scale-105">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-foreground">{label}</p>
                    <p className="truncate text-xs text-muted-foreground">{description}</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="Circle activity">
        <h2 className="mb-3 font-display text-base font-semibold text-foreground">Recent activity</h2>
        <EmptyState
          icon={Sparkles}
          title="Your circle feed is quiet"
          description="Create a circle and invite friends to start sharing moments, photos, and notes privately."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild variant="outline">
                <Link to="/circles">Manage circles</Link>
              </Button>
              <Button onClick={() => outlet?.openComposer?.()}>Share first moment</Button>
            </div>
          }
        />
      </section>
    </div>
  );
}
