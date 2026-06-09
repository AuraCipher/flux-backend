import { z } from 'zod';

export const loginSchema = z.object({
  login: z.string().min(1, 'Email or username is required').max(255),
  password: z.string().min(1, 'Password is required').max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;
