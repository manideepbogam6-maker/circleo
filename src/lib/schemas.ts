import { z } from 'zod';

export const inviteCodeSchema = z
  .string()
  .trim()
  .min(6, 'Invite code must be at least 6 characters')
  .max(64, 'Invite code is too long');

export const signInSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const signUpSchema = z.object({
  inviteCode: inviteCodeSchema,
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(40),
});

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;

export interface UserProfile {
  id: string;
  username: string | null;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: string;
}
