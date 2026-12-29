import { requireSupabase } from '@/lib/supabase';
import { getSignedMediaUrl, uploadPrivateFile } from '@/services/storage';
import type { Database } from '@/types/database';

export type CapsuleMediaRow = Database['public']['Tables']['capsule_media']['Row'];

export interface TimeCapsuleSummary {
  id: string;
  circle_id: string;
  circle_name: string;
  created_by: string;
  creator_display_name: string;
  title: string;
  message: string | null;
  unlock_at: string;
  server_now: string;
  is_unlocked: boolean;
  recipient_count: number;
  media_count: number;
  my_opened_at: string | null;
  created_at: string;
}

export interface HydratedCapsuleMedia extends CapsuleMediaRow {
  signedUrl?: string;
}

export async function listTimeCapsules(): Promise<TimeCapsuleSummary[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_time_capsules_summary');
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...r,
    recipient_count: Number(r.recipient_count ?? 0),
    media_count: Number(r.media_count ?? 0),
  }));
}

export async function createTimeCapsule(params: {
  circleId: string;
  createdBy: string;
  title: string;
  message: string;
  unlockAtIso: string;
  recipientIds: string[];
  files?: File[];
}): Promise<string> {
  const client = requireSupabase();
  const { data: capsule, error } = await client
    .from('time_capsules')
    .insert({
      circle_id: params.circleId,
      created_by: params.createdBy,
      title: params.title.trim(),
      message: params.message.trim(),
      unlock_at: params.unlockAtIso,
    })
    .select('id')
    .single();
  if (error) throw error;

  if (params.recipientIds.length > 0) {
    const rows = params.recipientIds.map((uid) => ({ capsule_id: capsule.id, user_id: uid }));
    await client.from('capsule_recipients').insert(rows);
  }

  if (params.files && params.files.length > 0) {
    for (const file of params.files) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${params.circleId}/${capsule.id}/${params.createdBy}/${Date.now()}-${safeName}`;
      await uploadPrivateFile('capsule-media', storagePath, file);
      await client.from('capsule_media').insert({
        capsule_id: capsule.id,
        circle_id: params.circleId,
        uploaded_by: params.createdBy,
        storage_path: storagePath,
        file_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
      });
    }
  }

  return capsule.id;
}

export async function listCapsuleMedia(capsuleId: string): Promise<HydratedCapsuleMedia[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('capsule_media')
    .select('*')
    .eq('capsule_id', capsuleId)
    .order('created_at', { ascending: true });
  if (error) throw error;

  return Promise.all(
    (data ?? []).map(async (m) => {
      try {
        const signedUrl = await getSignedMediaUrl('capsule-media', m.storage_path, 3600);
        return { ...m, signedUrl };
      } catch {
        return m;
      }
    })
  );
}

export async function markCapsuleOpened(capsuleId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('mark_capsule_opened', {
    p_capsule_id: capsuleId,
  });
  if (error) throw error;
}
