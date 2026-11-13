import { db } from '../db/index.js';
import { users, usernameChanges, sessions } from '../db/schema/index.js';
import { eq, and, desc, gt } from 'drizzle-orm';
import { cryptoService } from './crypto.service.js';
import {
  AppError,
  UnauthorizedError,
  ForbiddenError,
} from '../types/errors.js';
import { logger } from '../lib/logger.js';
import type { UserWithoutPassword } from './login.service.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface UsernameChangeEntry {
  id: string;
  oldUsername: string;
  newUsername: string;
  changedAt: string;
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

export async function getProfile(userId: string): Promise<UserWithoutPassword> {
  const user = await getExistingUser(userId);

  if (user.isDeleted) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  return sanitizeUser(user);
}

export async function updateProfile(
  userId: string,
  data: {
    displayName?: string;
    username?: string;
    bio?: string;
    avatarUrl?: string;
  },
): Promise<UserWithoutPassword> {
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
    return sanitizeUser(user);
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

  return sanitizeUser(updatedUser);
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
