import { Router } from 'express';
import { authenticate } from '../../middleware/auth/index.js';
import { validate } from '../../middleware/validation/index.js';
import {
  updateProfileSchema,
  changePasswordSchema,
  deleteAccountSchema,
  recoverAccountSchema,
} from '../../validators/profile.validator.js';
import {
  getProfile,
  updateProfile,
  changePassword,
  softDeleteAccount,
  recoverAccount,
  getUsernameHistory,
} from '../../services/profile.service.js';

const router = Router();

/**
 * GET /auth/profile
 *
 * Returns the authenticated user's profile (email, username, displayName, etc.).
 * Excludes passwordHash.
 */
router.get('/profile', authenticate, async (req, res, next) => {
  try {
    const profile = await getProfile(req.user!.userId);
    res.json({ success: true, data: profile });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /auth/profile
 *
 * Updates profile fields: displayName, username, bio, avatarUrl.
 * Username changes are logged in username_changes table with a 7-day cooldown.
 */
router.put(
  '/profile',
  authenticate,
  validate(updateProfileSchema),
  async (req, res, next) => {
    try {
      const profile = await updateProfile(req.user!.userId, req.body);
      res.json({ success: true, data: profile });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /auth/profile/username-history
 *
 * Returns the authenticated user's username change history.
 */
router.get('/profile/username-history', authenticate, async (req, res, next) => {
  try {
    const history = await getUsernameHistory(req.user!.userId);
    res.json({ success: true, data: history });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /auth/change-password
 *
 * Changes the authenticated user's password.
 * Verifies current password first. Revokes all active sessions on success.
 */
router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const result = await changePassword(req.user!.userId, currentPassword, newPassword);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * DELETE /auth/profile
 *
 * Soft-deletes the authenticated user's account.
 * Requires password confirmation. User has 7 days to recover.
 */
router.delete(
  '/profile',
  authenticate,
  validate(deleteAccountSchema),
  async (req, res, next) => {
    try {
      const { password } = req.body;
      const result = await softDeleteAccount(req.user!.userId, password);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /auth/recover
 *
 * Recovers a soft-deleted account within the 7-day window.
 * Requires email + password. If past 7 days, the account is permanently anonymized.
 */
router.post(
  '/recover',
  validate(recoverAccountSchema),
  async (req, res, next) => {
    try {
      const { email, password } = req.body;
      const result = await recoverAccount(email, password);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
