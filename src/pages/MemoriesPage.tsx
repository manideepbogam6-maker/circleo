import * as React from 'react';
import {
  Bookmark,
  Edit3,
  Flag,
  Grid,
  ImagePlus,
  Images,
  List,
  Loader2,
  Lock,
  MessageCircle,
  Send,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageLoadingSkeleton } from '@/components/common/LoadingState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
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
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { cn } from '@/lib/utils';
import { listMyCircles, type CircleRow } from '@/services/circles';
import {
  addPostComment,
  createMemoryPost,
  deleteMemoryPost,
  listMemoryWall,
  listPostComments,
  reportMemoryPost,
  togglePostReaction,
  toggleSaveMemory,
  updateMemoryPost,
  type MemoryCommentItem,
  type MemoryWallItem,
} from '@/services/posts';

const QUICK_EMOJIS = ['❤️', '✨', '😂', '🔥', '🥹'];

export function MemoriesPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [circles, setCircles] = React.useState<CircleRow[]>([]);
  const [selectedCircleId, setSelectedCircleId] = React.useState<string | null>(null);
  const [savedOnly, setSavedOnly] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<'timeline' | 'gallery'>('timeline');
  const [memories, setMemories] = React.useState<MemoryWallItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newCircleId, setNewCircleId] = React.useState('');
  const [newCaption, setNewCaption] = React.useState('');
  const [newFiles, setNewFiles] = React.useState<File[]>([]);
  const [isPublishing, setIsPublishing] = React.useState(false);

  // Edit modal
  const [editing, setEditing] = React.useState<MemoryWallItem | null>(null);
  const [editCaption, setEditCaption] = React.useState('');

  // Report modal
  const [reporting, setReporting] = React.useState<MemoryWallItem | null>(null);
  const [reportReason, setReportReason] = React.useState('');
  const [reportDetails, setReportDetails] = React.useState('');

  // Comments
  const [openCommentsId, setOpenCommentsId] = React.useState<string | null>(null);
  const [comments, setComments] = React.useState<MemoryCommentItem[]>([]);
  const [commentDraft, setCommentDraft] = React.useState('');
  const [loadingComments, setLoadingComments] = React.useState(false);

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [circleRows, wallRows] = await Promise.all([
        listMyCircles(),
        listMemoryWall({ circleId: selectedCircleId, savedOnly }),
      ]);
      setCircles(circleRows);
      setMemories(wallRows);
      if (circleRows[0] && !newCircleId) {
        setNewCircleId(circleRows[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Memory Wall.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedCircleId, savedOnly, newCircleId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handlePublish = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !newCircleId) return;
    if (!newCaption.trim() && newFiles.length === 0) {
      toast({ title: 'Add a caption or at least one photo/video', variant: 'error' });
      return;
    }
    setIsPublishing(true);
    try {
      await createMemoryPost({
        circleId: newCircleId,
        authorId: user.id,
        body: newCaption,
        files: newFiles,
        isMemoryPinned: true,
      });
      toast({ title: 'Memory shared to your circle', variant: 'success' });
      setNewCaption('');
      setNewFiles([]);
      setCreateOpen(false);
      await load();
    } catch (err) {
      toast({
        title: 'Could not publish memory',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await updateMemoryPost(editing.id, editCaption);
      setEditing(null);
      toast({ title: 'Memory updated', variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not update memory',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (postId: string) => {
    try {
      await deleteMemoryPost(postId);
      setMemories((prev) => prev.filter((m) => m.id !== postId));
      toast({ title: 'Memory deleted', variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not delete memory',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleReact = async (item: MemoryWallItem, emoji: string) => {
    if (!user) return;
    const existing = item.reactions.find((r) => r.user_id === user.id && r.emoji === emoji);
    try {
      await togglePostReaction({ postId: item.id, userId: user.id, emoji, existingId: existing?.id });
      await load();
    } catch (err) {
      toast({
        title: 'Could not react',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleToggleSave = async (item: MemoryWallItem) => {
    if (!user) return;
    try {
      await toggleSaveMemory({ postId: item.id, userId: user.id, currentlySaved: item.is_saved });
      setMemories((prev) =>
        prev.map((m) => (m.id === item.id ? { ...m, is_saved: !m.is_saved } : m))
      );
      toast({
        title: item.is_saved ? 'Removed from favorites' : 'Saved to favorites',
        variant: 'info',
      });
    } catch (err) {
      toast({
        title: 'Could not update favorite',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleOpenComments = async (postId: string) => {
    if (openCommentsId === postId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(postId);
    setLoadingComments(true);
    try {
      const list = await listPostComments(postId);
      setComments(list);
    } catch {
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent<HTMLFormElement>, postId: string) => {
    e.preventDefault();
    if (!user || !commentDraft.trim()) return;
    try {
      await addPostComment({ postId, authorId: user.id, body: commentDraft });
      setCommentDraft('');
      const list = await listPostComments(postId);
      setComments(list);
    } catch (err) {
      toast({
        title: 'Could not post comment',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleReportSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !reporting || !reportReason.trim()) return;
    try {
      await reportMemoryPost({
        postId: reporting.id,
        circleId: reporting.circle_id,
        reporterId: user.id,
        reason: reportReason,
        details: reportDetails,
      });
      setReporting(null);
      setReportReason('');
      setReportDetails('');
      toast({ title: 'Report submitted to circle admins', variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not submit report',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Memory Wall"
        description="Private, circle-scoped timelines and visual galleries for your friends."
        actions={
          <Button
            onClick={() => setCreateOpen(true)}
            disabled={circles.length === 0}
            className="bg-gradient-brand text-white shadow-glow-sm"
          >
            <ImagePlus className="h-4 w-4" />
            New memory
          </Button>
        }
      />

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCircleId(null)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
              selectedCircleId === null
                ? 'border-primary/45 bg-primary/15 text-lavender'
                : 'border-border bg-secondary/45 text-muted-foreground hover:text-foreground'
            )}
          >
            All my circles
          </button>
          {circles.map((circle) => (
            <button
              key={circle.id}
              type="button"
              onClick={() => setSelectedCircleId(circle.id)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                selectedCircleId === circle.id
                  ? 'border-primary/45 bg-primary/15 text-lavender'
                  : 'border-border bg-secondary/45 text-muted-foreground hover:text-foreground'
              )}
            >
              {circle.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSavedOnly((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
              savedOnly
                ? 'border-lavender/50 bg-lavender/15 text-lavender'
                : 'border-border bg-secondary/45 text-muted-foreground hover:text-foreground'
            )}
          >
            <Bookmark className="h-3 w-3" />
            Saved
          </button>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-secondary/45 p-1">
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            aria-label="Timeline view"
            className={cn(
              'rounded-lg p-1.5 transition-colors',
              viewMode === 'timeline' ? 'bg-primary text-white' : 'text-muted-foreground'
            )}
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('gallery')}
            aria-label="Gallery view"
            className={cn(
              'rounded-lg p-1.5 transition-colors',
              viewMode === 'gallery' ? 'bg-primary text-white' : 'text-muted-foreground'
            )}
          >
            <Grid className="h-4 w-4" />
          </button>
        </div>
      </div>

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : memories.length === 0 ? (
        <EmptyState
          icon={Images}
          title={savedOnly ? 'No saved memories yet' : 'No memories shared yet'}
          description={
            circles.length === 0
              ? 'Create or join a private circle first to start sharing photos and memories.'
              : 'Share photos, videos, and captions with your circle to build a private visual timeline.'
          }
          action={
            circles.length > 0 ? (
              <Button onClick={() => setCreateOpen(true)}>
                <ImagePlus className="h-4 w-4" />
                Share first memory
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'gallery' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {memories.flatMap((item) =>
            item.media.length > 0 ? (
              item.media.map((m) => (
                <div
                  key={m.id}
                  className="group relative aspect-square overflow-hidden rounded-2xl border border-border/80 bg-card"
                >
                  {m.mime_type.startsWith('video/') && m.signedUrl ? (
                    <video src={m.signedUrl} className="h-full w-full object-cover" muted />
                  ) : m.signedUrl ? (
                    <img
                      src={m.signedUrl}
                      alt={item.body || item.circle_name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : null}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 opacity-0 transition-opacity group-hover:opacity-100">
                    <p className="truncate text-xs font-medium text-white">
                      {item.author_display_name}
                    </p>
                    <p className="truncate text-[10px] text-lavender">{item.circle_name}</p>
                  </div>
                </div>
              ))
            ) : (
              <Card
                key={item.id}
                className="flex aspect-square flex-col justify-between bg-gradient-to-br from-secondary via-card to-primary/15 p-4"
              >
                <Badge variant="secondary" className="w-fit text-[10px]">
                  {item.circle_name}
                </Badge>
                <p className="line-clamp-4 text-sm text-foreground">{item.body}</p>
                <p className="text-[11px] text-muted-foreground">{item.author_display_name}</p>
              </Card>
            )
          )}
        </div>
      ) : (
        <div className="mx-auto max-w-2xl space-y-5">
          {memories.map((item) => {
            const isMine = item.author_id === user?.id;
            const grouped = item.reactions.reduce<Record<string, { count: number; mine?: string }>>(
              (acc, r) => {
                const cur = acc[r.emoji] ?? { count: 0 };
                cur.count += 1;
                if (r.user_id === user?.id) cur.mine = r.id;
                acc[r.emoji] = cur;
                return acc;
              },
              {}
            );

            return (
              <Card key={item.id} className="overflow-hidden border-border/80 bg-card/90">
                {/* Post header */}
                <div className="flex items-center justify-between gap-3 px-5 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="h-10 w-10">
                      <AvatarFallback>
                        {item.author_display_name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {item.author_display_name}
                      </p>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="text-lavender">{item.circle_name}</span>
                        <span>·</span>
                        <span>{new Date(item.created_at).toLocaleDateString()}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {isMine ? (
                      <>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit memory"
                          onClick={() => {
                            setEditing(item);
                            setEditCaption(item.body ?? '');
                          }}
                        >
                          <Edit3 className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete memory"
                          onClick={() => void handleDelete(item.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Report memory"
                        onClick={() => setReporting(item)}
                      >
                        <Flag className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Media */}
                {item.media.length > 0 && (
                  <div
                    className={cn(
                      'grid gap-1 bg-black/40',
                      item.media.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                    )}
                  >
                    {item.media.map((m) =>
                      m.mime_type.startsWith('video/') && m.signedUrl ? (
                        <video
                          key={m.id}
                          src={m.signedUrl}
                          controls
                          className="max-h-[520px] w-full object-cover"
                        />
                      ) : m.signedUrl ? (
                        <img
                          key={m.id}
                          src={m.signedUrl}
                          alt={item.body || 'Shared memory'}
                          className="max-h-[520px] w-full object-cover"
                        />
                      ) : null
                    )}
                  </div>
                )}

                <CardContent className="space-y-3 p-5">
                  {item.body && (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                      {item.body}
                    </p>
                  )}

                  {/* Actions row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1">
                      {QUICK_EMOJIS.map((emoji) => {
                        const info = grouped[emoji];
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => void handleReact(item, emoji)}
                            className={cn(
                              'rounded-full border px-2.5 py-1 text-xs transition-colors',
                              info?.mine
                                ? 'border-primary/50 bg-primary/20 text-foreground'
                                : 'border-border/70 bg-secondary/50 text-muted-foreground hover:border-primary/35'
                            )}
                          >
                            {emoji} {info ? info.count : ''}
                          </button>
                        );
                      })}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleOpenComments(item.id)}
                      >
                        <MessageCircle className="h-4 w-4" />
                        Comments
                      </Button>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={item.is_saved ? 'Remove from favorites' : 'Save memory'}
                      onClick={() => void handleToggleSave(item)}
                    >
                      <Bookmark
                        className={cn(
                          'h-4 w-4',
                          item.is_saved ? 'fill-lavender text-lavender' : 'text-muted-foreground'
                        )}
                      />
                    </Button>
                  </div>

                  {/* Comments section */}
                  {openCommentsId === item.id && (
                    <div className="space-y-3 border-t border-border/70 pt-3">
                      {loadingComments ? (
                        <p className="text-xs text-muted-foreground">Loading comments...</p>
                      ) : comments.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No comments yet.</p>
                      ) : (
                        <div className="space-y-2">
                          {comments.map((c) => (
                            <div
                              key={c.id}
                              className="rounded-lg bg-secondary/50 px-3 py-2 text-xs"
                            >
                              <span className="font-semibold text-foreground">
                                {c.author_display_name}
                              </span>{' '}
                              <span className="text-muted-foreground">{c.body}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <form
                        onSubmit={(e) => void handleAddComment(e, item.id)}
                        className="flex items-center gap-2"
                      >
                        <Input
                          placeholder="Add a comment..."
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value)}
                          className="h-9 text-xs"
                        />
                        <Button type="submit" size="icon" className="h-9 w-9" aria-label="Post comment">
                          <Send className="h-3.5 w-3.5" />
                        </Button>
                      </form>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Memory Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share a memory</DialogTitle>
            <DialogDescription>
              Private to your selected circle. Files are stored in encrypted private storage.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handlePublish(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="mem-circle">Circle</Label>
              <select
                id="mem-circle"
                value={newCircleId}
                onChange={(e) => setNewCircleId(e.target.value)}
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
              <Label htmlFor="mem-caption">Caption</Label>
              <Textarea
                id="mem-caption"
                placeholder="Write a story behind this moment..."
                value={newCaption}
                onChange={(e) => setNewCaption(e.target.value)}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mem-files">Photos or videos (multiple supported)</Label>
              <label
                htmlFor="mem-files"
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-6 text-center hover:border-primary/45"
              >
                <ImagePlus className="mb-1.5 h-6 w-6 text-lavender" />
                <span className="text-xs font-medium text-foreground">
                  {newFiles.length > 0
                    ? `${newFiles.length} file(s) selected`
                    : 'Choose photos or videos'}
                </span>
                <input
                  id="mem-files"
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  className="sr-only"
                  onChange={(e) => setNewFiles(Array.from(e.target.files ?? []))}
                />
              </label>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Lock className="h-3 w-3 text-lavender" />
              Circle members only · Private signed URLs
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPublishing}>
                {isPublishing && <Loader2 className="h-4 w-4 animate-spin" />}
                Share memory
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Modal */}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit caption</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
            <Textarea
              value={editCaption}
              onChange={(e) => setEditCaption(e.target.value)}
              rows={4}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit">Save changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Report Modal */}
      <Dialog open={Boolean(reporting)} onOpenChange={(o) => !o && setReporting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report content</DialogTitle>
            <DialogDescription>
              Sent privately to the admins of this circle for review.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleReportSubmit(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rep-reason">Reason</Label>
              <Input
                id="rep-reason"
                placeholder="e.g. Inappropriate media"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rep-details">Details (optional)</Label>
              <Textarea
                id="rep-details"
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReporting(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive">
                Submit report
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
