import { describe, it, expect, beforeAll } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../src/index.js';
import type { Express } from 'express';

let app: Express;

beforeAll(() => {
  app = createApp();
});

describe('Security Headers', () => {
  it('should include Content-Security-Policy header', async () => {
    const res = await supertest(app).get('/health');
    const csp = res.headers['content-security-policy'] as string;
    expect(csp).toBeDefined();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('should include X-Content-Type-Options: nosniff', async () => {
    const res = await supertest(app).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('should include X-Frame-Options: DENY', async () => {
    const res = await supertest(app).get('/health');
    expect(res.headers['x-frame-options']).toBe('DENY');
  });

  it('should not include X-Powered-By header', async () => {
    const res = await supertest(app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('should include Referrer-Policy: strict-origin-when-cross-origin', async () => {
    const res = await supertest(app).get('/health');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });
});

describe('CORS', () => {
  it('should allow all origins in development/test mode', async () => {
    const res = await supertest(app)
      .options('/health')
      .set('Origin', 'https://evil.com')
      .set('Access-Control-Request-Method', 'GET');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });
});

describe('Body Size Limit', () => {
  it('should reject oversized request body', async () => {
    const res = await supertest(app)
      .post('/auth/login')
      .send({ data: 'x'.repeat(200_000) })
      .set('Content-Type', 'application/json');
    expect(res.status).toBe(413);
    expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('Non-existent Routes', () => {
  it('should return 404 with NOT_FOUND code', async () => {
    const res = await supertest(app).get('/nonexistent-route');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});

describe('Global Rate Limiter', () => {
  it('should add RateLimit headers to non-health responses', async () => {
    const res = await supertest(app).get('/auth/nonexistent-test');
    expect(res.headers['ratelimit-limit']).toBeDefined();
  });

  it('should not rate limit health checks', async () => {
    for (let i = 0; i < 15; i++) {
      const res = await supertest(app).get('/health');
      expect(res.status).toBe(200);
    }
  });
});
