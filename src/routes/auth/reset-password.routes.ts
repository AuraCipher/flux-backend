import { Router } from 'express';
import { validate } from '../../middleware/validation/index.js';
import {
  resetPasswordSchema,
  validateTokenQuerySchema,
} from '../../validators/reset-password.validator.js';
import { validateToken, resetPassword } from '../../services/reset-password.service.js';

const router = Router();

/**
 * POST /auth/reset-password
 *
 * Consumes a reset token and updates the user's password.
 * On success, all active sessions are revoked — user must log in again.
 */
router.post(
  '/reset-password',
  validate(resetPasswordSchema),
  async (req, res, next) => {
    try {
      const { token, password } = req.body;
      const result = await resetPassword(token, password);

      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /auth/reset-password/validate
 *
 * Checks whether a reset token is still valid without consuming it.
 * Returns { valid: true/false } — never throws, always 200.
 */
router.get('/reset-password/validate', async (req, res) => {
  try {
    const { token } = validateTokenQuerySchema.parse({
      token: req.query.token,
    });
    const valid = await validateToken(token);
    res.json({ success: true, data: { valid } });
  } catch {
    // Invalid query param format → not valid
    res.json({ success: true, data: { valid: false } });
  }
});

export default router;
