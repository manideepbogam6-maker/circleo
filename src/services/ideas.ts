import { requireSupabase } from '@/lib/supabase';
import { getSignedMediaUrl, uploadPrivateFile } from '@/services/storage';
import type { Database } from '@/types/database';

export type IdeaBoardRow = Database['public']['Tables']['idea_boards']['Row'];
export type IdeaStatus = Database['public']['Enums']['idea_status'];
export type IdeaAttachmentRow = Database['public']['Tables']['idea_attachments']['Row'];

export interface HydratedIdeaAttachment extends IdeaAttachmentRow {
  signedUrl?: string;
}

export interface IdeaItem {
  id: string;
  board_id: string;
  board_title: string;
  circle_id: string;
  circle_name: string;
  author_id: string;
  author_display_name: string;
  title: string;
  body: string | null;
  category: string | null;
  status: IdeaStatus;
  vote_score: number;
  my_vote: number | null;
  comment_count: number;
  created_at: string;
  updated_at: string;
  attachments: HydratedIdeaAttachment[];
}

export interface IdeaCommentItem {
  id: string;
  idea_id: string;
  author_id: string;
  author_display_name: string;
  body: string;
  created_at: string;
}

export const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  new: 'New',
  discussing: 'Discussing',
  approved: 'Approved',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export async function listIdeaBoards(): Promise<IdeaBoardRow[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('idea_boards')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createIdeaBoard(params: {
  circleId: string;
  title: string;
  description?: string;
  userId: string;
}): Promise<IdeaBoardRow> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('idea_boards')
    .insert({
      circle_id: params.circleId,
      title: params.title.trim(),
      description: params.description?.trim() || null,
      created_by: params.userId,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function listIdeas(options?: {
  circleId?: string | null;
  boardId?: string | null;
  status?: IdeaStatus | null;
}): Promise<IdeaItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_ideas_with_meta', {
    p_circle_id: options?.circleId ?? undefined,
    p_board_id: options?.boardId ?? undefined,
    p_status: options?.status ?? undefined,
  });
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return [];

  const { data: attRows } = await client
    .from('idea_attachments')
    .select('*')
    .in('idea_id', rows.map((r) => r.id));

  const hydrated: HydratedIdeaAttachment[] = await Promise.all(
    (attRows ?? []).map(async (att) => {
      try {
        const signedUrl = await getSignedMediaUrl('idea-attachments', att.storage_path, 3600);
        return { ...att, signedUrl };
      } catch {
        return att;
      }
    })
  );

  return rows.map((r) => ({
    ...r,
    vote_score: Number(r.vote_score ?? 0),
    comment_count: Number(r.comment_count ?? 0),
    attachments: hydrated.filter((a) => a.idea_id === r.id),
  }));
}

export async function createIdea(params: {
  boardId: string;
  circleId: string;
  authorId: string;
  title: string;
  body?: string;
  category?: string;
  files?: File[];
}): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('ideas')
    .insert({
      board_id: params.boardId,
      circle_id: params.circleId,
      author_id: params.authorId,
      title: params.title.trim(),
      body: params.body?.trim() || null,
      category: params.category?.trim() || null,
      status: 'new',
    })
    .select('id')
    .single();
  if (error) throw error;

  if (params.files && params.files.length > 0) {
    for (const file of params.files) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${params.circleId}/${data.id}/${params.authorId}/${Date.now()}-${safeName}`;
      await uploadPrivateFile('idea-attachments', storagePath, file);
      await client.from('idea_attachments').insert({
        idea_id: data.id,
        circle_id: params.circleId,
        uploaded_by: params.authorId,
        storage_path: storagePath,
        file_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
      });
    }
  }

  return data.id;
}

export async function updateIdeaStatus(ideaId: string, status: IdeaStatus): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('ideas').update({ status }).eq('id', ideaId);
  if (error) throw error;
}

export async function deleteIdea(ideaId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('ideas').delete().eq('id', ideaId);
  if (error) throw error;
}

export async function voteIdea(params: {
  ideaId: string;
  userId: string;
  value: 1 | -1;
  currentVote: number | null;
}): Promise<void> {
  const client = requireSupabase();
  if (params.currentVote === params.value) {
    const { error } = await client
      .from('idea_votes')
      .delete()
      .eq('idea_id', params.ideaId)
      .eq('user_id', params.userId);
    if (error) throw error;
    return;
  }

  if (params.currentVote !== null) {
    const { error } = await client
      .from('idea_votes')
      .update({ value: params.value })
      .eq('idea_id', params.ideaId)
      .eq('user_id', params.userId);
    if (error) throw error;
    return;
  }

  const { error } = await client.from('idea_votes').insert({
    idea_id: params.ideaId,
    user_id: params.userId,
    value: params.value,
  });
  if (error) throw error;
}

export async function listIdeaComments(ideaId: string): Promise<IdeaCommentItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_idea_comments_with_authors', {
    p_idea_id: ideaId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function addIdeaComment(params: {
  ideaId: string;
  authorId: string;
  body: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('idea_comments').insert({
    idea_id: params.ideaId,
    author_id: params.authorId,
    body: params.body.trim(),
  });
  if (error) throw error;
}
