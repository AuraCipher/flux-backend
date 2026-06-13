import { z } from 'zod';

export const sendRequestSchema = z.object({
  receiverId: z.string().uuid('Invalid user ID'),
});

export const requestIdParamSchema = z.object({
  id: z.string().uuid('Invalid request ID'),
});

export type SendRequestInput = z.infer<typeof sendRequestSchema>;
