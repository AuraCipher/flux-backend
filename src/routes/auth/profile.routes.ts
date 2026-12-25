import { Router } from 'express';
import { authenticate } from '../../middleware/auth/index.js';
import {
  validate,
  validateParams,
} from '../../middleware/validation/index.js';
import {
  updateProfileSchema,
  changePasswordSchema,
  deleteAccountSchema,
  recoverAccountSchema,
  createLinkSchema,
  updateLinkSchema,
  linkIdParamSchema,
  createBannerSchema,
  updateBannerSchema,
  bannerIdParamSchema,
} from '../../validators/profile.validator.js';
import {
  getProfile,
  updateProfile,
  changePassword,
  softDeleteAccount,
  recoverAccount,
  getUsernameHistory,
  createLink,
  updateLink,
  deleteLink,
  createBanner,
  updateBanner,
  deleteBanner,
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

// ─── Task 05 — profile links ────────────────────────────────────────────────

/**
 * POST /auth/profile/links
 *
 * Adds a link to the authenticated user's profile.
 */
router.post(
  '/profile/links',
  authenticate,
  validate(createLinkSchema),
  async (req, res, next) => {
    try {
      const link = await createLink(req.user!.userId, req.body);
      res.status(201).json({ success: true, data: link });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * PUT /auth/profile/links/:id
 *
 * Updates one of the authenticated user's links. Another account's link is
 * reported as 404, never modified.
 */
router.put(
  '/profile/links/:id',
  authenticate,
  validateParams(linkIdParamSchema),
  validate(updateLinkSchema),
  async (req, res, next) => {
    try {
      const link = await updateLink(
        req.user!.userId,
        req.params.id as string,
        req.body,
      );
      res.json({ success: true, data: link });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * DELETE /auth/profile/links/:id
 *
 * Removes one of the authenticated user's links (404 when not owned).
 */
router.delete(
  '/profile/links/:id',
  authenticate,
  validateParams(linkIdParamSchema),
  async (req, res, next) => {
    try {
      await deleteLink(req.user!.userId, req.params.id as string);
      res.json({ success: true, data: { removed: true } });
    } catch (err) {
      next(err);
    }
  },
);

// ─── Task 05 — profile banners ──────────────────────────────────────────────

/**
 * POST /auth/profile/banners
 *
 * Adds a banner (music / profile / other) to the authenticated profile.
 */
router.post(
  '/profile/banners',
  authenticate,
  validate(createBannerSchema),
  async (req, res, next) => {
    try {
      const banner = await createBanner(req.user!.userId, req.body);
      res.status(201).json({ success: true, data: banner });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * PUT /auth/profile/banners/:id
 *
 * Updates one of the authenticated user's banners (404 when not owned).
 */
router.put(
  '/profile/banners/:id',
  authenticate,
  validateParams(bannerIdParamSchema),
  validate(updateBannerSchema),
  async (req, res, next) => {
    try {
      const banner = await updateBanner(
        req.user!.userId,
        req.params.id as string,
        req.body,
      );
      res.json({ success: true, data: banner });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * DELETE /auth/profile/banners/:id
 *
 * Removes one of the authenticated user's banners (404 when not owned).
 */
router.delete(
  '/profile/banners/:id',
  authenticate,
  validateParams(bannerIdParamSchema),
  async (req, res, next) => {
    try {
      await deleteBanner(req.user!.userId, req.params.id as string);
      res.json({ success: true, data: { removed: true } });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
