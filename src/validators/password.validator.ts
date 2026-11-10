import { z } from 'zod';

/**
 * Shared new-password policy — the single source of truth for every schema
 * that accepts a NEW password (signup, reset-password, change-password).
 *
 * Current rules: 8–128 characters, one uppercase, one lowercase, one digit,
 * one special character. Fields that confirm an EXISTING password (verify
 * email, login) deliberately don't use this — the policy only applies where
 * a password is created.
 *
 * Mirrors web/lib/password-policy.ts and mobile PasswordPolicy — keep all
 * three in sync when the policy changes.
 */
export function newPasswordSchema(lengthPrefix = 'Password') {
  return z
    .string()
    .min(8, `${lengthPrefix} must be at least 8 characters`)
    .max(128, `${lengthPrefix} must be under 128 characters`)
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one digit')
    .regex(
      /[^A-Za-z0-9]/,
      'Password must contain at least one special character',
    );
}
