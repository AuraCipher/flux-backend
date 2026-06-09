import { db } from '../db/index.js';
import { users, sessions } from '../db/schema/index.js';
import { eq, and } from 'drizzle-orm';
import crypto from 'crypto';
import { cryptoService } from './crypto.service.js';
import { AuthError, UnauthorizedError, ForbiddenError } from '../types/errors.js';
import { logger } from '../lib/logger.js';

export interface UserWithoutPassword {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  isVerified: boolean;
  createdAt: Date;
}

export async function loginUser(
  login: string,
  password: string,
): Promise<{ user: UserWithoutPassword; refreshToken: string; accessToken: string }> {
  // Detect email vs username by presence of @
  const isEmail = login.includes('@');
  const user = isEmail
    ? await db
        .select()
        .from(users)
        .where(eq(users.email, login.toLowerCase()))
        .limit(1)
        .then((rows) => rows[0])
    : await db
        .select()
        .from(users)
        .where(eq(users.username, login))
        .limit(1)
        .then((rows) => rows[0]);

  if (!user) {
    // Generic message to prevent user enumeration
    throw new AuthError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  // Verify password
  const valid = await cryptoService.verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new AuthError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  // Check email verification
  if (!user.isVerified) {
    throw new ForbiddenError(
      'Please verify your email before logging in',
      'VERIFICATION_REQUIRED',
    );
  }

  // Generate token pair — jti ensures uniqueness even within same second
  const jti = crypto.randomUUID();
  const payload = { userId: user.id };
  const accessToken = cryptoService.generateAccessToken(payload);
  const refreshToken = cryptoService.generateRefreshToken({ ...payload, jti });

  // Persist session
  await db.insert(sessions).values({
    userId: user.id,
    refreshToken,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  logger.info({ userId: user.id }, 'User logged in');

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
  };
}

export async function refreshTokens(
  currentRefreshToken: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  // Verify the token JWT
  let payload: { userId: string };
  try {
    payload = cryptoService.verifyRefreshToken(currentRefreshToken) as { userId: string };
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  // Find the session by refresh token
  const session = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.refreshToken, currentRefreshToken),
        eq(sessions.isRevoked, false),
      ),
    )
    .limit(1)
    .then((rows) => rows[0]);

  if (!session) {
    // Token has been revoked — possible token theft
    // Revoke ALL sessions for this user as a safety measure
    logger.warn(
      { userId: payload.userId },
      'Refresh token reuse detected — revoking all sessions',
    );
    await db
      .update(sessions)
      .set({ isRevoked: true })
      .where(eq(sessions.userId, payload.userId));
    throw new UnauthorizedError('Session has been revoked');
  }

  // Revoke old session (rotation)
  await db
    .update(sessions)
    .set({ isRevoked: true })
    .where(eq(sessions.refreshToken, currentRefreshToken));

  // Issue new token pair — jti ensures uniqueness
  const newJti = crypto.randomUUID();
  const newPayload = { userId: payload.userId };
  const newAccessToken = cryptoService.generateAccessToken(newPayload);
  const newRefreshToken = cryptoService.generateRefreshToken({ ...newPayload, jti: newJti });

  // Persist new session
  await db.insert(sessions).values({
    userId: payload.userId,
    refreshToken: newRefreshToken,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  logger.info({ userId: payload.userId }, 'Token refreshed');

  return { accessToken: newAccessToken, refreshToken: newRefreshToken };
}

export async function logoutUser(refreshTokenValue: string): Promise<void> {
  try {
    // Verify the token to extract userId
    const payload = cryptoService.verifyRefreshToken(refreshTokenValue) as { userId: string };

    await db
      .update(sessions)
      .set({ isRevoked: true })
      .where(eq(sessions.refreshToken, refreshTokenValue));

    logger.info({ userId: payload.userId }, 'User logged out');
  } catch {
    // Idempotent — even if token is invalid, logout succeeds
    return;
  }
}

function sanitizeUser(user: any): UserWithoutPassword {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    isVerified: user.isVerified,
    createdAt: user.createdAt,
  };
}
