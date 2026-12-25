import { db } from '../db/index.js';
import {
  users,
  usernameChanges,
  sessions,
  profileLinks,
  profileBanners,
} from '../db/schema/index.js';
import { eq, and, desc, gt, asc } from 'drizzle-orm';
import { cryptoService } from './crypto.service.js';
import { config } from '../config/index.js';
import {
  AppError,
  UnauthorizedError,
  ForbiddenError,
} from '../types/errors.js';
import { logger } from '../lib/logger.js';
import type { UserWithoutPassword } from './login.service.js';
import type {
  CreateLinkInput,
  UpdateLinkInput,
  CreateBannerInput,
  UpdateBannerInput,
} from '../validators/profile.validator.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface UsernameChangeEntry {
  id: string;
  oldUsername: string;
  newUsername: string;
  changedAt: string;
}

export interface ProfileLink {
  id: string;
  title: string;
  url: string;
}

export interface ProfileBanner {
  id: string;
  kind: string;
  title: string;
  url: string;
}

/**
 * The authenticated profile response: the identity fields plus the Task 05
 * editing data (gender, AI label, links, banners) and the canonical public
 * share URL for the account (built from the configured frontend origin —
 * the single source of truth for the web domain).
 */
export interface UserProfileResponse extends UserWithoutPassword {
  gender: string | null;
  aiGeneratedProfile: boolean;
  links: ProfileLink[];
  banners: ProfileBanner[];
  profileUrl: string | null;
}

/**
 * The shareable public profile: only information intended for sharing.
 * Deliberately excludes email, ids, gender, the AI label and any
 * authentication data.
 */
export interface PublicProfileResponse {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  isVerified: boolean;
  links: ProfileLink[];
  banners: ProfileBanner[];
}

function sanitizeLink(row: typeof profileLinks.$inferSelect): ProfileLink {
  return { id: row.id, title: row.title, url: row.url };
}

function sanitizeBanner(
  row: typeof profileBanners.$inferSelect,
): ProfileBanner {
  return { id: row.id, kind: row.kind, title: row.title, url: row.url };
}

function buildProfileUrl(username: string): string | null {
  const origin = config.frontendUrl?.trim();
  if (!origin) return null;
  return `${origin.replace(/\/+$/, '')}/u/${username}`;
}

/** Loads the Task 05 profile extras for a user (parallel cheap queries). */
async function loadProfileExtras(
  userId: string,
): Promise<{ links: ProfileLink[]; banners: ProfileBanner[] }> {
  const [links, banners] = await Promise.all([
    db
      .select()
      .from(profileLinks)
      .where(eq(profileLinks.userId, userId))
      .orderBy(asc(profileLinks.createdAt)),
    db
      .select()
      .from(profileBanners)
      .where(eq(profileBanners.userId, userId))
      .orderBy(asc(profileBanners.createdAt)),
  ]);
  return {
    links: links.map(sanitizeLink),
    banners: banners.map(sanitizeBanner),
  };
}

async function getExistingUser(userId: string) {
  const user = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .then((rows) => rows[0]);

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  return user;
}

function sanitizeUser(user: typeof users.$inferSelect): UserWithoutPassword {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    bio: user.bio ?? null,
    isVerified: user.isVerified,
    isDeleted: user.isDeleted ?? false,
    createdAt: user.createdAt,
  };
}

export async function getProfile(
  userId: string,
): Promise<UserProfileResponse> {
  const user = await getExistingUser(userId);

  if (user.isDeleted) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const extras = await loadProfileExtras(userId);
  return {
    ...sanitizeUser(user),
    gender: user.gender ?? null,
    aiGeneratedProfile: user.aiGeneratedProfile,
    links: extras.links,
    banners: extras.banners,
    profileUrl: buildProfileUrl(user.username),
  };
}

