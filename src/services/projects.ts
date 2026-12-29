import { requireSupabase } from '@/lib/supabase';
import { getSignedMediaUrl, uploadPrivateFile } from '@/services/storage';
import type { Database } from '@/types/database';

export type ProjectStatus = Database['public']['Enums']['project_status'];
export type TaskStatus = Database['public']['Enums']['task_status'];
export type TaskPriority = Database['public']['Enums']['task_priority'];
export type ProjectFileRow = Database['public']['Tables']['project_files']['Row'];
export type ProjectActivityRow = Database['public']['Tables']['project_activity']['Row'];

export interface ProjectSummary {
  id: string;
  circle_id: string;
  circle_name: string;
  name: string;
  summary: string | null;
  status: ProjectStatus;
  created_by: string;
  due_date: string | null;
  total_tasks: number;
  completed_tasks: number;
  progress_pct: number;
  created_at: string;
  updated_at: string;
}

export interface TaskItem {
  id: string;
  project_id: string;
  project_name: string;
  circle_id: string;
  circle_name: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assignee_id: string | null;
  assignee_display_name: string | null;
  created_by: string;
  start_date: string | null;
  due_date: string | null;
  comment_count: number;
  created_at: string;
  updated_at: string;
}

export interface TaskCommentItem {
  id: string;
  task_id: string;
  author_id: string;
  author_display_name: string;
  body: string;
  created_at: string;
}

export interface HydratedProjectFile extends ProjectFileRow {
  signedUrl?: string;
}

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Completed',
};

export const TASK_STATUS_ORDER: TaskStatus[] = ['todo', 'in_progress', 'review', 'done'];

export async function listProjects(circleId?: string | null): Promise<ProjectSummary[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_projects_with_progress', {
    p_circle_id: circleId ?? undefined,
  });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...r,
    total_tasks: Number(r.total_tasks ?? 0),
    completed_tasks: Number(r.completed_tasks ?? 0),
    progress_pct: Number(r.progress_pct ?? 0),
  }));
}

export async function createProject(params: {
  circleId: string;
  name: string;
  summary?: string;
  dueDate?: string;
  createdBy: string;
}): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('projects')
    .insert({
      circle_id: params.circleId,
      name: params.name.trim(),
      summary: params.summary?.trim() || null,
      due_date: params.dueDate || null,
      created_by: params.createdBy,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function deleteProject(projectId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('projects').delete().eq('id', projectId);
  if (error) throw error;
}

export async function listProjectFiles(projectId: string): Promise<HydratedProjectFile[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('project_files')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return Promise.all(
    (data ?? []).map(async (f) => {
      try {
        const signedUrl = await getSignedMediaUrl('project-files', f.storage_path, 3600);
        return { ...f, signedUrl };
      } catch {
        return f;
      }
    })
  );
}

export async function uploadProjectFile(params: {
  projectId: string;
  circleId: string;
  userId: string;
  file: File;
}): Promise<void> {
  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${params.circleId}/${params.projectId}/${params.userId}/${Date.now()}-${safeName}`;
  await uploadPrivateFile('project-files', storagePath, params.file);

  const client = requireSupabase();
  const { error } = await client.from('project_files').insert({
    project_id: params.projectId,
    circle_id: params.circleId,
    uploaded_by: params.userId,
    storage_path: storagePath,
    file_name: params.file.name,
    mime_type: params.file.type || 'application/octet-stream',
    size_bytes: params.file.size,
  });
  if (error) throw error;
}

export async function listProjectActivity(projectId: string): Promise<ProjectActivityRow[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('project_activity')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data ?? [];
}

export async function listTasks(projectId?: string | null): Promise<TaskItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_tasks_with_meta', {
    p_project_id: projectId ?? undefined,
  });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...r, comment_count: Number(r.comment_count ?? 0) }));
}

export async function createTask(params: {
  projectId: string;
  circleId: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  assigneeId?: string | null;
  startDate?: string;
  dueDate?: string;
  createdBy: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('tasks').insert({
    project_id: params.projectId,
    circle_id: params.circleId,
    title: params.title.trim(),
    description: params.description?.trim() || null,
    priority: params.priority ?? 'medium',
    status: params.status ?? 'todo',
    assignee_id: params.assigneeId || null,
    start_date: params.startDate || null,
    due_date: params.dueDate || null,
    created_by: params.createdBy,
  });
  if (error) throw error;
}

export async function updateTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('tasks').update({ status }).eq('id', taskId);
  if (error) throw error;
}

export async function deleteTask(taskId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('tasks').delete().eq('id', taskId);
  if (error) throw error;
}

export async function listTaskComments(taskId: string): Promise<TaskCommentItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_task_comments_with_authors', {
    p_task_id: taskId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function addTaskComment(params: {
  taskId: string;
  authorId: string;
  body: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('task_comments').insert({
    task_id: params.taskId,
    author_id: params.authorId,
    body: params.body.trim(),
  });
  if (error) throw error;
}
