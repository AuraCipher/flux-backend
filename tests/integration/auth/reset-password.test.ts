import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import crypto from 'crypto';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, sessions, passwordResets } from '../../../src/db/schema/index.js';
import { eq, sql } from 'drizzle-orm';
import { cryptoService } from '../../../src/services/crypto.service.js';
import type { Express } from 'express';

let app: Express;
let passwordHash: string;
const TEST_PASSWORD = 'Password123!';
const NEW_PASSWORD = 'NewPassword456!';

beforeAll(async () => {
  app = createApp();
  passwordHash = await cryptoService.hashPassword(TEST_PASSWORD);
});

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE users, sessions, email_verifications, password_resets CASCADE`,
  );
});

async function createUser(email = 'user@flux.test') {
  const [user] = await db
    .insert(users)
    .values({
      email,
      username: `user_${Date.now()}`,
      passwordHash,
      isVerified: true,
    })
    .returning();
  return user;
}

async function createResetToken(email: string, isExpired = false, isUsed = false) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = isExpired
    ? new Date(Date.now() - 1000)
    : new Date(Date.now() + 15 * 60 * 1000);

  await db.insert(passwordResets).values({
    email,
    token: tokenHash,
    expiresAt,
    isUsed,
  });

  return rawToken;
}

describe('POST /auth/reset-password', () => {
  it('should reset password with valid token', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email);

    const res = await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toContain('Password has been reset');

    // Verify password was actually changed
    const [updatedUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id));
    const isMatch = await cryptoService.verifyPassword(
      NEW_PASSWORD,
      updatedUser.passwordHash,
    );
    expect(isMatch).toBe(true);
  });

  it('should mark token as used after reset', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email);

    await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const [reset] = await db
      .select()
      .from(passwordResets)
      .where(eq(passwordResets.token, tokenHash));

    expect(reset.isUsed).toBe(true);
  });

  it('should revoke all active sessions after password reset', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email);

    // Create an active session
    await db.insert(sessions).values({
      userId: user.id,
      refreshToken: 'test-token-' + Date.now(),
      isRevoked: false,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });

    const sessionRows = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, user.id));

    expect(sessionRows.length).toBe(1);
    expect(sessionRows[0].isRevoked).toBe(true);
  });

  it('should return 400 for invalid token', async () => {
    const res = await supertest(app)
      .post('/auth/reset-password')
      .send({
        token: 'a'.repeat(64),
        password: NEW_PASSWORD,
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('TOKEN_EXPIRED');
  });

  it('should return 400 for expired token', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email, true);

    const res = await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('TOKEN_EXPIRED');
  });

  it('should return 400 for reused token (breach detection)', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email);
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    // First use succeeds
    await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });

    // Second use fails
    const res2 = await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });

    expect(res2.status).toBe(400);
    expect(res2.body.code).toBe('TOKEN_EXPIRED');

    // Verify the token is marked as used
    const [reset] = await db
      .select()
      .from(passwordResets)
      .where(eq(passwordResets.token, tokenHash));
    expect(reset.isUsed).toBe(true);
  });

  it('should invalidate all pending reset tokens on breach detection', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email);

    // Create another pending token for same email
    const rawToken2 = await createResetToken(user.email);

    // Use the first token successfully
    await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });

    // Try to reuse the first token — triggers breach detection
    const resReuse = await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });
    expect(resReuse.status).toBe(400);
    expect(resReuse.body.code).toBe('TOKEN_EXPIRED');

    // The second token should now also be invalid (invalidated by breach detection)
    const res2 = await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken2, password: NEW_PASSWORD });

    expect(res2.status).toBe(400);
    expect(res2.body.code).toBe('TOKEN_EXPIRED');
  });

  it('should return 400 for invalid token format', async () => {
    const res = await supertest(app)
      .post('/auth/reset-password')
      .send({
        token: 'short-token',
        password: NEW_PASSWORD,
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for password too short', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email);

    const res = await supertest(app)
      .post('/auth/reset-password')
      .send({
        token: rawToken,
        password: 'short',
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for missing fields', async () => {
    const res = await supertest(app)
      .post('/auth/reset-password')
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /auth/reset-password/validate', () => {
  it('should return valid=true for active token', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email);

    const res = await supertest(app)
      .get('/auth/reset-password/validate')
      .query({ token: rawToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.valid).toBe(true);
  });

  it('should return valid=false for used token', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email);

    // Use the token
    await supertest(app)
      .post('/auth/reset-password')
      .send({ token: rawToken, password: NEW_PASSWORD });

    // Validate should now return false
    const res = await supertest(app)
      .get('/auth/reset-password/validate')
      .query({ token: rawToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.valid).toBe(false);
  });

  it('should return valid=false for expired token', async () => {
    const user = await createUser();
    const rawToken = await createResetToken(user.email, true);

    const res = await supertest(app)
      .get('/auth/reset-password/validate')
      .query({ token: rawToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.valid).toBe(false);
  });

  it('should return valid=false for invalid token format', async () => {
    const res = await supertest(app)
      .get('/auth/reset-password/validate')
      .query({ token: 'not-a-valid-token' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.valid).toBe(false);
  });

  it('should return valid=false for non-existent token', async () => {
    const res = await supertest(app)
      .get('/auth/reset-password/validate')
      .query({
        token: 'abcd1234'.repeat(8), // 64 chars but not in DB
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.valid).toBe(false);
  });
});
