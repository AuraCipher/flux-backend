import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, emailVerifications } from '../../../src/db/schema/index.js';
import { eq, and, sql } from 'drizzle-orm';
import type { Express } from 'express';

let app: Express;

beforeAll(async () => {
  app = createApp();
});

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE users, sessions, email_verifications CASCADE`,
  );
});

async function createUnverifiedUser(email = 'unverified@flux.test') {
  const [user] = await db
    .insert(users)
    .values({
      email,
      username: `user-${Date.now()}`,
      passwordHash: '$2b$12$mockhash',
      isVerified: false,
    })
    .returning();

  const token = `original-token-${Date.now()}`;
  await db.insert(emailVerifications).values({
    userId: user.id,
    token,
    expiresAt: new Date(Date.now() + 86400000),
  });

  return user;
}

describe('POST /auth/resend-verification', () => {
  it('should return generic success for existing unverified user', async () => {
    const user = await createUnverifiedUser();

    const res = await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: user.email });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toContain(
      'verification email has been sent',
    );
  });

  it('should create new token and invalidate old ones', async () => {
    const user = await createUnverifiedUser();

    await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: user.email });

    // Old tokens should be invalidated — only 1 unused token remains
    const oldTokens = await db
      .select()
      .from(emailVerifications)
      .where(
        and(
          eq(emailVerifications.userId, user.id),
          eq(emailVerifications.isUsed, false),
        ),
      );

    expect(oldTokens.length).toBe(1);
  });

  it('should return same response for non-existent email', async () => {
    const res = await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: 'doesnotexist@flux.test' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toContain(
      'verification email has been sent',
    );
  });

  it('should return same response for already verified user', async () => {
    const [user] = await db
      .insert(users)
      .values({
        email: 'verified@flux.test',
        username: 'verified-user',
        passwordHash: '$2b$12$mockhash',
        isVerified: true,
      })
      .returning();

    const res = await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: user.email });

    expect(res.status).toBe(200);
    expect(res.body.data.message).toContain(
      'verification email has been sent',
    );
  });

  it('should create only one new token per resend', async () => {
    const user = await createUnverifiedUser();

    // Resend twice
    await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: user.email });

    await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: user.email });

    // Should have exactly 1 unused token (the latest one)
    const unusedTokens = await db
      .select()
      .from(emailVerifications)
      .where(
        and(
          eq(emailVerifications.userId, user.id),
          eq(emailVerifications.isUsed, false),
        ),
      );

    expect(unusedTokens.length).toBe(1);
  });

  it('should return 400 for invalid email format', async () => {
    const res = await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should apply artificial delay for non-existing email to prevent timing attacks', async () => {
    // Non-existing email: should have artificial 200ms delay
    const start1 = Date.now();
    const res1 = await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: 'existing@flux.test' });
    const time1 = Date.now() - start1;

    expect(res1.status).toBe(200);
    expect(time1).toBeGreaterThanOrEqual(150);
  });

  // Rate limit test must be LAST — it exhausts the 20/15min window
  it('should be rate limited (20/15min)', async () => {
    const user = await createUnverifiedUser('ratelimit@flux.test');

    // Send enough requests to trigger rate limiting (20 max per window)
    for (let i = 0; i < 25; i++) {
      await supertest(app)
        .post('/auth/resend-verification')
        .send({ email: user.email });
    }

    // Verify the rate limiter is blocking
    const res = await supertest(app)
      .post('/auth/resend-verification')
      .send({ email: user.email });

    expect(res.status).toBe(429);
  });
});
