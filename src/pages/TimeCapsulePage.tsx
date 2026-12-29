import * as React from 'react';
import {
  Clock,
  Hourglass,
  ImagePlus,
  Loader2,
  Lock,
  Plus,
  Unlock,
} from 'lucide-react';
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
import {
  createTimeCapsule,
  listCapsuleMedia,
  listTimeCapsules,
  markCapsuleOpened,
  type HydratedCapsuleMedia,
  type TimeCapsuleSummary,
} from '@/services/capsules';
import { listCircleMembers, listMyCircles, type CircleMemberItem, type CircleRow } from '@/services/circles';

function formatCountdown(unlockAtIso: string, serverNowIso: string, elapsedMs: number): string {
  const remaining = new Date(unlockAtIso).getTime() - (new Date(serverNowIso).getTime() + elapsedMs);
  if (remaining <= 0) return 'Ready to unlock';
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${days}d ${hours}h ${mins}m ${secs}s`;
}

export function TimeCapsulePage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [circles, setCircles] = React.useState<CircleRow[]>([]);
  const [capsules, setCapsules] = React.useState<TimeCapsuleSummary[]>([]);
  const [members, setMembers] = React.useState<CircleMemberItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = React.useState(0);

  const [open, setOpen] = React.useState(false);
  const [circleId, setCircleId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [unlockAt, setUnlockAt] = React.useState('');
  const [recipientIds, setRecipientIds] = React.useState<string[]>([]);
  const [files, setFiles] = React.useState<File[]>([]);
  const [isCreating, setIsCreating] = React.useState(false);

  const [viewing, setViewing] = React.useState<TimeCapsuleSummary | null>(null);
  const [viewingMedia, setViewingMedia] = React.useState<HydratedCapsuleMedia[]>([]);

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [circleRows, capRows] = await Promise.all([listMyCircles(), listTimeCapsules()]);
      setCircles(circleRows);
      setCapsules(capRows);
      setElapsedMs(0);
      if (circleRows[0] && !circleId) setCircleId(circleRows[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load time capsules.');
    } finally {
      setIsLoading(false);
    }
  }, [circleId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    const t = window.setInterval(() => setElapsedMs((ms) => ms + 1000), 1000);
    return () => window.clearInterval(t);
  }, []);

  React.useEffect(() => {
    if (!circleId) return;
    void listCircleMembers(circleId).then(setMembers).catch(() => setMembers([]));
  }, [circleId]);

  const toggleRecipient = (uid: string) => {
    setRecipientIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !circleId || !title.trim() || !message.trim() || !unlockAt) return;
    setIsCreating(true);
    try {
      await createTimeCapsule({
        circleId,
        createdBy: user.id,
        title,
        message,
        unlockAtIso: new Date(unlockAt).toISOString(),
        recipientIds,
        files,
      });
      setTitle('');
      setMessage('');
      setUnlockAt('');
      setRecipientIds([]);
      setFiles([]);
      setOpen(false);
      toast({ title: 'Time capsule sealed', variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not seal capsule',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleOpenCapsule = async (cap: TimeCapsuleSummary) => {
    try {
      if (cap.is_unlocked && !cap.my_opened_at) {
        await markCapsuleOpened(cap.id);
      }
      const media = await listCapsuleMedia(cap.id);
      setViewingMedia(media);
      setViewing(cap);
    } catch (err) {
      toast({
        title: 'Capsule is still locked',
        description: err instanceof Error ? err.message : 'Wait for the unlock date.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Time Capsule"
        description="Seal letters, photos, and videos. Unlock dates are enforced strictly by the server clock."
        actions={
          <Button
            onClick={() => setOpen(true)}
            disabled={circles.length === 0}
            className="bg-gradient-brand text-white shadow-glow-sm"
          >
            <Plus className="h-4 w-4" />
            Seal capsule
          </Button>
        }
      />

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : capsules.length === 0 ? (
        <EmptyState
          icon={Hourglass}
          title="No time capsules yet"
          description={
            circles.length === 0
              ? 'Create or join a circle first to seal memories for the future.'
              : 'Seal a message, photo, or video and pick a future date when your circle can unlock it.'
          }
          action={
            circles.length > 0 ? (
              <Button onClick={() => setOpen(true)}>
                <Lock className="h-4 w-4" />
                Seal first capsule
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {capsules.map((cap) => {
            const canOpen = cap.is_unlocked || cap.created_by === user?.id;
            return (
              <Card
                key={cap.id}
                className="border-border/80 bg-gradient-to-br from-card via-card to-primary/10"
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={cap.is_unlocked ? 'default' : 'secondary'}>
                      {cap.is_unlocked ? (
                        <>
                          <Unlock className="h-3 w-3" />
                          Unlocked
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          Locked
                        </>
                      )}
                    </Badge>
                    <span className="text-[11px] text-lavender">{cap.circle_name}</span>
                  </div>
                  <CardTitle className="pt-2 text-base">{cap.title}</CardTitle>
                  <CardDescription>
                    By {cap.creator_display_name} · Unlocks{' '}
                    {new Date(cap.unlock_at).toLocaleString()}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {!cap.is_unlocked && (
                    <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-secondary/50 px-3 py-2 font-mono text-xs text-lavender">
                      <Clock className="h-3.5 w-3.5" />
                      {formatCountdown(cap.unlock_at, cap.server_now, elapsedMs)}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{cap.media_count} attachment(s)</span>
                    <Button
                      size="sm"
                      variant={canOpen ? 'default' : 'outline'}
                      disabled={!canOpen}
                      onClick={() => void handleOpenCapsule(cap)}
                    >
                      {cap.is_unlocked ? 'Open capsule' : cap.created_by === user?.id ? 'Preview (creator)' : 'Sealed'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* View Unlocked Capsule */}
      <Dialog open={Boolean(viewing)} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{viewing?.title}</DialogTitle>
            <DialogDescription>
              Sealed by {viewing?.creator_display_name} · Unlocked on{' '}
              {viewing ? new Date(viewing.unlock_at).toLocaleString() : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <p className="whitespace-pre-wrap rounded-xl border border-border bg-secondary/45 p-4 text-sm text-foreground">
              {viewing?.message}
            </p>
            {viewingMedia.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {viewingMedia.map((m) =>
                  m.mime_type.startsWith('video/') && m.signedUrl ? (
                    <video key={m.id} src={m.signedUrl} controls className="w-full rounded-xl" />
                  ) : m.signedUrl ? (
                    <img
                      key={m.id}
                      src={m.signedUrl}
                      alt={m.file_name}
                      className="max-h-60 w-full rounded-xl object-cover"
                    />
                  ) : null
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create Capsule Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Seal a time capsule</DialogTitle>
            <DialogDescription>
              Hidden from recipients until the unlock date arrives on the database server clock.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cap-circle">Circle</Label>
              <select
                id="cap-circle"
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
              <Label htmlFor="cap-title">Title</Label>
              <Input
                id="cap-title"
                placeholder="e.g. New Year letters"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cap-date">Unlock date & time</Label>
              <Input
                id="cap-date"
                type="datetime-local"
                value={unlockAt}
                onChange={(e) => setUnlockAt(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cap-msg">Message</Label>
              <Textarea
                id="cap-msg"
                rows={4}
                placeholder="Write a message for the future..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
            </div>
            {members.length > 0 && (
              <div className="space-y-1.5">
                <Label>Eligible recipients (optional)</Label>
                <div className="flex flex-wrap gap-1.5">
                  {members.map((m) => (
                    <button
                      key={m.user_id}
                      type="button"
                      onClick={() => toggleRecipient(m.user_id)}
                      className={`rounded-full border px-2.5 py-1 text-xs ${
                        recipientIds.includes(m.user_id)
                          ? 'border-primary/50 bg-primary/20 text-lavender'
                          : 'border-border bg-secondary/45 text-muted-foreground'
                      }`}
                    >
                      {m.display_name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <label
              htmlFor="cap-files"
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-secondary/40 px-3 py-2.5 text-xs text-muted-foreground hover:border-primary/45"
            >
              <ImagePlus className="h-4 w-4 text-lavender" />
              <span>
                {files.length > 0 ? `${files.length} file(s) attached` : 'Attach photos or videos'}
              </span>
              <input
                id="cap-files"
                type="file"
                multiple
                accept="image/*,video/*"
                className="sr-only"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                Seal capsule
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
