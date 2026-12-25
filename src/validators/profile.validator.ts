import { z } from 'zod';

import { newPasswordSchema } from './password.validator.js';
import {
  usernameField,
  displayNameField,
  bioField,
  avatarUrlField,
  linkTitleField,
  bannerKindField,
  genderField,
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
  // Task 05 — gender selection (never forced: omit = unchanged; the UI
  // offers 'prefer_not_to_say' explicitly) and the AI-generated-profile
  // label toggle.
  gender: genderField.optional(),
  aiGeneratedProfile: z.boolean().optional(),
});

// ─── Profile links (Task 05) ────────────────────────────────────────────────
export const createLinkSchema = z.object({
  title: linkTitleField,
  url: avatarUrlField,
});

export const updateLinkSchema = z
  .object({
    title: linkTitleField.optional(),
    url: avatarUrlField.optional(),
  })
  .refine(
    (data) => data.title !== undefined || data.url !== undefined,
    'Provide a title or URL to update',
  );

export const linkIdParamSchema = z.object({
  id: z.string().uuid('Invalid link id'),
});

// ─── Profile banners (Task 05) ──────────────────────────────────────────────
export const createBannerSchema = z.object({
  kind: bannerKindField,
  title: linkTitleField,
  url: avatarUrlField,
});

export const updateBannerSchema = z
  .object({
    kind: bannerKindField.optional(),
    title: linkTitleField.optional(),
    url: avatarUrlField.optional(),
  })
  .refine(
    (data) =>
      data.kind !== undefined ||
      data.title !== undefined ||
      data.url !== undefined,
    'Provide a kind, title or URL to update',
  );

export const bannerIdParamSchema = z.object({
  id: z.string().uuid('Invalid banner id'),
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
export type CreateLinkInput = z.infer<typeof createLinkSchema>;
export type UpdateLinkInput = z.infer<typeof updateLinkSchema>;
export type CreateBannerInput = z.infer<typeof createBannerSchema>;
export type UpdateBannerInput = z.infer<typeof updateBannerSchema>;
