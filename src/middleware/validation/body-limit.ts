import { Request, Response, NextFunction } from 'express';
import { securityConfig } from '../../config/security.js';
import { AppError } from '../../types/errors.js';

export function bodyLimit(req: Request, _res: Response, next: NextFunction) {
  const contentLength = parseInt(req.headers['content-length'] || '0', 10);
  const maxBytes = parseSizeToBytes(securityConfig.maxBodySize);

  if (contentLength > maxBytes) {
    return next(
      new AppError(
        `Request body too large. Maximum size is ${securityConfig.maxBodySize}.`,
        413,
        'PAYLOAD_TOO_LARGE',
      ),
    );
  }

  next();
}

function parseSizeToBytes(size: string): number {
  const match = size.match(/^(\d+)(kb|mb|b)?$/i);
  if (!match) return 102_400; // Default 100KB
  const value = parseInt(match[1]!, 10);
  const unit = (match[2] || 'b').toLowerCase();
  switch (unit) {
    case 'mb':
      return value * 1024 * 1024;
    case 'kb':
      return value * 1024;
    default:
      return value;
  }
}
