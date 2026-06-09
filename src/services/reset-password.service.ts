import crypto from 'crypto';
import { db } from '../db/index.js';
import { users, sessions, passwordResets } from '../db/schema/index.js';
import { eq, and, gt } from 'drizzle-orm';
import { cryptoService } from './crypto.service.js';
import { AppError } from '../types/errors.js';
import { logger } from '../lib/logger.js';

export async function validateToken(rawToken: string): Promise<boolean> {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const reset = await db
    .select()
    .from(passwordResets)
    .where(
      and(
        eq(passwordResets.token, tokenHash),
        eq(passwordResets.isUsed, false),
        gt(passwordResets.expiresAt, new Date()),
      ),
    )
    .limit(1)
    .then((rows) => rows[0]);

  return !!reset;
}

export async function resetPassword(
  rawToken: string,
  newPassword: string,
): Promise<{ message: string }> {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  // Look up the reset token
  const reset = await db
    .select()
    .from(passwordResets)
    .where(eq(passwordResets.token, tokenHash))
    .limit(1)
    .then((rows) => rows[0]);

  if (!reset) {
    throw new AppError('Invalid or expired reset token', 400, 'TOKEN_EXPIRED');
  }

  // Check if token has been used (breach detection)
  if (reset.isUsed) {
    logger.warn(
      { email: reset.email },
      'Reused reset token detected — invalidating all pending resets',
    );
    // Invalidate ALL pending reset tokens for this email
    await db
      .update(passwordResets)
      .set({ isUsed: true })
      .where(
        and(
          eq(passwordResets.email, reset.email),
          eq(passwordResets.isUsed, false),
        ),
      );
    throw new AppError('Invalid or expired reset token', 400, 'TOKEN_EXPIRED');
  }

  // Check expiry
  if (new Date() > reset.expiresAt) {
    throw new AppError('Invalid or expired reset token', 400, 'TOKEN_EXPIRED');
  }

  // Find the user by email
  const user = await db
    .select()
    .from(users)
    .where(eq(users.email, reset.email))
    .limit(1)
    .then((rows) => rows[0]);

  if (!user) {
    // User was deleted between forgot and reset — edge case
    throw new AppError('Invalid or expired reset token', 400, 'TOKEN_EXPIRED');
  }

  // Hash new password
  const passwordHash = await cryptoService.hashPassword(newPassword);

  // Execute in transaction: update password, revoke sessions, mark token used
  await db.transaction(async (tx) => {
    // 1. Update password hash
    await tx
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, user.id));

    // 2. Revoke all active sessions
    await tx
      .update(sessions)
      .set({ isRevoked: true })
      .where(
        and(
          eq(sessions.userId, user.id),
          eq(sessions.isRevoked, false),
        ),
      );

    // 3. Mark token as used
    await tx
      .update(passwordResets)
      .set({ isUsed: true })
      .where(eq(passwordResets.id, reset.id));
  });

  logger.info(
    { userId: user.id },
    'Password reset successfully — all sessions revoked',
  );

  return {
    message:
      'Password has been reset successfully. Please log in with your new password.',
  };
}
