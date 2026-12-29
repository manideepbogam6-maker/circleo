import * as React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, KeyRound, Lock, Loader2, Plus, Users } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageLoadingSkeleton } from '@/components/common/LoadingState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/contexts/ToastContext';
import { createCircle, listMyCircles, type CircleRow } from '@/services/circles';

export function CirclesPage() {
  const { toast } = useToast();
  const [circles, setCircles] = React.useState<CircleRow[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await listMyCircles();
      setCircles(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load circles.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast({ title: 'Circle name must be at least 2 characters', variant: 'error' });
      return;
    }
    setIsCreating(true);
    try {
      const created = await createCircle(name.trim(), description.trim() || undefined);
      setCircles((prev) => [created, ...prev]);
      toast({ title: 'Circle created', description: `"${created.name}" is ready.`, variant: 'success' });
      setName('');
      setDescription('');
      setOpen(false);
    } catch (err) {
      toast({
        title: 'Could not create circle',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Circles"
        description="Private friend groups with invite-only membership and role-based permissions."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" asChild>
              <Link to="/invite">
                <KeyRound className="h-4 w-4" />
                Join via invite
              </Link>
            </Button>
            <Button
              onClick={() => setOpen(true)}
              className="bg-gradient-brand text-white shadow-glow-sm"
            >
              <Plus className="h-4 w-4" />
              Create circle
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : circles.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No circles yet"
          description="Create a private circle for your friends or join an existing one with an invitation token."
          action={
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" />
              Create your first circle
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {circles.map((circle) => (
            <Link
              key={circle.id}
              to={`/circles/${circle.id}`}
              className="group focus-ring rounded-xl"
            >
              <Card className="h-full border-border/80 bg-card/85 transition-all group-hover:border-primary/45 group-hover:bg-secondary/70">
                <CardContent className="flex h-full flex-col justify-between p-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-lavender">
                        <Users className="h-4 w-4" />
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Lock className="h-3 w-3 text-lavender" />
                        Private
                      </span>
                    </div>
                    <h2 className="font-display text-base font-semibold text-foreground">
                      {circle.name}
                    </h2>
                    {circle.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {circle.description}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center gap-1 text-xs font-medium text-lavender">
                    Open circle
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a private circle</DialogTitle>
            <DialogDescription>
              You will be the owner. Only people with your invite tokens can join.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="circle-name">Circle name</Label>
              <Input
                id="circle-name"
                placeholder="e.g. Weekend Crew"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isCreating}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="circle-desc">Description (optional)</Label>
              <Textarea
                id="circle-desc"
                placeholder="What is this circle for?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isCreating}
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                Create circle
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
