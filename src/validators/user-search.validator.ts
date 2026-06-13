import { z } from 'zod';

export const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Search query is required')
    .max(50, 'Query too long'),
});

export type SearchQueryInput = z.infer<typeof searchQuerySchema>;
