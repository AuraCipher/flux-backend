import { Router } from 'express';
import { db } from '../db/index.js';
import { users, emailVerifications, sessions } from '../db/schema/index.js';
import { eq, or, and } from 'drizzle-orm';
import { cryptoService } from '../services/crypto.service.js';
import { emailService } from '../services/email.service.js';
import { logger } from '../lib/logger.js';
import { createRateLimiter, standardLimiter } from '../middleware/rate-limiter.js';
import { validate } from '../middleware/validate.js';
import { signupSchema } from '../validators/auth.validator.js';
import {
  verifyEmailSchema,
  resendVerificationSchema,
} from '../validators/verification.validator.js';

const router = Router();

const signupLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many attempts, please try again in 15 minutes',
  skip: process.env.NODE_ENV === 'test',
});

router.post(
  '/signup',
  signupLimiter,
  validate(signupSchema),
  async (req, res, next) => {
    try {
      const { email, username, password, displayName } = req.body;

      // Check duplicate email or username (single query)
      const existing = await db
        .select({ email: users.email, username: users.username })
        .from(users)
        .where(or(eq(users.email, email), eq(users.username, username)))
        .limit(1);

      if (existing.length > 0) {
        const conflictField =
          existing[0].email === email ? 'email' : 'username';
        res.status(409).json({
          success: false,
          error: `A user with this ${conflictField} already exists`,
          code: 'CONFLICT',
          field: conflictField,
        });
        return;
      }

      // Hash password
      const passwordHash = await cryptoService.hashPassword(password);

      // All writes in a single transaction — no partial writes on failure
      const result = await db.transaction(async (tx) => {
        // Insert user
        const [user] = await tx
          .insert(users)
          .values({
            email,
            username,
            passwordHash,
            displayName: displayName || username,
          })
          .returning({
            id: users.id,
            email: users.email,
            username: users.username,
            displayName: users.displayName,
            isVerified: users.isVerified,
            createdAt: users.createdAt,
          });

        // Create email verification token (24h expiry)
        const verificationToken = cryptoService.generateRandomToken();
        await tx.insert(emailVerifications).values({
          userId: user.id,
          token: verificationToken,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

        // Generate JWT pair
        const accessToken = cryptoService.generateAccessToken({
          userId: user.id,
        });
        const refreshToken = cryptoService.generateRefreshToken({
          userId: user.id,
        });

        // Create session
        await tx.insert(sessions).values({
          userId: user.id,
          refreshToken,
          userAgent: req.headers['user-agent']?.slice(0, 500),
          ipAddress: req.ip,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });

        return { user, accessToken, refreshToken, verificationToken };
      });

      // Send verification email (fire and forget — don't block response)
      emailService
        .sendVerificationEmail(result.user.email, result.verificationToken)
        .catch((err) =>
          logger.error({ err }, 'Failed to send verification email'),
        );

      // Return success
      res.status(201).json({
        success: true,
        data: {
          user: {
            id: result.user.id,
            email: result.user.email,
            username: result.user.username,
            displayName: result.user.displayName,
            isEmailVerified: result.user.isVerified,
            createdAt: result.user.createdAt,
          },
          accessToken: result.accessToken,
          refreshToken: result.refreshToken,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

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
      const { token } = req.body;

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
