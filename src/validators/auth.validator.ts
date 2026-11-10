import { z } from 'zod';

import { newPasswordSchema } from './password.validator.js';

export const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .max(255, 'Email must be under 255 characters')
    .transform((e) => e.toLowerCase()),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be under 30 characters')
    .regex(
      /^[a-zA-Z0-9_]+$/,
      'Username can only contain letters, numbers, and underscores',
    ),
  password: newPasswordSchema(),
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(50, 'Display name must be under 50 characters')
    .optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
