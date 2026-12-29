import * as React from 'react';
import {
  ArrowBigDown,
  ArrowBigUp,
  Columns,
  FileText,
  FolderPlus,
  LayoutGrid,
  Lightbulb,
  Loader2,
  MessageCircle,
  Paperclip,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageLoadingSkeleton } from '@/components/common/LoadingState';
import { PageHeader } from '@/components/layout/PageHeader';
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
  IDEA_STATUS_LABELS,
  addIdeaComment,
  createIdea,
  createIdeaBoard,
  deleteIdea,
  listIdeaBoards,
  listIdeaComments,
  listIdeas,
  updateIdeaStatus,
  voteIdea,
  type IdeaBoardRow,
  type IdeaCommentItem,
  type IdeaItem,
  type IdeaStatus,
} from '@/services/ideas';

const STATUSES: IdeaStatus[] = ['new', 'discussing', 'approved', 'in_progress', 'completed'];

export function IdeasPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [circles, setCircles] = React.useState<CircleRow[]>([]);
  const [boards, setBoards] = React.useState<IdeaBoardRow[]>([]);
  const [ideas, setIdeas] = React.useState<IdeaItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [selectedBoardId, setSelectedBoardId] = React.useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = React.useState<IdeaStatus | null>(null);
  const [sortBy, setSortBy] = React.useState<'newest' | 'top'>('newest');
  const [viewMode, setViewMode] = React.useState<'cards' | 'board'>('cards');

  // Create Board modal
  const [boardOpen, setBoardOpen] = React.useState(false);
  const [boardCircleId, setBoardCircleId] = React.useState('');
  const [boardTitle, setBoardTitle] = React.useState('');
  const [boardDesc, setBoardDesc] = React.useState('');

  // Create Idea modal
  const [ideaOpen, setIdeaOpen] = React.useState(false);
  const [ideaBoardId, setIdeaBoardId] = React.useState('');
  const [ideaTitle, setIdeaTitle] = React.useState('');
  const [ideaBody, setIdeaBody] = React.useState('');
  const [ideaCategory, setIdeaCategory] = React.useState('');
  const [ideaFiles, setIdeaFiles] = React.useState<File[]>([]);
  const [isSaving, setIsSaving] = React.useState(false);

  // Comments
  const [openCommentsId, setOpenCommentsId] = React.useState<string | null>(null);
  const [comments, setComments] = React.useState<IdeaCommentItem[]>([]);
  const [commentDraft, setCommentDraft] = React.useState('');

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [circleRows, boardRows, ideaRows] = await Promise.all([
        listMyCircles(),
        listIdeaBoards(),
        listIdeas({ boardId: selectedBoardId, status: selectedStatus }),
      ]);
      setCircles(circleRows);
      setBoards(boardRows);
      setIdeas(ideaRows);
      if (circleRows[0] && !boardCircleId) setBoardCircleId(circleRows[0].id);
      if (boardRows[0] && !ideaBoardId) setIdeaBoardId(boardRows[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Idea Space.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedBoardId, selectedStatus, boardCircleId, ideaBoardId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const sortedIdeas = React.useMemo(() => {
    const copy = [...ideas];
    if (sortBy === 'top') copy.sort((a, b) => b.vote_score - a.vote_score);
    return copy;
  }, [ideas, sortBy]);

  const handleCreateBoard = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !boardCircleId || boardTitle.trim().length < 2) return;
    try {
      const created = await createIdeaBoard({
        circleId: boardCircleId,
        title: boardTitle,
        description: boardDesc,
        userId: user.id,
      });
      setBoardTitle('');
      setBoardDesc('');
      setBoardOpen(false);
      setIdeaBoardId(created.id);
      toast({ title: 'Idea board created', variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not create board',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleCreateIdea = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const targetBoard = boards.find((b) => b.id === ideaBoardId);
    if (!user || !targetBoard || ideaTitle.trim().length < 2) return;
    setIsSaving(true);
    try {
      await createIdea({
        boardId: targetBoard.id,
        circleId: targetBoard.circle_id,
        authorId: user.id,
        title: ideaTitle,
        body: ideaBody,
        category: ideaCategory,
        files: ideaFiles,
      });
      setIdeaTitle('');
      setIdeaBody('');
      setIdeaCategory('');
      setIdeaFiles([]);
      setIdeaOpen(false);
      toast({ title: 'Idea added', variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not add idea',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleVote = async (idea: IdeaItem, value: 1 | -1) => {
    if (!user) return;
    try {
      await voteIdea({ ideaId: idea.id, userId: user.id, value, currentVote: idea.my_vote });
      await load();
    } catch (err) {
      toast({
        title: 'Could not record vote',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleStatusChange = async (ideaId: string, status: IdeaStatus) => {
    try {
      await updateIdeaStatus(ideaId, status);
      setIdeas((prev) => prev.map((i) => (i.id === ideaId ? { ...i, status } : i)));
      toast({ title: `Status moved to ${IDEA_STATUS_LABELS[status]}`, variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not update status',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (ideaId: string) => {
    try {
      await deleteIdea(ideaId);
      setIdeas((prev) => prev.filter((i) => i.id !== ideaId));
      toast({ title: 'Idea deleted', variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not delete idea',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleToggleComments = async (ideaId: string) => {
    if (openCommentsId === ideaId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(ideaId);
    const rows = await listIdeaComments(ideaId).catch(() => []);
    setComments(rows);
  };

  const handleAddComment = async (e: React.FormEvent<HTMLFormElement>, ideaId: string) => {
    e.preventDefault();
    if (!user || !commentDraft.trim()) return;
    try {
      await addIdeaComment({ ideaId, authorId: user.id, body: commentDraft });
      setCommentDraft('');
      const rows = await listIdeaComments(ideaId);
      setComments(rows);
      setIdeas((prev) =>
        prev.map((i) => (i.id === ideaId ? { ...i, comment_count: i.comment_count + 1 } : i))
      );
    } catch (err) {
      toast({
        title: 'Could not add comment',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const renderIdeaCard = (idea: IdeaItem) => (
    <Card key={idea.id} className="border-border/80 bg-card/85">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <Badge variant="default" className="text-[10px]">
                {idea.board_title}
              </Badge>
              {idea.category && (
                <Badge variant="secondary" className="text-[10px]">
                  {idea.category}
                </Badge>
              )}
            </div>
            <h3 className="font-display text-sm font-semibold text-foreground">{idea.title}</h3>
            {idea.body && (
              <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{idea.body}</p>
            )}
          </div>
          {idea.author_id === user?.id && (
            <Button
              size="icon"
              variant="ghost"
              aria-label="Delete idea"
              onClick={() => void handleDelete(idea.id)}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          )}
        </div>

        {idea.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {idea.attachments.map((att) =>
              att.mime_type.startsWith('image/') && att.signedUrl ? (
                <img
                  key={att.id}
                  src={att.signedUrl}
                  alt={att.file_name}
                  className="h-24 w-24 rounded-lg object-cover border border-border"
                />
              ) : (
                <a
                  key={att.id}
                  href={att.signedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/50 px-2.5 py-1.5 text-[11px] text-lavender hover:underline"
                >
                  <FileText className="h-3 w-3" />
                  {att.file_name}
                </a>
              )
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleVote(idea, 1)}
              aria-label="Upvote idea"
              className={cn(
                'rounded-lg p-1 transition-colors hover:bg-secondary',
                idea.my_vote === 1 ? 'text-lavender' : 'text-muted-foreground'
              )}
            >
              <ArrowBigUp className="h-4 w-4" />
            </button>
            <span className="min-w-[1.5rem] text-center text-xs font-semibold text-foreground">
              {idea.vote_score}
            </span>
            <button
              type="button"
              onClick={() => void handleVote(idea, -1)}
              aria-label="Downvote idea"
              className={cn(
                'rounded-lg p-1 transition-colors hover:bg-secondary',
                idea.my_vote === -1 ? 'text-destructive' : 'text-muted-foreground'
              )}
            >
              <ArrowBigDown className="h-4 w-4" />
            </button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => void handleToggleComments(idea.id)}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {idea.comment_count}
            </Button>
          </div>

          <select
            aria-label="Idea status"
            value={idea.status}
            onChange={(e) => void handleStatusChange(idea.id, e.target.value as IdeaStatus)}
            className="h-7 rounded-lg border border-border bg-secondary/60 px-2 text-[11px] text-foreground"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {IDEA_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>

        {openCommentsId === idea.id && (
          <div className="space-y-2 border-t border-border/70 pt-2.5">
            {comments.map((c) => (
              <div key={c.id} className="rounded-lg bg-secondary/50 px-2.5 py-1.5 text-xs">
                <span className="font-semibold text-foreground">{c.author_display_name}</span>{' '}
                <span className="text-muted-foreground">{c.body}</span>
              </div>
            ))}
            <form
              onSubmit={(e) => void handleAddComment(e, idea.id)}
              className="flex items-center gap-2"
            >
              <Input
                placeholder="Add a comment..."
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                className="h-8 text-xs"
              />
              <Button type="submit" size="icon" className="h-8 w-8" aria-label="Post comment">
                <Send className="h-3.5 w-3.5" />
              </Button>
            </form>
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Idea Space"
        description="Private collaborative boards for brainstorming, voting, and tracking ideas."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={circles.length === 0}
              onClick={() => setBoardOpen(true)}
            >
              <FolderPlus className="h-4 w-4" />
              New board
            </Button>
            <Button
              disabled={boards.length === 0}
              onClick={() => setIdeaOpen(true)}
              className="bg-gradient-brand text-white shadow-glow-sm"
            >
              <Plus className="h-4 w-4" />
              New idea
            </Button>
          </div>
        }
      />

      {/* Filter & view toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by board"
            value={selectedBoardId ?? ''}
            onChange={(e) => setSelectedBoardId(e.target.value || null)}
            className="h-8 rounded-lg border border-border bg-secondary/50 px-2.5 text-xs text-foreground"
          >
            <option value="">All boards</option>
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={selectedStatus ?? ''}
            onChange={(e) => setSelectedStatus((e.target.value as IdeaStatus) || null)}
            className="h-8 rounded-lg border border-border bg-secondary/50 px-2.5 text-xs text-foreground"
          >
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {IDEA_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort ideas"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'top')}
            className="h-8 rounded-lg border border-border bg-secondary/50 px-2.5 text-xs text-foreground"
          >
            <option value="newest">Newest first</option>
            <option value="top">Top voted</option>
          </select>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-secondary/45 p-1">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            aria-label="Card view"
            className={cn(
              'rounded-lg p-1.5',
              viewMode === 'cards' ? 'bg-primary text-white' : 'text-muted-foreground'
            )}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('board')}
            aria-label="Board view"
            className={cn(
              'rounded-lg p-1.5',
              viewMode === 'board' ? 'bg-primary text-white' : 'text-muted-foreground'
            )}
          >
            <Columns className="h-4 w-4" />
          </button>
        </div>
      </div>

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : sortedIdeas.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title={boards.length === 0 ? 'No idea boards yet' : 'No ideas yet'}
          description={
            circles.length === 0
              ? 'Create or join a circle first to start brainstorming privately.'
              : boards.length === 0
                ? 'Create an idea board inside one of your circles to organize shared concepts.'
                : 'Add your first idea with notes, categories, and optional attachments.'
          }
          action={
            boards.length > 0 ? (
              <Button onClick={() => setIdeaOpen(true)}>
                <Plus className="h-4 w-4" />
                Add first idea
              </Button>
            ) : circles.length > 0 ? (
              <Button onClick={() => setBoardOpen(true)}>
                <FolderPlus className="h-4 w-4" />
                Create first board
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'board' ? (
        <div className="grid gap-4 overflow-x-auto pb-2 lg:grid-cols-5">
          {STATUSES.map((status) => {
            const columnIdeas = sortedIdeas.filter((i) => i.status === status);
            return (
              <div key={status} className="min-w-[240px] space-y-2.5">
                <div className="flex items-center justify-between rounded-lg border border-border/70 bg-secondary/50 px-3 py-2">
                  <span className="text-xs font-semibold text-foreground">
                    {IDEA_STATUS_LABELS[status]}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{columnIdeas.length}</span>
                </div>
                <div className="space-y-2.5">{columnIdeas.map(renderIdeaCard)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">{sortedIdeas.map(renderIdeaCard)}</div>
      )}

      {/* New Board Dialog */}
      <Dialog open={boardOpen} onOpenChange={setBoardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create idea board</DialogTitle>
            <DialogDescription>Private to the selected circle.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateBoard(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="board-circle">Circle</Label>
              <select
                id="board-circle"
                value={boardCircleId}
                onChange={(e) => setBoardCircleId(e.target.value)}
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
              <Label htmlFor="board-title">Board title</Label>
              <Input
                id="board-title"
                placeholder="e.g. Weekend Trips"
                value={boardTitle}
                onChange={(e) => setBoardTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="board-desc">Description (optional)</Label>
              <Textarea
                id="board-desc"
                value={boardDesc}
                onChange={(e) => setBoardDesc(e.target.value)}
                rows={2}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBoardOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Create board</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* New Idea Dialog */}
      <Dialog open={ideaOpen} onOpenChange={setIdeaOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add an idea</DialogTitle>
            <DialogDescription>Share a concept with your circle to discuss and vote on.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateIdea(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="idea-board">Board</Label>
              <select
                id="idea-board"
                value={ideaBoardId}
                onChange={(e) => setIdeaBoardId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
                required
              >
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-title">Title</Label>
              <Input
                id="idea-title"
                placeholder="e.g. Coastal cabin weekend"
                value={ideaTitle}
                onChange={(e) => setIdeaTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-cat">Category (optional)</Label>
              <Input
                id="idea-cat"
                placeholder="e.g. Travel, Creative, Food"
                value={ideaCategory}
                onChange={(e) => setIdeaCategory(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-body">Description</Label>
              <Textarea
                id="idea-body"
                placeholder="Describe your idea..."
                value={ideaBody}
                onChange={(e) => setIdeaBody(e.target.value)}
                rows={3}
              />
            </div>
            <label
              htmlFor="idea-files"
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-secondary/40 px-3 py-2.5 text-xs text-muted-foreground hover:border-primary/45"
            >
              <Paperclip className="h-4 w-4 text-lavender" />
              <span>
                {ideaFiles.length > 0
                  ? `${ideaFiles.length} file(s) attached`
                  : 'Attach images or files'}
              </span>
              <input
                id="idea-files"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,application/zip"
                className="sr-only"
                onChange={(e) => setIdeaFiles(Array.from(e.target.files ?? []))}
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIdeaOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save idea
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
