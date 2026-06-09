import { vi, describe, it, expect, beforeAll } from 'vitest';
import supertest from 'supertest';

// Mock security config with low rate limit for testing
vi.mock('../../src/config/security.js', () => ({
  securityConfig: {
    rateLimitWindowMs: 60000,
    rateLimitMax: 5,
    maxBodySize: '100kb',
    maxJsonDepth: 10,
    corsOrigins: ['http://localhost:3000', 'http://localhost:8080'],
    corsMaxAge: 600,
    hstsMaxAge: 31536000,
    hstsIncludeSubDomains: true,
    hstsPreload: true,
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
    },
    auditLogEnabled: false,
  },
}));

import { createApp } from '../../src/index.js';
import type { Express } from 'express';

let app: Express;

beforeAll(() => {
  app = createApp();
});

describe('Global Rate Limiter', () => {
  it('should return 429 after exceeding request threshold', async () => {
    const results: supertest.Response[] = [];

    for (let i = 0; i < 7; i++) {
      const res = await supertest(app)
        .get('/auth/nonexistent-rate-limit-test')
        .buffer(true);
      results.push(res);
    }

    const rateLimited = results.find((r) => r.status === 429);
    expect(rateLimited).toBeDefined();
    expect(rateLimited!.body.code).toBe('GLOBAL_RATE_LIMITED');
  });

  it('should not rate limit health checks regardless of count', async () => {
    for (let i = 0; i < 15; i++) {
      const res = await supertest(app).get('/health');
      expect(res.status).toBe(200);
    }
  });
});
