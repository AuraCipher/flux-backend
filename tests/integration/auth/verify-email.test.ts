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
  await db.execute(
    sql`TRUNCATE users, sessions, email_verifications CASCADE`,
  );
});

async function createUnverifiedUser() {
  const [user] = await db
    .insert(users)
    .values({
      email: 'unverified@flux.test',
      username: 'unverified',
      passwordHash,
      isVerified: false,
    })
    .returning();

  const token = 'test-verify-token-123';
  await db.insert(emailVerifications).values({
    userId: user.id,
    token,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  return { user, token };
}

describe('POST /auth/verify-email', () => {
  it('should verify email with valid token', async () => {
    const { user, token } = await createUnverifiedUser();
    expect(user.isVerified).toBe(false);

    const res = await supertest(app)
      .post('/auth/verify-email')
      .send({ token, password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Check user is now verified
    const [verified] = await db
      .select({ isVerified: users.isVerified })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    expect(verified.isVerified).toBe(true);
  });

  it('should reject already-used token', async () => {
    const { token } = await createUnverifiedUser();

    // First use — succeeds
    await supertest(app)
      .post('/auth/verify-email')
      .send({ token, password: TEST_PASSWORD });

    // Second use — fails
    const res = await supertest(app)
      .post('/auth/verify-email')
      .send({ token, password: TEST_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('TOKEN_USED');
  });

  it('should reject expired token', async () => {
    const { user } = await createUnverifiedUser();

    // Insert an expired token
    const expiredToken = 'expired-token-123';
    await db.insert(emailVerifications).values({
      userId: user.id,
      token: expiredToken,
      expiresAt: new Date(Date.now() - 1000), // Already expired
    });

    const res = await supertest(app)
      .post('/auth/verify-email')
      .send({ token: expiredToken, password: TEST_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('TOKEN_EXPIRED');
  });

  it('should reject non-existent token', async () => {
    const res = await supertest(app)
      .post('/auth/verify-email')
      .send({ token: 'non-existent-token', password: TEST_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_TOKEN');
  });

  it('should reject empty token', async () => {
    const res = await supertest(app)
      .post('/auth/verify-email')
      .send({ token: '' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should verify user only once', async () => {
    const { user, token } = await createUnverifiedUser();

    // Verify
    await supertest(app)
      .post('/auth/verify-email')
      .send({ token, password: TEST_PASSWORD });

    // Check DB — user is verified
    const [verifiedUser] = await db
      .select({
        isVerified: users.isVerified,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    expect(verifiedUser.isVerified).toBe(true);
  });

  it('should verify with correct password', async () => {
    const { token } = await createUnverifiedUser();

    const res = await supertest(app)
      .post('/auth/verify-email')
      .send({ token, password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('should reject verify with wrong password', async () => {
    const { token } = await createUnverifiedUser();

    const res = await supertest(app)
      .post('/auth/verify-email')
      .send({ token, password: 'WrongPassword1!' });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('INVALID_PASSWORD');
  });

  it('should reject missing password (password is required)', async () => {
    const { token } = await createUnverifiedUser();

    const res = await supertest(app)
      .post('/auth/verify-email')
      .send({ token });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
