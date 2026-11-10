import { describe, it, expect } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../src/index.js';

const app = createApp();

// Password that passes the complexity rules: min 8 chars, uppercase, lowercase, digit
const VALID_PASSWORD = 'Password123!';

describe('POST /auth/signup', () => {
  const testEmail = `test-${Date.now()}@flux.test`;
  const testUsername = `user_${Date.now()}`;

  it('creates user and returns 201 with tokens', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: testEmail,
      username: testUsername,
      password: VALID_PASSWORD,
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(testEmail);
    expect(res.body.data.user.username).toBe(testUsername);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.refreshToken).toBeTruthy();
    expect(res.body.data.user.isEmailVerified).toBe(false);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('returns 409 for duplicate email', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: testEmail,
      username: 'another_user',
      password: VALID_PASSWORD,
    });

    expect(res.status).toBe(409);
    expect(res.body.field).toBe('email');
  });

  it('returns 409 for duplicate username', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: 'another@flux.test',
      username: testUsername,
      password: VALID_PASSWORD,
    });

    expect(res.status).toBe(409);
    expect(res.body.field).toBe('username');
  });

  it('returns 400 for invalid email', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: 'not-an-email',
      username: 'valid_user',
      password: VALID_PASSWORD,
    });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 for short password', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: 'valid@flux.test',
      username: 'valid_user',
      password: '123',
    });

    expect(res.status).toBe(400);
  });

  it('returns 400 for weak password (no uppercase)', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: 'valid@flux.test',
      username: 'valid_user',
      password: 'password123',
    });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 for username with special chars', async () => {
    const res = await supertest(app).post('/auth/signup').send({
      email: 'valid@flux.test',
      username: 'user@#$%',
      password: VALID_PASSWORD,
    });

    expect(res.status).toBe(400);
  });

  it('does not expose passwordHash in response', async () => {
    const res = await supertest(app)
      .post('/auth/signup')
      .send({
        email: `nohash-${Date.now()}@flux.test`,
        username: `nohash_${Date.now()}`,
        password: VALID_PASSWORD,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });
});
