import rateLimit from 'express-rate-limit';
import { securityConfig } from '../../config/security.js';

export const globalRateLimit = rateLimit({
  windowMs: securityConfig.rateLimitWindowMs,
  max: securityConfig.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests. Please try again later.',
    code: 'GLOBAL_RATE_LIMITED',
  },
  skip: (req) => {
    return req.path === '/health';
  },
});