export async function updateProfile(
  userId: string,
  data: {
    displayName?: string;
    username?: string;
    bio?: string;
    avatarUrl?: string;
    gender?: string;
    aiGeneratedProfile?: boolean;
  },
): Promise<UserProfileResponse> {
  const user = await getExistingUser(userId);

  if (user.isDeleted) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const updateData: Record<string, unknown> = {};

  // Handle displayName
  if (data.displayName !== undefined) {
    updateData.displayName = data.displayName;
  }

  // Handle bio
  if (data.bio !== undefined) {
    updateData.bio = data.bio;
  }

  // Handle avatarUrl
  if (data.avatarUrl !== undefined) {
    updateData.avatarUrl = data.avatarUrl;
  }

  // Task 05 — gender selection and the AI-generated-profile label. Omitted
  // fields are untouched; gender is never forced (the UI offers an explicit
  // 'prefer_not_to_say' option).
  if (data.gender !== undefined) {
    updateData.gender = data.gender;
  }
  if (data.aiGeneratedProfile !== undefined) {
    updateData.aiGeneratedProfile = data.aiGeneratedProfile;
  }

  // Handle username — special: history tracking + 7-day cooldown.
  // Uniqueness is checked against ALL rows (no isDeleted filter): a
  // soft-deleted account still occupies its username in the database
  // (the unique index does not exclude it), so renaming onto one is a
  // conflict — previously this slipped past the app check and surfaced
  // as a raw unique-violation 500.
  if (data.username !== undefined && data.username !== user.username) {
    // Fast pre-checks outside the transaction: cheap reads for immediate
    // 409/429 responses before any write starts.
    const existingUser = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, data.username))
      .limit(1)
      .then((rows) => rows[0]);

    if (existingUser) {
      throw new AppError('Username is already taken', 409, 'USERNAME_TAKEN');
    }

    // Check 7-day cooldown since last change
    const lastChange = await db
      .select()
      .from(usernameChanges)
      .where(eq(usernameChanges.userId, userId))
      .orderBy(desc(usernameChanges.changedAt))
      .limit(1)
      .then((rows) => rows[0]);

    if (lastChange) {
      const cooldownEnd = new Date(
        lastChange.changedAt.getTime() + SEVEN_DAYS_MS,
      );
      if (new Date() < cooldownEnd) {
        const hoursLeft = Math.ceil(
          (cooldownEnd.getTime() - Date.now()) / (1000 * 60 * 60),
        );
        throw new AppError(
          `You can change your username again in ${hoursLeft} hours`,
          429,
          'USERNAME_COOLDOWN',
        );
      }
    }

    updateData.username = data.username;
  }

  if (Object.keys(updateData).length === 0) {
    const extras = await loadProfileExtras(userId);
    return {
      ...sanitizeUser(user),
      gender: user.gender ?? null,
      aiGeneratedProfile: user.aiGeneratedProfile,
      links: extras.links,
      banners: extras.banners,
      profileUrl: buildProfileUrl(user.username),
    };
  }

  updateData.updatedAt = new Date();

  if (data.username !== undefined && data.username !== user.username) {
    // Username change: the user update and the history insert must succeed
    // or fail together — a half-applied change would leave a phantom
    // history entry that also feeds the 7-day cooldown.
    try {
      await db.transaction(async (tx) => {
        // Re-verify availability INSIDE the transaction: a concurrent
        // rename that committed after the pre-check must still fail here
        // (and the unique index is the final arbiter either way).
        const [conflict] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.username, data.username!))
          .limit(1);
        if (conflict) {
          throw new AppError('Username is already taken', 409, 'USERNAME_TAKEN');
        }

        await tx.update(users).set(updateData).where(eq(users.id, userId));

        await tx.insert(usernameChanges).values({
          userId: user.id,
          oldUsername: user.username,
          newUsername: data.username!,
        });
      });
    } catch (err) {
      // A rename that won the unique-index race between our re-check and
      // the UPDATE surfaces as a raw 23505 (possibly wrapped by the ORM).
      // Map it to the same domain conflict — never a generic 500.
      if (isUsernameUniqueViolation(err)) {
        throw new AppError('Username is already taken', 409, 'USERNAME_TAKEN');
      }
      throw err;
    }
  } else {
    // Non-username updates are a single atomic statement already.
    await db.update(users).set(updateData).where(eq(users.id, userId));
  }

  const updatedUser = await getExistingUser(userId);
  logger.info({ userId, fields: Object.keys(updateData) }, 'Profile updated');

  const extras = await loadProfileExtras(userId);
  return {
    ...sanitizeUser(updatedUser),
    gender: updatedUser.gender ?? null,
    aiGeneratedProfile: updatedUser.aiGeneratedProfile,
    links: extras.links,
    banners: extras.banners,
    profileUrl: buildProfileUrl(updatedUser.username),
  };
}

/**
 * Detects a PostgreSQL unique-constraint violation (SQLSTATE 23505) on the
 * users.username unique index, walking the error/cause chain because
 * drizzle-orm may wrap the original driver error in a DrizzleQueryError.
 * An absent constraint name is accepted (some drivers omit it); a
 * constraint name that clearly references a different column is not.
 */
