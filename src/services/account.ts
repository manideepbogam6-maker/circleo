import { requireSupabase } from '@/lib/supabase';
import { getSignedMediaUrl, uploadPrivateFile } from '@/services/storage';

export interface BlockedUserItem {
  id: string;
  blocked_id: string;
  display_name: string;
  username: string | null;
  created_at: string;
}

const AVATAR_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const ext = AVATAR_MIME_EXTENSIONS[file.type];
  if (!ext) {
    throw new Error('Avatar must be a JPEG, PNG, or WebP image.');
  }
  const path = `${userId}/avatar-${Date.now()}.${ext}`;
  await uploadPrivateFile('avatars', path, file);

  const client = requireSupabase();
  const { error } = await client.from('profiles').update({ avatar_path: path }).eq('id', userId);
  if (error) throw error;

  return getSignedMediaUrl('avatars', path, 3600);
}

export async function getAvatarUrl(avatarPath: string | null): Promise<string | null> {
  if (!avatarPath) return null;
  try {
    return await getSignedMediaUrl('avatars', avatarPath, 3600);
  } catch {
    return null;
  }
}

export async function listBlockedUsers(): Promise<BlockedUserItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_blocked_users');
  if (error) throw error;
  return data ?? [];
}

export async function blockUserByUsername(username: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('block_user_by_username', {
    p_username: username.trim(),
  });
  if (error) throw error;
}

export async function unblockUser(blockId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('blocked_users').delete().eq('id', blockId);
  if (error) throw error;
}

export async function reportUser(params: {
  reporterId: string;
  reportedUserId: string;
  reason: string;
  details?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('user_reports').insert({
    reporter_id: params.reporterId,
    reported_user_id: params.reportedUserId,
    reason: params.reason.trim(),
    details: params.details?.trim() || null,
  });
  if (error) throw error;
}

export async function exportMyData(): Promise<unknown> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('export_my_data');
  if (error) throw error;
  return data;
}

export async function signOutAllSessions(): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.auth.signOut({ scope: 'global' });
  if (error) throw error;
}

export async function deleteMyAccount(): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('delete_my_account');
  if (error) throw error;
  await client.auth.signOut();
}
