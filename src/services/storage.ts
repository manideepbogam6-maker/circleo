import { requireSupabase } from '@/lib/supabase';

export type PrivateBucket =
  | 'avatars'
  | 'post-media'
  | 'message-attachments'
  | 'project-files'
  | 'capsule-media'
  | 'idea-attachments';

export const BUCKET_LIMITS: Record<
  PrivateBucket,
  { maxBytes: number; allowedMimeTypes: readonly string[] }
> = {
  avatars: {
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  'post-media': {
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'video/mp4',
      'video/webm',
    ],
  },
  'message-attachments': {
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/pdf',
      'video/mp4',
    ],
  },
  'project-files': {
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
      'text/plain',
      'application/zip',
    ],
  },
  'capsule-media': {
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'],
  },
  'idea-attachments': {
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/pdf',
      'text/plain',
      'application/zip',
    ],
  },
};

export function validateUploadFile(bucket: PrivateBucket, file: File): void {
  const limits = BUCKET_LIMITS[bucket];
  if (file.size <= 0) {
    throw new Error('Selected file is empty.');
  }
  if (file.size > limits.maxBytes) {
    const maxMb = Math.round(limits.maxBytes / (1024 * 1024));
    throw new Error(`File exceeds the ${maxMb} MB limit for ${bucket}.`);
  }
  if (!limits.allowedMimeTypes.includes(file.type)) {
    throw new Error(
      `Unsupported file type "${file.type || 'unknown'}". Allowed: ${limits.allowedMimeTypes.join(', ')}.`
    );
  }
}

export async function uploadPrivateFile(
  bucket: PrivateBucket,
  path: string,
  file: File
): Promise<string> {
  validateUploadFile(bucket, file);
  const client = requireSupabase();
  const { error } = await client.storage.from(bucket).upload(path, file, {
    upsert: false,
    contentType: file.type,
  });
  if (error) throw error;
  return path;
}

export async function getSignedMediaUrl(
  bucket: PrivateBucket,
  path: string,
  expiresInSeconds = 3600
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.storage.from(bucket).createSignedUrl(path, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}
