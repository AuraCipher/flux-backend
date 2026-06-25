import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../types/errors.js';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, RateLimitEntry>();

const WINDOW_MS = 60_000; // 1 minute
const MAX_ATTEMPTS = 10;

// Cleanup stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(key);
  }
}, 300_000);

export function loginRateLimit(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  if (process.env.NODE_ENV === 'test') {
    return next();
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = attempts.get(ip);

  if (!entry || entry.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return next();
  }

  entry.count++;
  if (entry.count > MAX_ATTEMPTS) {
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    return next(
      new AppError(
        'Too many login attempts. Try again later.',
        429,
        'RATE_LIMITED',
        {
          retryAfter,
        },
      ),
    );
  }

  next();
}

/** Reset all rate limit entries — useful in tests */
export function resetLoginRateLimit(): void {
  attempts.clear();
}
