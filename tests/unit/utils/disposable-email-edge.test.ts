import { describe, it, expect } from 'vitest';
import { isDisposableEmail } from '../../../src/utils/disposable-email.js';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import type { Express } from 'express';

let app: Express;

describe('Disposable email — edge cases', () => {
  it('should reject case-insensitive variants', () => {
    expect(isDisposableEmail('test@MAILINATOR.COM')).toBe(true);
    expect(isDisposableEmail('test@Mailinator.com')).toBe(true);
    expect(isDisposableEmail('test@GMAIL.COM')).toBe(false); // not disposable
  });

  it('should not block subdomains of disposable domains', () => {
    expect(isDisposableEmail('test@sub.mailinator.com')).toBe(false);
    expect(isDisposableEmail('test@custom.10minutemail.com')).toBe(false);
  });

  it('should handle email without domain part', () => {
    expect(isDisposableEmail('notanemail')).toBe(false);
    expect(isDisposableEmail('@')).toBe(false);
  });

  it('should handle empty string', () => {
    expect(isDisposableEmail('')).toBe(false);
  });
});

describe('POST /auth/signup — disposable email rejection', () => {
  beforeAll(() => { app = createApp(); });

  it('should return 400 for mailinator signup', async () => {
    const res = await supertest(app)
      .post('/auth/signup')
      .send({ email: 'test@mailinator.com', username: 'testuser', password: 'Password123!' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('DISPOSABLE_EMAIL');
  });

  it('should return 400 for 10minutemail signup', async () => {
    const res = await supertest(app)
      .post('/auth/signup')
      .send({ email: 'test@10minutemail.com', username: 'testuser2', password: 'Password123!' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('DISPOSABLE_EMAIL');
  });

  it('should allow gmail.com signup', async () => {
    const res = await supertest(app)
      .post('/auth/signup')
      .send({ email: 'test@gmail.com', username: `gmail_${Date.now()}`, password: 'Password123!' });
    // Should not get disposable error — may get duplicate or other validation
    expect(res.status).not.toBe(400);
    expect(res.body.code).not.toBe('DISPOSABLE_EMAIL');
  });
});
