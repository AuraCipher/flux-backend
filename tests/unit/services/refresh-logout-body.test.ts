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

function extractRefreshToken(res: supertest.Response): string {
  const cookies = res.headers['set-cookie'];
  const c = Array.isArray(cookies) ? cookies.find((s: string) => s.startsWith('refreshToken=')) : cookies;
  return c?.split(';')[0].replace('refreshToken=', '') ?? '';
}

async function createAndLogin() {
  const [user] = await db.insert(users).values({
    email: 'test@flux.test', username: 'testuser', passwordHash, isVerified: true,
  }).returning();

  const loginRes = await supertest(app)
    .post('/auth/login').send({ login: 'test@flux.test', password: TEST_PASSWORD });

  const refreshToken = extractRefreshToken(loginRes);
  return { user, refreshToken, accessToken: loginRes.body.data.accessToken };
}

describe('Refresh with body token — edge cases', () => {
  it('should accept refresh token from body', async () => {
    const { refreshToken } = await createAndLogin();
    const res = await supertest(app).post('/auth/refresh').send({ refreshToken });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTruthy();
  });

  it('should reject empty body token', async () => {
    const res = await supertest(app).post('/auth/refresh').send({});
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('NO_REFRESH_TOKEN');
  });

  it('should reject invalid body token', async () => {
    const res = await supertest(app).post('/auth/refresh').send({ refreshToken: 'garbage' });
    expect(res.status).toBe(401);
  });

  it('should reject null body token', async () => {
    const res = await supertest(app).post('/auth/refresh').send({ refreshToken: null });
    expect(res.status).toBe(401);
  });
});

describe('Logout with body token — edge cases', () => {
  it('should accept logout token from body', async () => {
    const { refreshToken } = await createAndLogin();
    const res = await supertest(app).post('/auth/logout').send({ refreshToken });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('should reject refresh after logout via body', async () => {
    const { refreshToken } = await createAndLogin();
    await supertest(app).post('/auth/logout').send({ refreshToken });
    const res = await supertest(app).post('/auth/refresh').send({ refreshToken });
    expect(res.status).toBe(401);
  });

  it('should handle logout with invalid body token gracefully', async () => {
    const res = await supertest(app).post('/auth/logout').send({ refreshToken: 'garbage' });
    expect(res.status).toBe(200); // idempotent
  });

  it('should handle empty logout body gracefully', async () => {
    const res = await supertest(app).post('/auth/logout').send({});
    expect(res.status).toBe(200); // idempotent
  });
});
