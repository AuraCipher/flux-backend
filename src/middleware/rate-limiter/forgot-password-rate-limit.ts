import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../types/errors.js';

interface RateEntry {
  count: number;
  resetAt: number;
}

const emailMap = new Map<string, RateEntry>();
const ipMap = new Map<string, RateEntry>();

const EMAIL_WINDOW_MS = 15 * 60_000;
const EMAIL_MAX = 3;
const IP_WINDOW_MS = 15 * 60_000;
const IP_MAX = 10;

// Cleanup stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of emailMap) if (v.resetAt <= now) emailMap.delete(k);
  for (const [k, v] of ipMap) if (v.resetAt <= now) ipMap.delete(k);
}, 300_000);

function checkAndIncrement(
  map: Map<string, RateEntry>,
  key: string,
  max: number,
  windowMs: number,
): void {
  const now = Date.now();
  const entry = map.get(key);

  if (!entry || entry.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  entry.count++;
  if (entry.count > max) {
    throw new AppError('Too many requests. Try again later.', 429, 'RATE_LIMITED');
  }
}

export function forgotPasswordRateLimit(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  try {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    checkAndIncrement(ipMap, `ip:${ip}`, IP_MAX, IP_WINDOW_MS);

    if (req.body?.email) {
      const normalizedEmail = (req.body.email as string).toLowerCase().trim();
      checkAndIncrement(emailMap, `email:${normalizedEmail}`, EMAIL_MAX, EMAIL_WINDOW_MS);
    }

    next();
  } catch (err) {
    next(err);
  }
}
