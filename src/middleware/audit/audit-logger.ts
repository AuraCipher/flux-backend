import { Request, Response, NextFunction } from 'express';
import { logger } from '../../lib/logger.js';

const auditLog = logger.child({ module: 'audit' });

export type AuditEventType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILURE'
  | 'LOGOUT'
  | 'TOKEN_REFRESH'
  | 'PASSWORD_CHANGE'
  | 'ACCOUNT_DELETE'
  | 'ACCOUNT_RECOVER'
  | 'PROFILE_UPDATE'
  | 'SIGNUP'
  | 'EMAIL_VERIFICATION'
  | 'FORGOT_PASSWORD'
  | 'RESET_PASSWORD'
  | 'RATE_LIMITED'
  | 'FAILED_AUTH';

export interface AuditEvent {
  eventType: AuditEventType;
  userId?: string;
  ip: string;
  userAgent: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export function recordAuditEvent(event: AuditEvent): void {
  auditLog.info(
    {
      auditEvent: event.eventType,
      userId: event.userId,
      ip: event.ip,
      userAgent: event.userAgent,
      metadata: event.metadata,
    },
    `Audit: ${event.eventType}`,
  );
}

// Route pattern → event type mapping for auth endpoints
const AUTH_ROUTE_PATTERNS: Array<{
  method: string;
  path: string;
  successEvent: AuditEventType;
  failureEvent?: AuditEventType;
}> = [
  { method: 'POST', path: '/auth/login', successEvent: 'LOGIN_SUCCESS', failureEvent: 'LOGIN_FAILURE' },
  { method: 'POST', path: '/auth/logout', successEvent: 'LOGOUT' },
  { method: 'POST', path: '/auth/refresh', successEvent: 'TOKEN_REFRESH' },
  { method: 'POST', path: '/auth/signup', successEvent: 'SIGNUP' },
  { method: 'POST', path: '/auth/verify-email', successEvent: 'EMAIL_VERIFICATION' },
  { method: 'POST', path: '/auth/resend-verification', successEvent: 'EMAIL_VERIFICATION' },
  { method: 'POST', path: '/auth/forgot-password', successEvent: 'FORGOT_PASSWORD' },
  { method: 'POST', path: '/auth/reset-password', successEvent: 'RESET_PASSWORD' },
  { method: 'POST', path: '/auth/change-password', successEvent: 'PASSWORD_CHANGE' },
  { method: 'POST', path: '/auth/recover', successEvent: 'ACCOUNT_RECOVER' },
  { method: 'PUT', path: '/auth/profile', successEvent: 'PROFILE_UPDATE' },
  { method: 'DELETE', path: '/auth/profile', successEvent: 'ACCOUNT_DELETE' },
];

function findAuthEvent(
  req: Request,
  res: Response,
): AuditEventType | null {
  const path = req.path;
  const method = req.method;
  const status = res.statusCode;

  const match = AUTH_ROUTE_PATTERNS.find(
    (p) => p.method === method && path.startsWith(p.path),
  );
  if (!match) return null;

  if (status >= 200 && status < 300) return match.successEvent;
  // 429 = blocked by a rate limiter, the handler never ran — this is NOT a
  // login failure (wrong password); log it distinctly so the terminal shows
  // "blocked" instead of a stream of LOGIN_FAILURE during a lockout.
  if (status === 429) return 'RATE_LIMITED';
  if (match.failureEvent && status >= 400 && status < 500)
    return match.failureEvent;
  if (!match.failureEvent && status >= 400 && status < 500)
    return 'FAILED_AUTH';

  return null;
}

/**
 * Response interceptor middleware.
 * Monitors auth route responses and records audit events automatically.
 */
export function auditLoggerMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.on('finish', () => {
    const eventType = findAuthEvent(req, res);
    if (!eventType) return;

    recordAuditEvent({
      eventType,
      userId: (req as any).user?.userId,
      ip: req.ip || req.socket.remoteAddress || 'unknown',
      userAgent: req.headers['user-agent'] || 'unknown',
      timestamp: new Date().toISOString(),
      metadata:
        eventType === 'LOGIN_FAILURE'
          ? { method: req.body?.login?.includes('@') ? 'email' : 'username' }
          : undefined,
    });
  });
  next();
}
