import * as React from 'react';
import {
  CheckSquare,
  Columns,
  List,
  Loader2,
  MessageCircle,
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
import { listCircleMembers, type CircleMemberItem } from '@/services/circles';
import {
  TASK_STATUS_LABELS,
  TASK_STATUS_ORDER,
  addTaskComment,
  createTask,
  deleteTask,
  listProjects,
  listTaskComments,
  listTasks,
  updateTaskStatus,
  type ProjectSummary,
  type TaskCommentItem,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
} from '@/services/projects';

export function TasksPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [projects, setProjects] = React.useState<ProjectSummary[]>([]);
  const [tasks, setTasks] = React.useState<TaskItem[]>([]);
  const [circleMembers, setCircleMembers] = React.useState<CircleMemberItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = React.useState<string | null>(null);
  const [viewMode, setViewMode] = React.useState<'kanban' | 'list'>('kanban');
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [open, setOpen] = React.useState(false);
  const [projectId, setProjectId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [priority, setPriority] = React.useState<TaskPriority>('medium');
  const [assigneeId, setAssigneeId] = React.useState('');
  const [startDate, setStartDate] = React.useState('');
  const [dueDate, setDueDate] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);

  const [openCommentsId, setOpenCommentsId] = React.useState<string | null>(null);
  const [comments, setComments] = React.useState<TaskCommentItem[]>([]);
  const [commentDraft, setCommentDraft] = React.useState('');

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [projRows, taskRows] = await Promise.all([
        listProjects(),
        listTasks(selectedProjectId),
      ]);
      setProjects(projRows);
      setTasks(taskRows);
      if (projRows[0] && !projectId) setProjectId(projRows[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tasks.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedProjectId, projectId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    const proj = projects.find((p) => p.id === projectId);
    if (!proj) return;
    void listCircleMembers(proj.circle_id).then(setCircleMembers).catch(() => setCircleMembers([]));
  }, [projectId, projects]);

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === projectId);
    if (!user || !proj || !title.trim()) return;
    setIsCreating(true);
    try {
      await createTask({
        projectId: proj.id,
        circleId: proj.circle_id,
        title,
        description,
        priority,
        assigneeId: assigneeId || null,
        startDate: startDate || undefined,
        dueDate: dueDate || undefined,
        createdBy: user.id,
      });
      setTitle('');
      setDescription('');
      setAssigneeId('');
      setStartDate('');
      setDueDate('');
      setOpen(false);
      toast({ title: 'Task added', variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not add task',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleStatusChange = async (taskId: string, status: TaskStatus) => {
    try {
      await updateTaskStatus(taskId, status);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
      toast({ title: `Moved to ${TASK_STATUS_LABELS[status]}`, variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not update status',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (taskId: string) => {
    try {
      await deleteTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      toast({ title: 'Task deleted', variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not delete task',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleToggleComments = async (taskId: string) => {
    if (openCommentsId === taskId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(taskId);
    const list = await listTaskComments(taskId).catch(() => []);
    setComments(list);
  };

  const handleAddComment = async (e: React.FormEvent<HTMLFormElement>, taskId: string) => {
    e.preventDefault();
    if (!user || !commentDraft.trim()) return;
    try {
      await addTaskComment({ taskId, authorId: user.id, body: commentDraft });
      setCommentDraft('');
      const list = await listTaskComments(taskId);
      setComments(list);
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, comment_count: t.comment_count + 1 } : t))
      );
    } catch (err) {
      toast({
        title: 'Could not post comment',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const renderTaskCard = (task: TaskItem) => (
    <Card key={task.id} className="border-border/80 bg-card/85">
      <CardContent className="space-y-2.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-1">
              <Badge
                variant={task.priority === 'urgent' || task.priority === 'high' ? 'destructive' : 'secondary'}
                className="text-[10px]"
              >
                {task.priority}
              </Badge>
              <span className="truncate text-[10px] text-lavender">{task.project_name}</span>
            </div>
            <p className="text-sm font-medium text-foreground">{task.title}</p>
            {task.description && (
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{task.description}</p>
            )}
          </div>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 shrink-0"
            aria-label="Delete task"
            onClick={() => void handleDelete(task.id)}
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>{task.assignee_display_name || 'Unassigned'}</span>
          {task.due_date && <span>Due {task.due_date}</span>}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <select
            aria-label="Task status"
            value={task.status}
            onChange={(e) => void handleStatusChange(task.id, e.target.value as TaskStatus)}
            className="h-7 rounded-lg border border-border bg-secondary/60 px-2 text-[11px] text-foreground"
          >
            {TASK_STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => void handleToggleComments(task.id)}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            {task.comment_count}
          </Button>
        </div>

        {openCommentsId === task.id && (
          <div className="space-y-2 border-t border-border/70 pt-2">
            {comments.map((c) => (
              <div key={c.id} className="rounded-lg bg-secondary/50 px-2.5 py-1.5 text-xs">
                <span className="font-semibold text-foreground">{c.author_display_name}</span>{' '}
                <span className="text-muted-foreground">{c.body}</span>
              </div>
            ))}
            <form
              onSubmit={(e) => void handleAddComment(e, task.id)}
              className="flex items-center gap-2"
            >
              <Input
                placeholder="Comment..."
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                className="h-8 text-xs"
              />
              <Button type="submit" size="icon" className="h-8 w-8" aria-label="Send comment">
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
        title="Tasks"
        description="Assign, prioritize, and track shared circle tasks in Kanban or list view."
        actions={
          <Button
            onClick={() => setOpen(true)}
            disabled={projects.length === 0}
            className="bg-gradient-brand text-white shadow-glow-sm"
          >
            <Plus className="h-4 w-4" />
            Add task
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label="Filter by project"
          value={selectedProjectId ?? ''}
          onChange={(e) => setSelectedProjectId(e.target.value || null)}
          className="h-8 rounded-lg border border-border bg-secondary/50 px-2.5 text-xs text-foreground"
        >
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <div className="inline-flex rounded-xl border border-border bg-secondary/45 p-1">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            aria-label="Kanban view"
            className={cn(
              'rounded-lg p-1.5',
              viewMode === 'kanban' ? 'bg-primary text-white' : 'text-muted-foreground'
            )}
          >
            <Columns className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-label="List view"
            className={cn(
              'rounded-lg p-1.5',
              viewMode === 'list' ? 'bg-primary text-white' : 'text-muted-foreground'
            )}
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks yet"
          description={
            projects.length === 0
              ? 'Create a project inside one of your circles first to start adding tasks.'
              : 'Add a task to coordinate responsibilities, dates, and deliverables.'
          }
          action={
            projects.length > 0 ? (
              <Button onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" />
                Add first task
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'kanban' ? (
        <div className="grid gap-4 overflow-x-auto pb-2 lg:grid-cols-4">
          {TASK_STATUS_ORDER.map((status) => {
            const col = tasks.filter((t) => t.status === status);
            return (
              <div key={status} className="min-w-[240px] space-y-2.5">
                <div className="flex items-center justify-between rounded-lg border border-border/70 bg-secondary/50 px-3 py-2">
                  <span className="text-xs font-semibold text-foreground">
                    {TASK_STATUS_LABELS[status]}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{col.length}</span>
                </div>
                <div className="space-y-2.5">{col.map(renderTaskCard)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">{tasks.map(renderTaskCard)}</div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New task</DialogTitle>
            <DialogDescription>Assigning a member sends them an in-app notification.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="task-proj">Project</Label>
              <select
                id="task-proj"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
                required
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-title">Title</Label>
              <Input
                id="task-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-desc">Description</Label>
              <Textarea
                id="task-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="task-priority">Priority</Label>
                <select
                  id="task-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-assignee">Assignee</Label>
                <select
                  id="task-assignee"
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
                >
                  <option value="">Unassigned</option>
                  {circleMembers.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.display_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="task-start">Start date</Label>
                <Input
                  id="task-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-due">Due date</Label>
                <Input
                  id="task-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                Add task
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
