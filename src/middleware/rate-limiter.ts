import rateLimit from 'express-rate-limit';

interface RateLimiterOptions {
  windowMs?: number;
  max?: number;
  message?: string;
}

export function createRateLimiter(opts: RateLimiterOptions = {}) {
  return rateLimit({
    windowMs: opts.windowMs ?? 15 * 60 * 1000, // default 15 min
    max: opts.max ?? 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: opts.message ?? 'Too many requests, please try again later',
      code: 'RATE_LIMITED',
    },
  });
}

// Pre-configured presets
export const strictLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many attempts, please try again in 15 minutes',
});
export const standardLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
});
export const generousLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 100,
});