function isUsernameUniqueViolation(err: unknown): boolean {
  let cursor: unknown = err;
  for (let depth = 0; cursor != null && depth < 5; depth++) {
    const e = cursor as { code?: string; constraint?: string; cause?: unknown };
    if (e.code === '23505') {
      const constraint = (e.constraint ?? '').toLowerCase();
      return constraint === '' || constraint.includes('username');
    }
    cursor = e.cause;
  }
  return false;
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ message: string }> {
  const user = await getExistingUser(userId);

  if (user.isDeleted) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  // Verify current password
  const valid = await cryptoService.verifyPassword(
    currentPassword,
    user.passwordHash,
  );
  if (!valid) {
    throw new AppError(
      'Current password is incorrect',
      401,
      'INVALID_PASSWORD',
    );
  }

  // Hash new password
  const passwordHash = await cryptoService.hashPassword(newPassword);

  // Execute in transaction: update password, revoke sessions
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await tx
      .update(sessions)
      .set({ isRevoked: true })
      .where(and(eq(sessions.userId, user.id), eq(sessions.isRevoked, false)));
  });

  logger.info({ userId }, 'Password changed — all sessions revoked');

  return {
    message:
      'Password changed successfully. All sessions have been revoked — please log in again.',
  };
}

export async function softDeleteAccount(
  userId: string,
  password: string,
): Promise<{ message: string }> {
  const user = await getExistingUser(userId);

  if (user.isDeleted) {
    throw new AppError('Account already deleted', 400, 'ALREADY_DELETED');
  }

  // Verify password
  const valid = await cryptoService.verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new AppError('Password is incorrect', 401, 'INVALID_PASSWORD');
  }

  // Soft delete and revoke all sessions
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        isDeleted: true,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await tx
      .update(sessions)
      .set({ isRevoked: true })
      .where(and(eq(sessions.userId, user.id), eq(sessions.isRevoked, false)));
  });

  logger.info({ userId }, 'Account soft-deleted');

  return {
    message:
      'Your account has been deactivated. You have 7 days to recover it by logging in with your credentials. After 7 days, your account will be permanently anonymized.',
  };
}

