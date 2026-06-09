import crypto from 'crypto';
import { db } from '../db/index.js';
import { users, passwordResets } from '../db/schema/index.js';
import { eq } from 'drizzle-orm';
import { cryptoService } from './crypto.service.js';
import { emailService } from './email.service.js';
import { logger } from '../lib/logger.js';

const TOKEN_BYTES = 32;
const TOKEN_EXPIRY_MS = 15 * 60 * 1000;

export async function requestPasswordReset(email: string): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim();

  // Find user — silent return if not found (prevents enumeration)
  const user = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1)
    .then((rows) => rows[0]);

  if (!user) {
    logger.warn({ email: normalizedEmail }, 'Password reset requested for non-existent email');
    return;
  }

  // Generate secure token
  const rawToken = cryptoService.generateRandomToken(TOKEN_BYTES);
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_MS);

  // Persist hashed token (stored in `token` column, never the raw token)
  await db.insert(passwordResets).values({
    email: user.email,
    token: tokenHash,
    expiresAt,
  });

  // Send email with raw token (the link contains the raw token, not the hash)
  const result = await emailService.sendPasswordResetEmail(user.email, rawToken);

  if (result.success) {
    logger.info({ userId: user.id }, 'Password reset email sent');
  } else {
    logger.error({ userId: user.id }, 'Failed to send password reset email');
  }
}
