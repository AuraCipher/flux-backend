import { z } from 'zod';

export const verifyEmailSchema = z.object({
  token: z.string().min(1, 'Verification token is required'),
  // Required — verifying proves BOTH token possession AND account ownership
  // (the verifier must know the password). Presence only, no strength rules:
  // existing accounts may have passwords created under older policies.
  password: z
    .string()
    .min(1, 'Password is required to verify your email')
    .max(128),
});

export const resendVerificationSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Please provide a valid email address')
    .max(255)
    .transform((e) => e.toLowerCase()),
});

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
