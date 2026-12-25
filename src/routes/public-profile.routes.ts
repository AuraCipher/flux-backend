import { Router } from 'express';
import { generousLimiter } from '../middleware/rate-limiter/index.js';
import { getPublicProfile } from '../services/profile.service.js';
import { USERNAME_MAX, USERNAME_MIN } from '../validators/profile-fields.js';

const router = Router();

/** Username charset — the same rule signup enforces. */
const USERNAME_PARAM_PATTERN = /^[a-zA-Z0-9_]+$/;

/**
 * GET /api/profiles/:username
 *
 * Public, shareable profile for the web fallback of Share Profile. No
 * authentication: returns only the fields intended for sharing (identity,
 * bio, curated links and banners). Email, ids, gender, the AI label and any
 * authentication data are never exposed; soft-deleted accounts are
 * indistinguishable from missing ones. Rate-limited per IP.
 */
router.get('/:username', generousLimiter, async (req, res, next) => {
  try {
    const username = String(req.params.username ?? '');

    // Reject malformed usernames before touching the database — same
    // limits as the username field rule.
    if (
      username.length < USERNAME_MIN ||
      username.length > USERNAME_MAX ||
      !USERNAME_PARAM_PATTERN.test(username)
    ) {
      res.status(400).json({
        success: false,
        error: 'Invalid username',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const profile = await getPublicProfile(username);
    res.json({ success: true, data: profile });
  } catch (err) {
    next(err);
  }
});

export default router;
