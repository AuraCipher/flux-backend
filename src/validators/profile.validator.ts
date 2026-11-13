import { z } from 'zod';

import { newPasswordSchema } from './password.validator.js';
import {
  usernameField,
  displayNameField,
  bioField,
  avatarUrlField,
} from './profile-fields.js';

// Profile update shares the exact field rules with signup — both build on
// the schemas in profile-fields.ts (mirrored by mobile
// lib/shared/profile_validation.dart). Do not inline field limits here;
// edit profile-fields.ts so signup and profile stay aligned.
export const updateProfileSchema = z.object({
  displayName: displayNameField.optional(),
  username: usernameField.optional(),
  bio: bioField.optional(),
  avatarUrl: avatarUrlField.optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, 'Current password is required'),
  newPassword: newPasswordSchema('New password'),
});

export const deleteAccountSchema = z.object({
  password: z
    .string()
    .min(1, 'Password is required to delete account'),
});

export const recoverAccountSchema = z.object({
  email: z
    .string()
    .email('Invalid email format'),
  password: z
    .string()
    .min(1, 'Password is required to recover account'),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
export type RecoverAccountInput = z.infer<typeof recoverAccountSchema>;
