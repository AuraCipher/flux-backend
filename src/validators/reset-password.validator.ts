import { z } from 'zod';

const hex64Regex = /^[0-9a-f]{64}$/;

export const resetPasswordSchema = z.object({
  token: z
    .string()
    .length(64, 'Invalid reset token')
    .regex(hex64Regex, 'Reset token must be a 64-character hex string'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be under 128 characters'),
});

export const validateTokenQuerySchema = z.object({
  token: z
    .string()
    .length(64, 'Invalid reset token')
    .regex(hex64Regex, 'Reset token must be a 64-character hex string'),
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
