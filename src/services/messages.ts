import { requireSupabase } from '@/lib/supabase';
import { getSignedMediaUrl, uploadPrivateFile } from '@/services/storage';
import type { Database } from '@/types/database';

export type MessageRow = Database['public']['Tables']['messages']['Row'];
export type MessageAttachmentRow = Database['public']['Tables']['message_attachments']['Row'];
export type MessageReactionRow = Database['public']['Tables']['message_reactions']['Row'];
export type ConversationMemberRow = Database['public']['Tables']['conversation_members']['Row'];

export interface ConversationSummary {
  id: string;
  type: Database['public']['Enums']['conversation_type'];
  circle_id: string | null;
  title: string | null;
  last_message_at: string | null;
  unread_count: number;
  last_message_body: string | null;
  last_message_sender_id: string | null;
  other_user_id: string | null;
  other_display_name: string | null;
  other_username: string | null;
  member_count: number;
}

export interface HydratedAttachment extends MessageAttachmentRow {
  signedUrl?: string;
}

export interface SearchMessageResult {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_ATTACHMENT_BYTES = 26214400; // 25 MB

export async function listConversationsSummary(): Promise<ConversationSummary[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_my_conversations_summary');
  if (error) throw error;
  return (data ?? []).map((row) => ({
    ...row,
    unread_count: Number(row.unread_count ?? 0),
    member_count: Number(row.member_count ?? 0),
  }));
}

export async function getOrCreateDirectConversation(otherUserId: string): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_direct_conversation', {
    p_other_user_id: otherUserId,
  });
  if (error) throw error;
  return data;
}

export async function createCircleConversation(circleId: string, title: string): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_circle_conversation', {
    p_circle_id: circleId,
    p_title: title,
  });
  if (error) throw error;
  return data;
}

export async function listMessages(conversationId: string): Promise<MessageRow[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export async function listConversationMembers(
  conversationId: string
): Promise<ConversationMemberRow[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('conversation_members')
    .select('*')
    .eq('conversation_id', conversationId);
  if (error) throw error;
  return data ?? [];
}

export async function listMessageAttachments(
  conversationId: string
): Promise<HydratedAttachment[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('message_attachments')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) throw error;

  const rows = data ?? [];
  return Promise.all(
    rows.map(async (row) => {
      try {
        const signedUrl = await getSignedMediaUrl('message-attachments', row.storage_path, 3600);
        return { ...row, signedUrl };
      } catch {
        return row;
      }
    })
  );
}

export async function listMessageReactions(messageIds: string[]): Promise<MessageReactionRow[]> {
  if (messageIds.length === 0) return [];
  const client = requireSupabase();
  const { data, error } = await client
    .from('message_reactions')
    .select('*')
    .in('message_id', messageIds);
  if (error) throw error;
  return data ?? [];
}

export async function sendMessage(params: {
  conversationId: string;
  senderId: string;
  body: string;
  replyToId?: string | null;
}): Promise<MessageRow> {
  const client = requireSupabase();
  const trimmed = params.body.trim();
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
  }
  const { data, error } = await client
    .from('messages')
    .insert({
      conversation_id: params.conversationId,
      // Trigger overrides sender_id to auth.uid() server-side
      sender_id: params.senderId,
      body: trimmed || null,
      reply_to_id: params.replyToId ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function uploadMessageAttachment(params: {
  conversationId: string;
  messageId: string;
  userId: string;
  file: File;
}): Promise<HydratedAttachment> {
  if (params.file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('Attachments must be 25 MB or smaller.');
  }
  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${params.conversationId}/${params.userId}/${Date.now()}-${safeName}`;
  await uploadPrivateFile('message-attachments', storagePath, params.file);

  const client = requireSupabase();
  const { data, error } = await client
    .from('message_attachments')
    .insert({
      conversation_id: params.conversationId,
      message_id: params.messageId,
      uploaded_by: params.userId,
      storage_path: storagePath,
      mime_type: params.file.type || 'application/octet-stream',
      file_name: params.file.name,
      size_bytes: params.file.size,
    })
    .select()
    .single();
  if (error) throw error;

  const signedUrl = await getSignedMediaUrl('message-attachments', storagePath, 3600);
  return { ...data, signedUrl };
}

export async function editMessage(messageId: string, body: string): Promise<MessageRow> {
  const client = requireSupabase();
  const trimmed = body.trim();
  if (!trimmed) throw new Error('Message cannot be empty.');
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
  }
  const { data, error } = await client
    .from('messages')
    .update({ body: trimmed, edited_at: new Date().toISOString() })
    .eq('id', messageId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteMessage(messageId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('messages')
    .update({ body: null, deleted_at: new Date().toISOString() })
    .eq('id', messageId);
  if (error) throw error;
}

export async function toggleMessageReaction(params: {
  messageId: string;
  userId: string;
  emoji: string;
  existingId?: string;
}): Promise<void> {
  const client = requireSupabase();
  if (params.existingId) {
    const { error } = await client.from('message_reactions').delete().eq('id', params.existingId);
    if (error) throw error;
    return;
  }
  const { error } = await client.from('message_reactions').insert({
    message_id: params.messageId,
    user_id: params.userId,
    emoji: params.emoji,
  });
  if (error) throw error;
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('mark_conversation_read', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export async function searchConversationMessages(
  conversationId: string,
  query: string
): Promise<SearchMessageResult[]> {
  if (!query.trim()) return [];
  const client = requireSupabase();
  const { data, error } = await client.rpc('search_messages', {
    p_conversation_id: conversationId,
    p_query: query.trim(),
  });
  if (error) throw error;
  return data ?? [];
}