export async function recoverAccount(
  email: string,
  password: string,
): Promise<{ user: UserWithoutPassword; message: string }> {
  const user = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.email, email.toLowerCase().trim()),
        eq(users.isDeleted, true),
      ),
    )
    .limit(1)
    .then((rows) => rows[0]);

  if (!user) {
    throw new AppError(
      'No deleted account found with that email',
      400,
      'RECOVERY_FAILED',
    );
  }

  // Verify password
  const valid = await cryptoService.verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  // Check 7-day window
  if (!user.deletedAt) {
    throw new AppError('Unable to recover account', 400, 'RECOVERY_FAILED');
  }

  const recoveryDeadline = new Date(user.deletedAt.getTime() + SEVEN_DAYS_MS);
  if (new Date() > recoveryDeadline) {
    // Past 7 days — permanently anonymize and reject recovery
    await db
      .update(users)
      .set({
        username: `deleted_${user.id.replace(/-/g, '').slice(0, 8)}`,
        email: `deleted_${user.id.replace(/-/g, '').slice(0, 8)}@anon.flux`,
        displayName: null,
        bio: null,
        avatarUrl: null,
        isDeleted: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    logger.info(
      { userId: user.id },
      'Account permanently anonymized — recovery deadline passed',
    );
    throw new AppError(
      'Recovery period has expired. Your account has been permanently anonymized.',
      400,
      'RECOVERY_EXPIRED',
    );
  }

  // Restore account
  await db
    .update(users)
    .set({
      isDeleted: false,
      deletedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  logger.info({ userId: user.id }, 'Account recovered');

  return {
    user: sanitizeUser({ ...user, isDeleted: false, deletedAt: null }),
    message: 'Your account has been recovered. You may now log in normally.',
  };
}

export async function getUsernameHistory(
  userId: string,
): Promise<UsernameChangeEntry[]> {
  const changes = await db
    .select()
    .from(usernameChanges)
    .where(eq(usernameChanges.userId, userId))
    .orderBy(desc(usernameChanges.changedAt));

  return changes.map((c) => ({
    id: c.id,
    oldUsername: c.oldUsername,
    newUsername: c.newUsername,
    changedAt: c.changedAt.toISOString(),
  }));
}

// ─── Task 05 — profile links ────────────────────────────────────────────────

/**
 * Adds a link to the authenticated user's profile. Ownership is implicit:
 * the row is always created under [userId].
 */
export async function createLink(
  userId: string,
  data: CreateLinkInput,
): Promise<ProfileLink> {
  const [row] = await db
    .insert(profileLinks)
    .values({ userId, title: data.title, url: data.url })
    .returning();

  logger.info({ userId, linkId: row.id }, 'Profile link created');
  return sanitizeLink(row);
}

/**
 * Updates one of the authenticated user's links. A link that does not exist
 * OR belongs to another account is reported as 404 — never 403 — so the
 * endpoint cannot be used to probe other accounts' data.
 */
export async function updateLink(
  userId: string,
  linkId: string,
  data: UpdateLinkInput,
): Promise<ProfileLink> {
  const patch: Record<string, unknown> = {};
  if (data.title !== undefined) patch.title = data.title;
  if (data.url !== undefined) patch.url = data.url;

  const [row] = await db
    .update(profileLinks)
    .set(patch)
    .where(and(eq(profileLinks.id, linkId), eq(profileLinks.userId, userId)))
    .returning();

  if (!row) {
    throw new AppError('Link not found', 404, 'LINK_NOT_FOUND');
  }

  logger.info({ userId, linkId }, 'Profile link updated');
  return sanitizeLink(row);
}

/** Removes one of the authenticated user's links (404 when not owned). */
export async function deleteLink(
  userId: string,
  linkId: string,
): Promise<void> {
  const rows = await db
    .delete(profileLinks)
    .where(and(eq(profileLinks.id, linkId), eq(profileLinks.userId, userId)))
    .returning({ id: profileLinks.id });

  if (rows.length === 0) {
    throw new AppError('Link not found', 404, 'LINK_NOT_FOUND');
  }

  logger.info({ userId, linkId }, 'Profile link deleted');
}

// ─── Task 05 — profile banners ──────────────────────────────────────────────

/** Adds a banner (music / profile / other) to the authenticated profile. */
export async function createBanner(
  userId: string,
  data: CreateBannerInput,
): Promise<ProfileBanner> {
  const [row] = await db
    .insert(profileBanners)
    .values({
      userId,
      kind: data.kind,
      title: data.title,
      url: data.url,
    })
    .returning();

  logger.info({ userId, bannerId: row.id }, 'Profile banner created');
  return sanitizeBanner(row);
}

/** Updates one of the authenticated user's banners (404 when not owned). */
export async function updateBanner(
  userId: string,
  bannerId: string,
  data: UpdateBannerInput,
): Promise<ProfileBanner> {
  const patch: Record<string, unknown> = {};
  if (data.kind !== undefined) patch.kind = data.kind;
  if (data.title !== undefined) patch.title = data.title;
  if (data.url !== undefined) patch.url = data.url;

  const [row] = await db
    .update(profileBanners)
    .set(patch)
    .where(
      and(eq(profileBanners.id, bannerId), eq(profileBanners.userId, userId)),
    )
    .returning();

  if (!row) {
    throw new AppError('Banner not found', 404, 'BANNER_NOT_FOUND');
  }

  logger.info({ userId, bannerId }, 'Profile banner updated');
  return sanitizeBanner(row);
}

/** Removes one of the authenticated user's banners (404 when not owned). */
export async function deleteBanner(
  userId: string,
  bannerId: string,
): Promise<void> {
  const rows = await db
    .delete(profileBanners)
    .where(
      and(eq(profileBanners.id, bannerId), eq(profileBanners.userId, userId)),
    )
    .returning({ id: profileBanners.id });

  if (rows.length === 0) {
    throw new AppError('Banner not found', 404, 'BANNER_NOT_FOUND');
  }

  logger.info({ userId, bannerId }, 'Profile banner deleted');
}

// ─── Task 05 — public profile (shareable, no auth) ──────────────────────────

/**
 * Looks up a shareable public profile by username. Returns only the fields
 * intended for sharing (identity + curated links/banners) — never email,
 * ids, gender, the AI label or any authentication data. Soft-deleted
 * accounts are indistinguishable from missing ones.
 */
export async function getPublicProfile(
  username: string,
): Promise<PublicProfileResponse> {
  const user = await db
    .select()
    .from(users)
    .where(eq(users.username, username))
    .limit(1)
    .then((rows) => rows[0]);

  if (!user || user.isDeleted) {
    throw new AppError('Profile not found', 404, 'PROFILE_NOT_FOUND');
  }

  const extras = await loadProfileExtras(user.id);
  return {
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    bio: user.bio ?? null,
    isVerified: user.isVerified,
    links: extras.links,
    banners: extras.banners,
  };
}
