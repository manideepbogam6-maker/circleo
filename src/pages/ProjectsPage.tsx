import * as React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  FileText,
  FolderKanban,
  Loader2,
  Paperclip,
  Plus,
  Trash2,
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
import { listMyCircles, type CircleRow } from '@/services/circles';
import {
  createProject,
  deleteProject,
  listProjectActivity,
  listProjectFiles,
  listProjects,
  uploadProjectFile,
  type HydratedProjectFile,
  type ProjectActivityRow,
  type ProjectSummary,
} from '@/services/projects';

export function ProjectsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [circles, setCircles] = React.useState<CircleRow[]>([]);
  const [projects, setProjects] = React.useState<ProjectSummary[]>([]);
  const [selected, setSelected] = React.useState<ProjectSummary | null>(null);
  const [files, setFiles] = React.useState<HydratedProjectFile[]>([]);
  const [activity, setActivity] = React.useState<ProjectActivityRow[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [open, setOpen] = React.useState(false);
  const [circleId, setCircleId] = React.useState('');
  const [name, setName] = React.useState('');
  const [summary, setSummary] = React.useState('');
  const [dueDate, setDueDate] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [circleRows, projectRows] = await Promise.all([listMyCircles(), listProjects()]);
      setCircles(circleRows);
      setProjects(projectRows);
      if (circleRows[0] && !circleId) setCircleId(circleRows[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load projects.');
    } finally {
      setIsLoading(false);
    }
  }, [circleId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const loadDetails = async (proj: ProjectSummary) => {
    setSelected(proj);
    const [fRows, aRows] = await Promise.all([
      listProjectFiles(proj.id).catch(() => []),
      listProjectActivity(proj.id).catch(() => []),
    ]);
    setFiles(fRows);
    setActivity(aRows);
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !circleId || !name.trim()) return;
    setIsCreating(true);
    try {
      await createProject({
        circleId,
        name,
        summary,
        dueDate: dueDate || undefined,
        createdBy: user.id,
      });
      setName('');
      setSummary('');
      setDueDate('');
      setOpen(false);
      toast({ title: 'Project created', variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not create project',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (projectId: string) => {
    try {
      await deleteProject(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (selected?.id === projectId) setSelected(null);
      toast({ title: 'Project deleted', variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not delete project',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user || !selected) return;
    try {
      await uploadProjectFile({
        projectId: selected.id,
        circleId: selected.circle_id,
        userId: user.id,
        file,
      });
      toast({ title: 'File attached', variant: 'success' });
      await loadDetails(selected);
    } catch (err) {
      toast({
        title: 'Upload failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Coordinate private circle projects with progress tracking, files, and timelines."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <Link to="/tasks">View Tasks</Link>
            </Button>
            <Button
              onClick={() => setOpen(true)}
              disabled={circles.length === 0}
              className="bg-gradient-brand text-white shadow-glow-sm"
            >
              <Plus className="h-4 w-4" />
              New project
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects started"
          description={
            circles.length === 0
              ? 'Create or join a private circle first to start collaborating on projects.'
              : 'Create a project inside one of your circles to track tasks, files, and progress.'
          }
          action={
            circles.length > 0 ? (
              <Button onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" />
                Create first project
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {projects.map((proj) => (
              <Card
                key={proj.id}
                className="cursor-pointer border-border/80 bg-card/85 transition-colors hover:border-primary/45"
                onClick={() => void loadDetails(proj)}
              >
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="mb-1 flex items-center gap-2">
                        <Badge variant="default" className="text-[10px]">
                          {proj.circle_name}
                        </Badge>
                        {proj.due_date && (
                          <span className="text-[11px] text-muted-foreground">
                            Due {proj.due_date}
                          </span>
                        )}
                      </div>
                      <h2 className="font-display text-base font-semibold text-foreground">
                        {proj.name}
                      </h2>
                      {proj.summary && (
                        <p className="mt-1 text-xs text-muted-foreground">{proj.summary}</p>
                      )}
                    </div>
                    {proj.created_by === user?.id && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Delete project"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(proj.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {proj.completed_tasks} / {proj.total_tasks} tasks completed
                      </span>
                      <span className="font-semibold text-lavender">{proj.progress_pct}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-gradient-brand transition-all"
                        style={{ width: `${proj.progress_pct}%` }}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="space-y-4">
            {!selected ? (
              <Card>
                <CardContent className="p-6 text-center text-xs text-muted-foreground">
                  Select a project to view attachments and activity timeline.
                </CardContent>
              </Card>
            ) : (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between text-sm">
                      Attachments
                      <label
                        htmlFor="proj-file-input"
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-lavender hover:underline"
                      >
                        <Paperclip className="h-3.5 w-3.5" />
                        Upload
                        <input
                          id="proj-file-input"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,application/zip"
                          className="sr-only"
                          onChange={(e) => void handleUploadFile(e)}
                        />
                      </label>
                    </CardTitle>
                    <CardDescription>{selected.name}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {files.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No files attached yet.</p>
                    ) : (
                      files.map((f) => (
                        <a
                          key={f.id}
                          href={f.signedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 rounded-lg border border-border/70 bg-secondary/40 px-3 py-2 text-xs text-lavender hover:underline"
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{f.file_name}</span>
                        </a>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Activity className="h-4 w-4 text-lavender" />
                      Activity Timeline
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {activity.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No activity recorded yet.</p>
                    ) : (
                      activity.map((a) => (
                        <div key={a.id} className="border-l-2 border-primary/40 pl-3 text-xs">
                          <p className="text-foreground">{a.summary}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {new Date(a.created_at).toLocaleString()}
                          </p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create project</DialogTitle>
            <DialogDescription>Private to members of the selected circle.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="proj-circle">Circle</Label>
              <select
                id="proj-circle"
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
              <Label htmlFor="proj-name">Project name</Label>
              <Input
                id="proj-name"
                placeholder="e.g. Kyoto Trip Plan"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="proj-summary">Description</Label>
              <Textarea
                id="proj-summary"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="proj-due">Target due date (optional)</Label>
              <Input
                id="proj-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                Create project
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
