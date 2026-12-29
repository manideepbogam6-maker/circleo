import { requireSupabase } from '@/lib/supabase';

export interface FriendItem {
  friendship_id: string;
  friend_id: string;
  display_name: string;
  username: string | null;
  avatar_path: string | null;
  since: string;
}

export interface FriendRequestItem {
  id: string;
  direction: string;
  other_user_id: string;
  display_name: string;
  username: string | null;
  message: string | null;
  created_at: string;
}

export async function listMyFriends(): Promise<FriendItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_my_friends');
  if (error) throw error;
  return data ?? [];
}

export async function listMyFriendRequests(): Promise<FriendRequestItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_my_friend_requests');
  if (error) throw error;
  return data ?? [];
}

export async function sendFriendRequestByUsername(username: string, message?: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('send_friend_request_by_username', {
    p_username: username,
    p_message: message ?? undefined,
  });
  if (error) throw error;
  return data;
}

export async function respondToFriendRequest(requestId: string, accept: boolean) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('respond_to_friend_request', {
    p_request_id: requestId,
    p_accept: accept,
  });
  if (error) throw error;
  return data;
}

export async function cancelFriendRequest(requestId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('friend_requests').delete().eq('id', requestId);
  if (error) throw error;
}

export async function removeFriend(friendUserId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('remove_friend', {
    p_friend_user_id: friendUserId,
  });
  if (error) throw error;
}
