import { Router } from 'express';
import { db } from '../../db/index.js';
import { users, emailVerifications } from '../../db/schema/index.js';
import { eq, and } from 'drizzle-orm';
import { cryptoService } from '../../services/crypto.service.js';
import { emailService } from '../../services/email.service.js';
import { logger } from '../../lib/logger.js';
import { standardLimiter } from '../../middleware/rate-limiter/index.js';
import { validate } from '../../middleware/validation/index.js';
import {
  verifyEmailSchema,
  resendVerificationSchema,
} from '../../validators/verification.validator.js';

const router = Router();

/**
 * POST /auth/verify-email
 *
 * Verifies a user's email address using a time-limited token.
 * The token is generated at signup and sent via email.
 */
router.post(
  '/verify-email',
  validate(verifyEmailSchema),
  async (req, res, next) => {
    try {
      const { token, password } = req.body;
      // Welcome email is only sent when verification completes through the
      // full flow: link + correct password (proves the verifier is the
      // account owner, not a malicious token holder).
      let passwordConfirmed = false;

      // Look up the verification token
      const [verification] = await db
        .select({
          id: emailVerifications.id,
          userId: emailVerifications.userId,
          isUsed: emailVerifications.isUsed,
          expiresAt: emailVerifications.expiresAt,
        })
        .from(emailVerifications)
        .where(eq(emailVerifications.token, token))
        .limit(1);

      if (!verification) {
        res.status(400).json({
          success: false,
          error: 'Invalid verification token',
          code: 'INVALID_TOKEN',
        });
        return;
      }

      if (verification.isUsed) {
        res.status(400).json({
          success: false,
          error: 'Verification token has already been used',
          code: 'TOKEN_USED',
        });
        return;
      }

      if (new Date() > verification.expiresAt) {
        res.status(400).json({
          success: false,
          error: 'Verification token has expired. Request a new one.',
          code: 'TOKEN_EXPIRED',
        });
        return;
      }

      // If password was provided (from web page), verify it
      if (password) {
        const user = await db
          .select()
          .from(users)
          .where(eq(users.id, verification.userId))
          .limit(1)
          .then((rows) => rows[0]);

        if (!user) {
          res.status(400).json({
            success: false,
            error: 'User not found',
            code: 'USER_NOT_FOUND',
          });
          return;
        }

        const valid = await cryptoService.verifyPassword(
          password,
          user.passwordHash,
        );
        if (!valid) {
          res.status(403).json({
            success: false,
            error: 'Incorrect password',
            code: 'INVALID_PASSWORD',
          });
          return;
        }

        passwordConfirmed = true;
      }

      // Execute in transaction — mark token used + verify user
      await db.transaction(async (tx) => {
        await tx
          .update(emailVerifications)
          .set({ isUsed: true })
          .where(eq(emailVerifications.id, verification.id));

        await tx
          .update(users)
          .set({ isVerified: true })
          .where(eq(users.id, verification.userId));
      });

      logger.info(
        { userId: verification.userId },
        'Email verified successfully',
      );

      // Welcome email — sent only when the full completion flow happened
      // (link + correct password). Fire-and-forget: the response must not
      // wait on Resend.
      const [verifiedUser] = await db
        .select({
          email: users.email,
          username: users.username,
        })
        .from(users)
        .where(eq(users.id, verification.userId))
        .limit(1);

      if (passwordConfirmed && verifiedUser) {
        emailService
          .sendWelcomeEmail(verifiedUser.email, verifiedUser.username)
          .catch((err: Error) =>
            logger.error(
              { err, userId: verification.userId },
              'Failed to send welcome email',
            ),
          );
      }

      res.json({
        success: true,
        data: { message: 'Email verified successfully' },
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /auth/resend-verification
 *
 * Resends the verification email with a new token.
 * Invalidates all previous unused tokens for this user.
 * Returns the same response whether the email exists or not (privacy).
 */
router.post(
  '/resend-verification',
  standardLimiter,
  validate(resendVerificationSchema),
  async (req, res, next) => {
    try {
      const { email } = req.body;

      // Generic response — don't reveal whether email exists
      const genericResponse = {
        success: true,
        data: {
          message:
            'If the account exists, a verification email has been sent.',
        },
      };

      // Find user (silently handle not found)
      const [user] = await db
        .select({
          id: users.id,
          isVerified: users.isVerified,
        })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      // Don't reveal account existence or verification state
      if (!user || user.isVerified) {
        // Still wait a bit to prevent timing attacks
        await new Promise((r) => setTimeout(r, 200));
        res.json(genericResponse);
        return;
      }

      // Invalidate old tokens and create new one
      const newToken = cryptoService.generateRandomToken(32);

      await db.transaction(async (tx) => {
        // Invalidate existing unused tokens
        await tx
          .update(emailVerifications)
          .set({ isUsed: true })
          .where(
            and(
              eq(emailVerifications.userId, user.id),
              eq(emailVerifications.isUsed, false),
            ),
          );

        // Insert new verification
        await tx.insert(emailVerifications).values({
          userId: user.id,
          token: newToken,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
      });

      // Send verification email (fire and forget)
      emailService
        .sendVerificationEmail(email, newToken)
        .catch((err: Error) =>
          logger.error({ err, email }, 'Failed to resend verification email'),
        );

      res.json(genericResponse);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
