import * as React from 'react';
import { BellRing, CalendarHeart, Loader2, MapPin, Plus } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageLoadingSkeleton } from '@/components/common/LoadingState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { cn } from '@/lib/utils';
import { listMyCircles, type CircleRow } from '@/services/circles';
import {
  castPollVote,
  createEvent,
  createPoll,
  listEvents,
  listPolls,
  rsvpEvent,
  sendEventReminder,
  type EventSummary,
  type PollSummary,
  type RsvpStatus,
} from '@/services/events';

const RSVP_OPTIONS: { value: RsvpStatus; label: string }[] = [
  { value: 'going', label: 'Going' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'not_going', label: 'Not Going' },
];

export function EventsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = React.useState<'events' | 'polls'>('events');
  const [circles, setCircles] = React.useState<CircleRow[]>([]);
  const [events, setEvents] = React.useState<EventSummary[]>([]);
  const [polls, setPolls] = React.useState<PollSummary[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [open, setOpen] = React.useState(false);
  const [circleId, setCircleId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [startsAt, setStartsAt] = React.useState('');
  const [pollOptionsText, setPollOptionsText] = React.useState('');
  const [isSaving, setIsSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [cRows, eRows, pRows] = await Promise.all([
        listMyCircles(),
        listEvents(),
        listPolls(),
      ]);
      setCircles(cRows);
      setEvents(eRows);
      setPolls(pRows);
      if (cRows[0] && !circleId) setCircleId(cRows[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load events and polls.');
    } finally {
      setIsLoading(false);
    }
  }, [circleId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !circleId || !title.trim()) return;
    setIsSaving(true);
    try {
      if (activeTab === 'events') {
        await createEvent({
          circleId,
          createdBy: user.id,
          title,
          description,
          location,
          startsAtIso: new Date(startsAt).toISOString(),
        });
        toast({ title: 'Event created', variant: 'success' });
      } else {
        const opts = pollOptionsText.split('\n').map((s) => s.trim()).filter(Boolean);
        if (opts.length < 2) {
          toast({ title: 'Enter at least 2 poll options (one per line)', variant: 'error' });
          setIsSaving(false);
          return;
        }
        await createPoll({ circleId, createdBy: user.id, question: title, options: opts });
        toast({ title: 'Poll created', variant: 'success' });
      }
      setTitle('');
      setDescription('');
      setLocation('');
      setStartsAt('');
      setPollOptionsText('');
      setOpen(false);
      await load();
    } catch (err) {
      toast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRsvp = async (eventId: string, status: RsvpStatus) => {
    if (!user) return;
    try {
      await rsvpEvent({ eventId, userId: user.id, status });
      toast({ title: `RSVP set to ${status.replace('_', ' ')}`, variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'RSVP failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleRemind = async (eventId: string) => {
    try {
      const count = await sendEventReminder(eventId);
      toast({ title: `Reminder sent to ${count} member(s)`, variant: 'success' });
    } catch (err) {
      toast({
        title: 'Could not send reminder',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleVote = async (pollId: string, optionId: string) => {
    try {
      await castPollVote(pollId, optionId);
      await load();
    } catch (err) {
      toast({
        title: 'Vote failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Events & Polls"
        description="Plan private hangouts, collect RSVPs, send reminders, and vote together."
        actions={
          <Button
            onClick={() => setOpen(true)}
            disabled={circles.length === 0}
            className="bg-gradient-brand text-white shadow-glow-sm"
          >
            <Plus className="h-4 w-4" />
            New {activeTab === 'events' ? 'event' : 'poll'}
          </Button>
        }
      />

      <div className="inline-flex rounded-xl border border-border bg-secondary/45 p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'events'}
          onClick={() => setActiveTab('events')}
          className={cn(
            'rounded-lg px-4 py-1.5 text-xs font-medium transition-colors',
            activeTab === 'events' ? 'bg-primary text-white shadow-glow-sm' : 'text-muted-foreground'
          )}
        >
          Events ({events.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'polls'}
          onClick={() => setActiveTab('polls')}
          className={cn(
            'rounded-lg px-4 py-1.5 text-xs font-medium transition-colors',
            activeTab === 'polls' ? 'bg-primary text-white shadow-glow-sm' : 'text-muted-foreground'
          )}
        >
          Polls ({polls.length})
        </button>
      </div>

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : activeTab === 'events' ? (
        events.length === 0 ? (
          <EmptyState
            icon={CalendarHeart}
            title="No upcoming events"
            description="Create a private event for your circle to coordinate dates, locations, and RSVPs."
            action={
              circles.length > 0 ? (
                <Button onClick={() => setOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Create event
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {events.map((ev) => (
              <Card key={ev.id} className="border-border/80 bg-card/85">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="default" className="text-[10px]">
                      {ev.circle_name}
                    </Badge>
                    {ev.created_by === user?.id && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-lavender"
                        onClick={() => void handleRemind(ev.id)}
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        Remind
                      </Button>
                    )}
                  </div>
                  <CardTitle className="pt-1 text-base">{ev.title}</CardTitle>
                  <CardDescription>{new Date(ev.starts_at).toLocaleString()}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {ev.location && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 text-lavender" />
                      {ev.location}
                    </p>
                  )}
                  {ev.description && (
                    <p className="text-xs text-muted-foreground">{ev.description}</p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {RSVP_OPTIONS.map((opt) => (
                      <Button
                        key={opt.value}
                        size="sm"
                        variant={ev.my_rsvp === opt.value ? 'default' : 'outline'}
                        onClick={() => void handleRsvp(ev.id, opt.value)}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {ev.going_count} going · {ev.maybe_count} maybe · {ev.not_going_count} not going
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : polls.length === 0 ? (
        <EmptyState
          icon={CalendarHeart}
          title="No active polls"
          description="Create a quick poll so your circle can vote on dates, places, or ideas."
          action={
            circles.length > 0 ? (
              <Button onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" />
                Create poll
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {polls.map((poll) => (
            <Card key={poll.id} className="border-border/80 bg-card/85">
              <CardHeader>
                <Badge variant="default" className="w-fit text-[10px]">
                  {poll.circle_name}
                </Badge>
                <CardTitle className="pt-1 text-base">{poll.question}</CardTitle>
                <CardDescription>{poll.total_votes} total vote(s)</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {poll.options.map((opt) => {
                  const pct =
                    poll.total_votes > 0 ? Math.round((opt.vote_count * 100) / poll.total_votes) : 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void handleVote(poll.id, opt.id)}
                      className={cn(
                        'relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                        opt.voted_by_me ? 'border-primary/60' : 'border-border/80 hover:border-primary/40'
                      )}
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-primary/20 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-2">
                        <span className="font-medium text-foreground">{opt.label}</span>
                        <span className="text-muted-foreground">
                          {opt.vote_count} ({pct}%)
                        </span>
                      </div>
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{activeTab === 'events' ? 'Create event' : 'Create poll'}</DialogTitle>
            <DialogDescription>Private to members of the selected circle.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ep-circle">Circle</Label>
              <select
                id="ep-circle"
                value={circleId}
                onChange={(e) => setCircleId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
                required
              >
                {circles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ep-title">{activeTab === 'events' ? 'Event title' : 'Question'}</Label>
              <Input
                id="ep-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            {activeTab === 'events' ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="ep-date">Date & time</Label>
                  <Input
                    id="ep-date"
                    type="datetime-local"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ep-location">Location (optional)</Label>
                  <Input
                    id="ep-location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ep-desc">Description (optional)</Label>
                  <Textarea
                    id="ep-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="ep-opts">Options (one per line)</Label>
                <Textarea
                  id="ep-opts"
                  rows={4}
                  placeholder={'Friday\nSaturday\nSunday'}
                  value={pollOptionsText}
                  onChange={(e) => setPollOptionsText(e.target.value)}
                  required
                />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
