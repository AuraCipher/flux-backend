import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users } from '../../../src/db/schema/index.js';
import { sql } from 'drizzle-orm';
import { cryptoService } from '../../../src/services/crypto.service.js';
import type { Express } from 'express';

let app: Express;
let passwordHash: string;
const TEST_PASSWORD = 'Password123!';

beforeAll(async () => {
  app = createApp();
  passwordHash = await cryptoService.hashPassword(TEST_PASSWORD);
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE users, sessions, email_verifications CASCADE`);
});

async function createVerifiedUser(
  overrides: Partial<typeof users.$inferInsert> = {},
) {
  const [user] = await db
    .insert(users)
    .values({
      email: 'verified@flux.test',
      username: 'verifieduser',
      passwordHash,
      isVerified: true,
      ...overrides,
    })
    .returning();
  return user;
}

function extractRefreshCookie(res: supertest.Response): string {
  const cookies = res.headers['set-cookie'];
  const cookieStr = Array.isArray(cookies)
    ? cookies.find((c: string) => c.startsWith('refreshToken='))
    : cookies;
  return cookieStr?.split(';')[0] ?? '';
}

async function createUnverifiedUser() {
  const [user] = await db
    .insert(users)
    .values({
      email: 'unverified@flux.test',
      username: 'unverifieduser',
      passwordHash,
      isVerified: false,
    })
    .returning();
  return user;
}

describe('POST /auth/login', () => {
  it('should login successfully with email', async () => {
    await createVerifiedUser();

    const res = await supertest(app)
      .post('/auth/login')
      .send({ login: 'verified@flux.test', password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.user.email).toBe('verified@flux.test');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    // Should set httpOnly refresh cookie
    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies.some((c: string) => c.startsWith('refreshToken='))).toBe(
      true,
    );
    expect(cookies.some((c: string) => c.includes('HttpOnly'))).toBe(true);
    expect(cookies.some((c: string) => c.includes('SameSite=Strict'))).toBe(
      true,
    );
  });

  it('should login successfully with username', async () => {
    await createVerifiedUser();

    const res = await supertest(app)
      .post('/auth/login')
      .send({ login: 'verifieduser', password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.user.username).toBe('verifieduser');
  });

  it('should return 401 for wrong password', async () => {
    await createVerifiedUser();

    const res = await supertest(app)
      .post('/auth/login')
      .send({ login: 'verified@flux.test', password: 'WrongPassword123!' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('should return 401 for non-existent user (same message)', async () => {
    const res = await supertest(app)
      .post('/auth/login')
      .send({ login: 'nobody@flux.test', password: TEST_PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.error).toBe('Invalid credentials');
  });

  it('should return 403 for unverified user', async () => {
    await createUnverifiedUser();

    const res = await supertest(app)
      .post('/auth/login')
      .send({ login: 'unverified@flux.test', password: TEST_PASSWORD });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('VERIFICATION_REQUIRED');
  });

  it('should return 400 for missing fields', async () => {
    const res = await supertest(app).post('/auth/login').send({});

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /auth/refresh', () => {
  it('should return a new access token from valid cookie', async () => {
    await createVerifiedUser();

    // Login and extract the refresh cookie manually
    const loginRes = await supertest(app)
      .post('/auth/login')
      .send({ login: 'verified@flux.test', password: TEST_PASSWORD });

    const firstAccessToken = loginRes.body.data.accessToken;
    expect(firstAccessToken).toBeTruthy();

    const refreshCookie = extractRefreshCookie(loginRes);
    expect(refreshCookie).toContain('refreshToken=');

    // Use the cookie for a refresh
    const refreshRes = await supertest(app)
      .post('/auth/refresh')
      .set('Cookie', refreshCookie);

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(refreshRes.body.data.accessToken).toBeTruthy();
  });

  it('should reject revoked token after rotation', async () => {
    await createVerifiedUser();

    // Login and capture refresh cookie
    const loginRes = await supertest(app)
      .post('/auth/login')
      .send({ login: 'verified@flux.test', password: TEST_PASSWORD });

    const refreshCookie = extractRefreshCookie(loginRes);

    // First refresh should succeed
    const refreshRes1 = await supertest(app)
      .post('/auth/refresh')
      .set('Cookie', refreshCookie);

    expect(refreshRes1.status).toBe(200);

    // Try the same old cookie again — should be revoked
    const refreshRes2 = await supertest(app)
      .post('/auth/refresh')
      .set('Cookie', refreshCookie);

    expect(refreshRes2.status).toBe(401);
    expect(refreshRes2.body.code).toBe('UNAUTHORIZED');
  });

  it('should return 401 without a cookie', async () => {
    const res = await supertest(app).post('/auth/refresh');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('NO_REFRESH_TOKEN');
  });

  it('should return 401 with invalid token', async () => {
    const res = await supertest(app)
      .post('/auth/refresh')
      .set('Cookie', 'refreshToken=garbage-invalid-token');

    expect(res.status).toBe(401);
  });

  it('should accept refresh token from request body', async () => {
    await createVerifiedUser();

    const loginRes = await supertest(app)
      .post('/auth/login')
      .send({ login: 'verified@flux.test', password: TEST_PASSWORD });

    // Extract refresh token from Set-Cookie header
    const rawCookie = extractRefreshCookie(loginRes);
    const refreshToken = rawCookie.replace('refreshToken=', '');

    // Send token in body instead of cookie
    const res = await supertest(app)
      .post('/auth/refresh')
      .send({ refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
  });

  it('should accept logout token from request body', async () => {
    await createVerifiedUser();

    const loginRes = await supertest(app)
      .post('/auth/login')
      .send({ login: 'verified@flux.test', password: TEST_PASSWORD });

    const rawCookie = extractRefreshCookie(loginRes);
    const refreshToken = rawCookie.replace('refreshToken=', '');

    // Logout with body token
    const logoutRes = await supertest(app)
      .post('/auth/logout')
      .send({ refreshToken });

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);

    // Refresh with same token should now fail
    const refreshRes = await supertest(app)
      .post('/auth/refresh')
      .send({ refreshToken });

    expect(refreshRes.status).toBe(401);
  });
});

describe('POST /auth/logout', () => {
  it('should clear cookie and revoke session', async () => {
    await createVerifiedUser();

    const loginRes = await supertest(app)
      .post('/auth/login')
      .send({ login: 'verified@flux.test', password: TEST_PASSWORD });

    const refreshCookie = extractRefreshCookie(loginRes);

    const logoutRes = await supertest(app)
      .post('/auth/logout')
      .set('Cookie', refreshCookie);

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);

    // Refresh should now fail (session revoked)
    const refreshRes = await supertest(app)
      .post('/auth/refresh')
      .set('Cookie', refreshCookie);
    expect(refreshRes.status).toBe(401);
  });

  it('should be idempotent without a cookie', async () => {
    const res = await supertest(app).post('/auth/logout');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

describe('Rate limiting on login', () => {
  // loginRateLimit is intentionally skipped in NODE_ENV=test to avoid slowing down
  // the test suite. This test only makes sense in a staging/production environment.
  it.skip('should eventually block after too many failed attempts', async () => {
    let gotRateLimited = false;

    // Send enough requests to trigger rate limiting
    for (let i = 0; i < 20; i++) {
      const res = await supertest(app)
        .post('/auth/login')
        .send({ login: 'anyone@flux.test', password: 'wrong' });

      if (res.status === 429) {
        expect(res.body.code).toBe('RATE_LIMITED');
        expect(res.body.details?.retryAfter).toBeDefined();
        gotRateLimited = true;
        break;
      }
      expect(res.status).toBe(401); // Normal failure before rate limiting
    }

    expect(gotRateLimited).toBe(true);
  });
});
