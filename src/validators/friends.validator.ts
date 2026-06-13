import { z } from 'zod';

export const blockUserSchema = z.object({
  userId: z.string().uuid('Invalid user ID'),
});

export type BlockUserInput = z.infer<typeof blockUserSchema>;
