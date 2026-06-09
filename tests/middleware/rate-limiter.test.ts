import { describe, it, expect } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import { createRateLimiter } from '../../src/middleware/rate-limiter/index.js';

function createRateLimitApp() {
  const app = express();
  app.get('/test', createRateLimiter({ windowMs: 60 * 1000, max: 2 }), (req, res) => {
    res.json({ success: true });
  });
  return app;
}

describe('rate limiter middleware', () => {
  it('allows requests within limit', async () => {
    const app = createRateLimitApp();
    const res1 = await supertest(app).get('/test');
    expect(res1.status).toBe(200);
    const res2 = await supertest(app).get('/test');
    expect(res2.status).toBe(200);
  });

  it('blocks requests exceeding limit', async () => {
    const app = createRateLimitApp();
    await supertest(app).get('/test');
    await supertest(app).get('/test');
    const res = await supertest(app).get('/test');
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMITED');
  });
});
