import { requireSupabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

export type CircleRow = Database['public']['Tables']['circles']['Row'];
export type CircleRole = Database['public']['Enums']['circle_role'];
export type CircleInviteSummary = Omit<
  Database['public']['Tables']['circle_invites']['Row'],
  'token_hash'
>;

export interface CreatedCircleInvite {
  id: string;
  circle_id: string;
  raw_token: string;
  max_uses: number;
  expires_at: string;
  label: string | null;
}

export interface CircleMemberItem {
  user_id: string;
  role: CircleRole;
  joined_at: string;
  display_name: string;
  username: string | null;
  avatar_path: string | null;
}

export interface InviteValidationResult {
  valid: boolean;
  reason: string | null;
}

export async function listMyCircles(): Promise<CircleRow[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('circles')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function getCircleById(circleId: string): Promise<CircleRow | null> {
  const client = requireSupabase();
  const { data, error } = await client.from('circles').select('*').eq('id', circleId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function createCircle(name: string, description?: string): Promise<CircleRow> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_circle_with_owner', {
    p_name: name,
    p_description: description ?? undefined,
  });
  if (error) throw error;
  return data;
}

export async function deleteCircle(circleId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('circles').delete().eq('id', circleId);
  if (error) throw error;
}

export async function validateCircleInvite(token: string): Promise<InviteValidationResult> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('validate_circle_invite', {
    p_token: token,
  });
  if (error) throw error;
  const parsed = data as unknown as InviteValidationResult | null;
  return {
    valid: Boolean(parsed?.valid),
    reason: parsed?.reason ?? null,
  };
}

export async function createCircleInvite(
  circleId: string,
  expiresInHours = 72,
  maxUses = 1,
  label?: string
): Promise<CreatedCircleInvite> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_circle_invite', {
    p_circle_id: circleId,
    p_expires_in_hours: expiresInHours,
    p_max_uses: maxUses,
    p_label: label ?? undefined,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Invite creation returned no data.');
  return row;
}

export async function listCircleInvites(circleId: string): Promise<CircleInviteSummary[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('circle_invites')
    .select('id, circle_id, created_by, max_uses, uses_count, expires_at, revoked_at, created_at, label')
    .eq('circle_id', circleId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function revokeCircleInvite(inviteId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('revoke_circle_invite', {
    p_invite_id: inviteId,
  });
  if (error) throw error;
}

export async function redeemCircleInvite(token: string): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('redeem_circle_invite', {
    p_token: token,
  });
  if (error) throw error;
  return data;
}

export async function listCircleMembers(circleId: string): Promise<CircleMemberItem[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_circle_members_with_profiles', {
    p_circle_id: circleId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function updateCircleMemberRole(
  circleId: string,
  targetUserId: string,
  role: CircleRole
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('update_circle_member_role', {
    p_circle_id: circleId,
    p_target_user_id: targetUserId,
    p_new_role: role,
  });
  if (error) throw error;
}

export async function removeOrLeaveCircle(circleId: string, targetUserId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('remove_or_leave_circle', {
    p_circle_id: circleId,
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
}
