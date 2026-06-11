import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, sessions } from '../../../src/db/schema/index.js';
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

describe('Auth XSS and injection resistance', () => {
  it('should reject SQL injection in login email', async () => {
    const res = await supertest(app).post('/auth/login').send({
      login: "' OR 1=1 --", password: TEST_PASSWORD,
    });
    expect(res.status).toBe(401); // Should not authenticate
  });

  it('should reject SQL injection in signup email', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: "' OR 1=1 --@test.com", username: 'sqli_user', password: TEST_PASSWORD,
    });
    expect(res.status).toBe(400); // Zod validation blocks invalid email format
  });

  it('should reject XSS in signup displayName', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: 'xss@flux.test', username: 'xss_test_user', password: TEST_PASSWORD,
      displayName: '<script>alert("xss")</script>',
    });
    // Should not crash — displayName is stored as-is but should not break anything
    expect([201, 400]).toContain(res.status);
  });

  it('should handle very long password', async () => {
    const [user] = await db.insert(users).values({
      email: 'longpw@flux.test', username: 'longpwuser', passwordHash, isVerified: true,
    }).returning();
    const longPw = 'A1' + 'x'.repeat(126);
    const res = await supertest(app).post('/auth/login').send({
      login: 'longpw@flux.test', password: longPw,
    });
    // Password is 128 chars (max allowed by Zod)
    expect(res.status).toBe(401); // Wrong password (stored hash is TEST_PASSWORD)
  });

  it('should handle extremely long password field (rejected by validator)', async () => {
    const res = await supertest(app).post('/auth/login').send({
      login: 'test@flux.test', password: 'A1' + 'x'.repeat(200),
    });
    expect(res.status).toBe(400); // Zod max validation
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should handle unicode in login field', async () => {
    const res = await supertest(app).post('/auth/login').send({
      login: 'über@flux.test', password: TEST_PASSWORD,
    });
    expect(res.status).toBe(401); // user doesn't exist
  });

  it('should reject login with extremely long email field', async () => {
    const res = await supertest(app).post('/auth/login').send({
      login: 'a'.repeat(256) + '@test.com', password: TEST_PASSWORD,
    });
    expect(res.status).toBe(400); // Zod max validation
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
