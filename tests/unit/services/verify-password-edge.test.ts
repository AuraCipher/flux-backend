import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, emailVerifications } from '../../../src/db/schema/index.js';
import { eq, sql } from 'drizzle-orm';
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

async function createUnverifiedUser() {
  const [user] = await db.insert(users).values({
    email: 'unverified@flux.test', username: 'unverified', passwordHash, isVerified: false,
  }).returning();
  const token = 'edge-test-token-64-chars-123456789012345678901234567890123456789';
  await db.insert(emailVerifications).values({
    userId: user.id, token, expiresAt: new Date(Date.now() + 86400000),
  });
  return { user, token };
}

describe('Verify-email with password — edge cases', () => {
  it('should verify with correct password', async () => {
    const { token } = await createUnverifiedUser();
    const res = await supertest(app).post('/auth/verify-email').send({ token, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('should reject wrong password', async () => {
    const { token } = await createUnverifiedUser();
    const res = await supertest(app).post('/auth/verify-email').send({ token, password: 'WrongPassword1!' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('INVALID_PASSWORD');
  });

  it('should reject verify with correct password but expired token', async () => {
    const [user] = await db.insert(users).values({
      email: 'expired@flux.test', username: 'expireduser', passwordHash, isVerified: false,
    }).returning();
    const token = 'expired-token-ccccc';
    await db.insert(emailVerifications).values({
      userId: user.id, token, expiresAt: new Date(Date.now() - 1000),
    });
    const res = await supertest(app).post('/auth/verify-email').send({ token, password: TEST_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('TOKEN_EXPIRED');
  });

  it('should reject verify with correct password but used token', async () => {
    const { token } = await createUnverifiedUser();
    await supertest(app).post('/auth/verify-email').send({ token, password: TEST_PASSWORD });
    const res = await supertest(app).post('/auth/verify-email').send({ token, password: TEST_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('TOKEN_USED');
  });

  it('should reject verify with special chars in wrong password', async () => {
    const { token } = await createUnverifiedUser();
    const res = await supertest(app).post('/auth/verify-email').send({
      token, password: '<script>alert(1)</script>',
    });
    expect(res.status).toBe(403);
  });

  it('should reject missing password (password is required)', async () => {
    const { token } = await createUnverifiedUser();
    const res = await supertest(app).post('/auth/verify-email').send({ token });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
