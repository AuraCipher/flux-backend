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
    .max(128, 'Password must be under 128 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one digit')
    .regex(
      /[^A-Za-z0-9]/,
      'Password must contain at least one special character',
    ),
});

export const validateTokenQuerySchema = z.object({
  token: z
    .string()
    .length(64, 'Invalid reset token')
    .regex(hex64Regex, 'Reset token must be a 64-character hex string'),
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
