import { Request, Response, NextFunction } from 'express';
import { cryptoService } from '../services/crypto.service.js';
import { JwtError } from '../types/auth.js';

export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res
      .status(401)
      .json({
        success: false,
        error: 'Missing or invalid authorization header',
        code: 'TOKEN_MISSING',
      });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = cryptoService.verifyAccessToken(token);
    req.user = payload;
    next();
  } catch (err) {
    if (err instanceof JwtError) {
      res
        .status(401)
        .json({ success: false, error: err.message, code: err.code });
      return;
    }
    res
      .status(401)
      .json({ success: false, error: 'Invalid token', code: 'TOKEN_INVALID' });
  }
}

export function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = cryptoService.verifyAccessToken(token);
    req.user = payload;
  } catch {
    // Silently ignore — optional auth
  }
  next();
}
