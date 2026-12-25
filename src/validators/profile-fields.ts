import { z } from 'zod';

/**
 * Shared profile-field rules — the single source for the values both
 * signup (auth.validator.ts) and profile update (profile.validator.ts)
 * enforce.
 *
 * Mirrors (keep in sync when changing a rule here):
 *   - mobile: lib/shared/profile_validation.dart (Task 02)
 *   - web: signup form — same limits as signupSchema below
 *
 * Approved rules (Task 02):
 *   username     3–30 chars, letters (a-z, A-Z), digits, underscores
 *   displayName  1–50 chars
 *   bio          ≤ 500 chars
 *   avatarUrl    ≤ 500 chars, valid HTTP or HTTPS URL
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;
export const DISPLAY_NAME_MIN = 1;
export const DISPLAY_NAME_MAX = 50;
export const BIO_MAX = 500;
export const AVATAR_URL_MAX = 500;

export const usernameField = z
  .string()
  .trim()
  .min(USERNAME_MIN, `Username must be at least ${USERNAME_MIN} characters`)
  .max(USERNAME_MAX, `Username must be under ${USERNAME_MAX} characters`)
  .regex(
    USERNAME_PATTERN,
    'Username can only contain letters, numbers, and underscores',
  );

export const displayNameField = z
  .string()
  .trim()
  .min(DISPLAY_NAME_MIN, 'Display name cannot be empty')
  .max(DISPLAY_NAME_MAX, `Display name must be under ${DISPLAY_NAME_MAX} characters`);

export const bioField = z
  .string()
  .trim()
  .max(BIO_MAX, `Bio must be under ${BIO_MAX} characters`);

/**
 * HTTP(S) URL rule shared by every URL-ish profile field. The URL
 * constructor is the authority: `javascript:…` and `data:…` parse as URLs
 * with those schemes (rejected below), relative paths and malformed input
 * throw (rejected), and any other scheme is rejected.
 */
export function httpUrlField(label: string) {
  return z
    .string()
    .trim()
    .max(AVATAR_URL_MAX, `${label} must be under ${AVATAR_URL_MAX} characters`)
    .refine(
      (value) => {
        let url: URL;
        try {
          url = new URL(value);
        } catch {
          return false;
        }
        return url.protocol === 'http:' || url.protocol === 'https:';
      },
      `${label} must be a valid HTTP or HTTPS URL`,
    );
}

/**
 * Avatar URLs must be well-formed absolute HTTP or HTTPS URLs.
 */
export const avatarUrlField = httpUrlField('Avatar URL');

// ─── Profile links (Task 05) ────────────────────────────────────────────────
export const LINK_TITLE_MAX = 64;

export const linkTitleField = z
  .string()
  .trim()
  .min(1, 'Title is required')
  .max(LINK_TITLE_MAX, `Title must be under ${LINK_TITLE_MAX} characters`);

// ─── Profile banners (Task 05) ──────────────────────────────────────────────
/** Approved banner types — "Add music, profiles and more." */
export const BANNER_KINDS = ['music', 'profile', 'other'] as const;

export const bannerKindField = z.enum(BANNER_KINDS);

// ─── Gender (Task 05) ───────────────────────────────────────────────────────
/** Approved gender options. NULL on the account means "never chose". */
export const GENDER_OPTIONS = [
  'female',
  'male',
  'non_binary',
  'prefer_not_to_say',
] as const;

export const genderField = z.enum(GENDER_OPTIONS);
