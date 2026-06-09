import { describe, it, expect } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import { authenticate, optionalAuth } from '../../src/middleware/auth/index.js';
import { CryptoService } from '../../src/services/crypto.service.js';

const crypto = new CryptoService();

function createAuthTestApp() {
  const app = express();
  app.get('/protected', authenticate, (req, res) => {
    res.json({ userId: req.user?.userId });
  });
  app.get('/optional', optionalAuth, (req, res) => {
    res.json({ userId: req.user?.userId ?? null });
  });
  return app;
}

describe('authenticate middleware', () => {
  it('returns 401 without auth header', async () => {
    const res = await supertest(createAuthTestApp()).get('/protected');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('TOKEN_MISSING');
  });

  it('returns 401 with invalid token', async () => {
    const res = await supertest(createAuthTestApp())
      .get('/protected')
      .set('Authorization', 'Bearer invalid-token');
    expect(res.status).toBe(401);
  });

  it('passes through with valid token', async () => {
    const token = crypto.generateAccessToken({ userId: 'test-user-id' });
    const res = await supertest(createAuthTestApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.userId).toBe('test-user-id');
  });
});

describe('optionalAuth middleware', () => {
  it('passes without token', async () => {
    const res = await supertest(createAuthTestApp()).get('/optional');
    expect(res.status).toBe(200);
    expect(res.body.userId).toBeNull();
  });

  it('sets user with valid token', async () => {
    const token = crypto.generateAccessToken({ userId: 'test-user-id' });
    const res = await supertest(createAuthTestApp())
      .get('/optional')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.userId).toBe('test-user-id');
  });
});
