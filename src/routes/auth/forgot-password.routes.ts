import { Router } from 'express';
import { validate } from '../../middleware/validation/index.js';
import { forgotPasswordRateLimit } from '../../middleware/rate-limiter/forgot-password-rate-limit.js';
import { forgotPasswordSchema } from '../../validators/forgot-password.validator.js';
import { requestPasswordReset } from '../../services/forgot-password.service.js';

const router = Router();

/**
 * POST /auth/forgot-password
 *
 * Initiates a password reset by sending an email with a secure reset link.
 * Returns the same response whether the email exists or not (prevents enumeration).
 * Rate limited: 3 requests per email per 15 minutes, 10 per IP per 15 minutes.
 */
router.post(
  '/forgot-password',
  forgotPasswordRateLimit,
  validate(forgotPasswordSchema),
  async (req, res, next) => {
    try {
      const { email } = req.body;
      await requestPasswordReset(email);

      res.json({
        success: true,
        data: {
          message:
            'If an account with that email exists, a password reset link has been sent.',
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
