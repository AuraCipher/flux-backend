import env from './env.js';

export const securityConfig = {
  // Rate Limiting
  rateLimitWindowMs: parseInt(env.RATE_LIMIT_WINDOW_MS, 10),
  rateLimitMax: parseInt(env.RATE_LIMIT_MAX, 10),

  // Body Limits
  maxBodySize: env.MAX_BODY_SIZE,
  maxJsonDepth: 10,

  // CORS
  corsOrigins: env.CORS_ORIGINS
    ? env.CORS_ORIGINS.split(',').map((s) => s.trim())
    : ['http://localhost:3000', 'http://localhost:8080'],
  corsMaxAge: 600,

  // HSTS (production only)
  hstsMaxAge: 31536000,
  hstsIncludeSubDomains: true,
  hstsPreload: true,

  // CSP
  cspDirectives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'https:'],
    connectSrc: ["'self'"],
    fontSrc: ["'self'"],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
  } as Record<string, string[]>,

  // Audit
  auditLogEnabled: env.AUDIT_LOG_ENABLED !== 'false',
};
