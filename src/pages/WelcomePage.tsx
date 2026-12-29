import { Link } from 'react-router-dom';
import { ArrowRight, Hourglass, Images, Lock, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { BrandMark } from '@/components/common/BrandMark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const pillars = [
  {
    icon: Lock,
    title: 'Strictly invite-only',
    description: 'No public feeds, no follower counts, no discovery algorithms. Only invited friends.',
  },
  {
    icon: Images,
    title: 'Shared Memory Wall',
    description: 'Collect photos, reflections, and inside moments in quiet, private galleries.',
  },
  {
    icon: Sparkles,
    title: 'Plan & create together',
    description: 'Use Idea Space, projects, tasks, events, and polls built for small trusted groups.',
  },
  {
    icon: Hourglass,
    title: 'Time Capsules',
    description: 'Seal letters and memories together and unlock them on a date you choose.',
  },
];

export function WelcomePage() {
  return (
    <div className="min-h-screen bg-transparent">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <BrandMark />
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link to="/sign-in">Sign in</Link>
            </Button>
            <Button size="sm" asChild className="bg-gradient-brand text-white shadow-glow-sm">
              <Link to="/invite">Have an invite?</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <section className="mx-auto max-w-3xl text-center animate-fade-in">
          <Badge variant="default" className="mb-5 px-3 py-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            Private, friends-only social space
          </Badge>
          <h1 className="font-display text-4xl font-bold tracking-tight text-foreground sm:text-6xl">
            Your circle. <span className="text-gradient-brand">Your memories.</span> Your world.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            CIRCLEO is a calm, invite-only corner of the internet built exclusively for the friends
            who actually matter.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              size="lg"
              asChild
              className="w-full bg-gradient-brand text-white shadow-glow sm:w-auto"
            >
              <Link to="/invite">
                Redeem invite code
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild className="w-full sm:w-auto">
              <Link to="/sign-up">Create invited account</Link>
            </Button>
          </div>
        </section>

        <section className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map(({ icon: Icon, title, description }) => (
            <Card
              key={title}
              className="border-border/80 bg-card/75 transition-all hover:border-primary/40 hover:bg-card"
            >
              <CardContent className="p-5">
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-lavender">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="font-display text-base font-semibold text-foreground">{title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {description}
                </p>
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="mt-16 rounded-2xl border border-primary/25 bg-gradient-to-br from-secondary/80 via-card/90 to-primary/10 p-8 text-center sm:p-10">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/35 bg-primary/15 text-lavender">
            <Users className="h-5 w-5" />
          </div>
          <h2 className="font-display text-2xl font-semibold text-foreground">
            Built for small circles, not crowds
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            No likes race. No public profile pages. Everything stays encrypted, scoped, and visible
            only to members you personally invite.
          </p>
        </section>
      </main>
    </div>
  );
}
