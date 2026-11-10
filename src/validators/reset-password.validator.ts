import { z } from 'zod';

import { newPasswordSchema } from './password.validator.js';

const hex64Regex = /^[0-9a-f]{64}$/;

export const resetPasswordSchema = z.object({
  token: z
    .string()
    .length(64, 'Invalid reset token')
    .regex(hex64Regex, 'Reset token must be a 64-character hex string'),
  password: newPasswordSchema(),
});

export const validateTokenQuerySchema = z.object({
  token: z
    .string()
    .length(64, 'Invalid reset token')
    .regex(hex64Regex, 'Reset token must be a 64-character hex string'),
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
