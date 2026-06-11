import { Router } from 'express';
import { db } from '../../db/index.js';
import { users, emailVerifications, sessions } from '../../db/schema/index.js';
import { eq, or } from 'drizzle-orm';
import { cryptoService } from '../../services/crypto.service.js';
import { emailService } from '../../services/email.service.js';
import { logger } from '../../lib/logger.js';
import { isDisposableEmail } from '../../utils/disposable-email.js';
import { createRateLimiter } from '../../middleware/rate-limiter/index.js';
import { validate } from '../../middleware/validation/index.js';
import { signupSchema } from '../../validators/auth.validator.js';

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

      // Check for disposable/temporary email addresses
      if (isDisposableEmail(email)) {
        res.status(400).json({
          success: false,
          error: 'Temporary email addresses are not allowed',
          code: 'DISPOSABLE_EMAIL',
        });
        return;
      }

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

export default router;
