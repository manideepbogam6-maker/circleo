import { requireSupabase } from '@/lib/supabase';
import { getSignedMediaUrl, uploadPrivateFile } from '@/services/storage';
import type { Database } from '@/types/database';

export type PostRow = Database['public']['Tables']['posts']['Row'];
export type PostMediaRow = Database['public']['Tables']['post_media']['Row'];
export type PostReactionRow = Database['public']['Tables']['post_reactions']['Row'];

export interface MemoryWallItem {
  id: string;
  circle_id: string;
  circle_name: string;
  author_id: string;
  author_display_name: string;
  author_username: string | null;
  body: string | null;
  is_memory_pinned: boolean;
  is_saved: boolean;
  created_at: string;
  updated_at: string;
  media: HydratedPostMedia[];
  reactions: PostReactionRow[];
}

export interface HydratedPostMedia extends PostMediaRow {
  signedUrl?: string;
}

export interface MemoryCommentItem {
  id: string;
  post_id: string;
  author_id: string;
  author_display_name: string;
  author_username: string | null;
  body: string;
  created_at: string;
}

export async function listMemoryWall(options?: {
  circleId?: string | null;
  savedOnly?: boolean;
}): Promise<MemoryWallItem[]> {
  const client = requireSupabase();
  const { data: rows, error } = await client.rpc('list_memory_wall', {
    p_circle_id: options?.circleId ?? undefined,
    p_saved_only: options?.savedOnly ?? false,
  });
  if (error) throw error;

  const list = rows ?? [];
  if (list.length === 0) return [];

  const postIds = list.map((p) => p.id);
  const [{ data: mediaRows }, { data: reactionRows }] = await Promise.all([
    client.from('post_media').select('*').in('post_id', postIds).order('sort_order', { ascending: true }),
    client.from('post_reactions').select('*').in('post_id', postIds),
  ]);

  const hydratedMedia: HydratedPostMedia[] = await Promise.all(
    (mediaRows ?? []).map(async (m) => {
      try {
        const signedUrl = await getSignedMediaUrl('post-media', m.storage_path, 3600);
        return { ...m, signedUrl };
      } catch {
        return m;
      }
    })
  );

  return list.map((item) => ({
    ...item,
    media: hydratedMedia.filter((m) => m.post_id === item.id),
    reactions: (reactionRows ?? []).filter((r) => r.post_id === item.id),
  }));
}

export async function createMemoryPost(params: {
  circleId: string;
  authorId: string;
  body: string;
  files?: File[];
  isMemoryPinned?: boolean;
}): Promise<PostRow> {
  const client = requireSupabase();
  const { data: post, error } = await client
    .from('posts')
    .insert({
      circle_id: params.circleId,
      // Trigger overrides author_id to auth.uid() server-side
      author_id: params.authorId,
      body: params.body.trim() || null,
      is_memory_pinned: params.isMemoryPinned ?? true,
    })
    .select()
    .single();
  if (error) throw error;

  if (params.files && params.files.length > 0) {
    for (let i = 0; i < params.files.length; i += 1) {
      const file = params.files[i];
      if (!file) continue;
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${params.circleId}/${params.authorId}/${post.id}-${i}-${safeName}`;
      await uploadPrivateFile('post-media', storagePath, file);
      const { error: mediaErr } = await client.from('post_media').insert({
        post_id: post.id,
        circle_id: params.circleId,
        uploaded_by: params.authorId,
        storage_path: storagePath,
        mime_type: file.type || 'application/octet-stream',
        sort_order: i,
        size_bytes: file.size,
      });
      if (mediaErr) throw mediaErr;
    }
  }

  return post;
}

export async function updateMemoryPost(postId: string, body: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('posts').update({ body: body.trim() || null }).eq('id', postId);
  if (error) throw error;
}

export async function deleteMemoryPost(postId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('posts').delete().eq('id', postId);
  if (error) throw error;
}

export async function listPostComments(postId: string): Promise<MemoryCommentItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_post_comments_with_authors', {
    p_post_id: postId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function addPostComment(params: {
  postId: string;
  authorId: string;
  body: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('comments').insert({
    post_id: params.postId,
    author_id: params.authorId,
    body: params.body.trim(),
  });
  if (error) throw error;
}

export async function togglePostReaction(params: {
  postId: string;
  userId: string;
  emoji: string;
  existingId?: string;
}): Promise<void> {
  const client = requireSupabase();
  if (params.existingId) {
    const { error } = await client.from('post_reactions').delete().eq('id', params.existingId);
    if (error) throw error;
    return;
  }
  const { error } = await client.from('post_reactions').insert({
    post_id: params.postId,
    user_id: params.userId,
    emoji: params.emoji,
  });
  if (error) throw error;
}

export async function toggleSaveMemory(params: {
  postId: string;
  userId: string;
  currentlySaved: boolean;
}): Promise<void> {
  const client = requireSupabase();
  if (params.currentlySaved) {
    const { error } = await client
      .from('saved_memories')
      .delete()
      .eq('post_id', params.postId)
      .eq('user_id', params.userId);
    if (error) throw error;
    return;
  }
  const { error } = await client.from('saved_memories').insert({
    post_id: params.postId,
    user_id: params.userId,
  });
  if (error) throw error;
}

export async function reportMemoryPost(params: {
  postId: string;
  circleId: string;
  reporterId: string;
  reason: string;
  details?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('content_reports').insert({
    post_id: params.postId,
    circle_id: params.circleId,
    reporter_id: params.reporterId,
    reason: params.reason.trim(),
    details: params.details?.trim() || null,
  });
  if (error) throw error;
}
