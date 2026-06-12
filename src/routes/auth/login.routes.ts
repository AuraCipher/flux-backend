import { Router } from 'express';
import { config } from '../../config/index.js';
import { validate } from '../../middleware/validation/index.js';
import { loginRateLimit } from '../../middleware/rate-limiter/login-rate-limit.js';
import { loginSchema } from '../../validators/login.validator.js';
import { loginUser, refreshTokens, logoutUser } from '../../services/login.service.js';

const router = Router();

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: config.nodeEnv === 'production',
  sameSite: 'strict' as const,
  path: '/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

// POST /auth/login
router.post(
  '/login',
  loginRateLimit,
  validate(loginSchema),
  async (req, res, next) => {
    try {
      const { login, password } = req.body;
      const result = await loginUser(login, password);

      res.cookie('refreshToken', result.refreshToken, COOKIE_OPTIONS);

      const data: Record<string, unknown> = {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        user: result.user,
      };

      if (result.requiresRecovery) {
        data.requiresRecovery = true;
      }

      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

// POST /auth/refresh
router.post('/refresh', async (req, res, next) => {
  try {
    const token = req.body?.refreshToken || req.cookies?.refreshToken;
    if (!token) {
      res.status(401).json({
        success: false,
        error: 'No refresh token provided',
        code: 'NO_REFRESH_TOKEN',
      });
      return;
    }

    const result = await refreshTokens(token);

    res.cookie('refreshToken', result.refreshToken, COOKIE_OPTIONS);

    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /auth/logout
router.post('/logout', async (req, res, next) => {
  try {
    const token = req.body?.refreshToken || req.cookies?.refreshToken;
    if (token) {
      await logoutUser(token);
    }

    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: config.nodeEnv === 'production',
      sameSite: 'strict',
      path: '/auth',
    });

    res.json({ success: true, data: null });
  } catch (err) {
    next(err);
  }
});

export default router;
