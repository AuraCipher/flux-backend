import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import crypto from 'crypto';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, passwordResets } from '../../../src/db/schema/index.js';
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

describe('POST /auth/forgot-password', () => {
  it('should return success message for existing user', async () => {
    await createUser('alice@flux.test');

    const res = await supertest(app)
      .post('/auth/forgot-password')
      .send({ email: 'alice@flux.test' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toContain(
      'If an account with that email exists',
    );
  });

  it('should create a password_reset row with SHA-256 hash', async () => {
    const user = await createUser('hashcheck@flux.test');

    await supertest(app)
      .post('/auth/forgot-password')
      .send({ email: 'hashcheck@flux.test' });

    // Query the password_resets table
    const resetRows = await db
      .select()
      .from(passwordResets)
      .where(eq(passwordResets.email, user.email));

    expect(resetRows.length).toBe(1);
    const reset = resetRows[0];

    // Should be a 64-char hex string (SHA-256)
    expect(reset.token).toMatch(/^[0-9a-f]{64}$/);
    expect(reset.isUsed).toBe(false);
    expect(new Date(reset.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('should return same message for non-existent email (no enumeration)', async () => {
    const res = await supertest(app)
      .post('/auth/forgot-password')
      .send({ email: 'nobody@flux.test' });

    expect(res.status).toBe(200);
    expect(res.body.data.message).toContain(
      'If an account with that email exists',
    );
  });

  it('should return 400 for invalid email format', async () => {
    const res = await supertest(app)
      .post('/auth/forgot-password')
      .send({ email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for missing email', async () => {
    const res = await supertest(app)
      .post('/auth/forgot-password')
      .send({});

    expect(res.status).toBe(400);
  });

  it('should not create password_reset row for non-existent email', async () => {
    await supertest(app)
      .post('/auth/forgot-password')
      .send({ email: 'ghost@flux.test' });

    const rows = await db.select().from(passwordResets);
    expect(rows.length).toBe(0);
  });

  it('should rate limit after 4 requests for same email', async () => {
    const user = await createUser('ratelimit-email@flux.test');

    let gotRateLimited = false;
    for (let i = 0; i < 10; i++) {
      const res = await supertest(app)
        .post('/auth/forgot-password')
        .send({ email: user.email });

      if (res.status === 429) {
        expect(res.body.code).toBe('RATE_LIMITED');
        gotRateLimited = true;
        break;
      }
      expect(res.status).toBe(200);
    }

    expect(gotRateLimited).toBe(true);
  });

  it('should rate limit after 11 requests from same IP', async () => {
    let gotRateLimited = false;
    for (let i = 0; i < 15; i++) {
      // Use random non-existent emails to not hit per-email limit
      const res = await supertest(app)
        .post('/auth/forgot-password')
        .send({ email: `random${i}_${Date.now()}@flux.test` });

      if (res.status === 429) {
        expect(res.body.code).toBe('RATE_LIMITED');
        gotRateLimited = true;
        break;
      }
      expect(res.status).toBe(200);
    }

    expect(gotRateLimited).toBe(true);
  });
});
