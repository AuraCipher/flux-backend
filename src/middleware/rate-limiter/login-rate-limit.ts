import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../types/errors.js';
import { logger } from '../../lib/logger.js';

const log = logger.child({ module: 'rate-limit' });

interface FailureEntry {
  count: number;
  windowStart: number;
  lockedUntil: number;
}

const failures = new Map<string, FailureEntry>();

const WINDOW_MS = 10 * 60_000; // 10-minute failure-counting window
const MAX_FAILURES = 8; // failed logins within the window trigger lockout
const LOCKOUT_MS = 5 * 60_000; // lockout duration once triggered

// Cleanup stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of failures) {
    if (entry.windowStart + WINDOW_MS <= now && entry.lockedUntil <= now) {
      failures.delete(key);
    }
  }
}, 300_000).unref();

/**
 * Normalize the client IP: strip the IPv4-mapped IPv6 prefix so the same
 * client always maps to one key (::ffff:192.168.0.103 === 192.168.0.103).
 */
function clientKey(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return raw.replace(/^::ffff:/, '');
}

/**
 * Login rate limit — counts FAILED logins only.
 *
 * The dio client (and every HTTP client) hits this endpoint repeatedly while
 * a user types their password; blocking on raw attempts would lock out
 * legitimate users. Blocking on failures stops brute force:
 *   - 8 failed logins within 10 minutes lock the source IP out for 5 minutes.
 *   - A successful login clears the IP's failure record.
 *   - Blocked requests return 429 RATE_LIMITED with retryAfter (seconds).
 */
export function loginRateLimit(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (process.env.NODE_ENV === 'test') {
    return next();
  }

  const key = clientKey(req);
  const now = Date.now();
  const entry = failures.get(key);

  if (entry && entry.lockedUntil > now) {
    const retryAfter = Math.ceil((entry.lockedUntil - now) / 1000);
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

  // Count the outcome once the response finishes: 401 = failure, 200 = reset.
  res.on('finish', () => {
    if (res.statusCode === 401) {
      const e = failures.get(key);
      if (!e || e.windowStart + WINDOW_MS <= now) {
        failures.set(key, { count: 1, windowStart: now, lockedUntil: 0 });
      } else {
        e.count++;
        if (e.count >= MAX_FAILURES) {
          e.lockedUntil = now + LOCKOUT_MS;
          log.warn(
            {
              ip: key,
              failures: e.count,
              lockoutSeconds: Math.round(LOCKOUT_MS / 1000),
            },
            'Login rate limit: IP locked out — subsequent logins from this IP will be blocked',
          );
        }
      }
    } else if (res.statusCode === 200) {
      failures.delete(key);
    }
  });

  next();
}

/** Reset all rate limit entries — useful in tests */
export function resetLoginRateLimit(): void {
  failures.clear();
}
