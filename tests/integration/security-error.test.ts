import { vi, describe, it, expect } from 'vitest';
import express from 'express';
import supertest from 'supertest';

// Mock config to return production NODE_ENV for error sanitizer tests
vi.mock('../../src/config/index.js', () => ({
  config: {
    port: 3001,
    nodeEnv: 'production',
    databaseUrl: '',
    databaseSsl: false,
    jwtSecret: 'test-secret',
    smtpHost: '',
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: '',
    smtpPass: '',
    smtpFrom: 'test@test.com',
    frontendUrl: 'http://localhost:3000',
  },
}));

import { AppError } from '../../src/types/errors.js';
import { errorSanitizer } from '../../src/middleware/error/error-sanitizer.js';

describe('Error Sanitizer — Production Mode', () => {
  it('should return errorId and no stack for AppError', async () => {
    const miniApp = express();
    miniApp.use('/throw', () => {
      throw new AppError('Test error', 400, 'TEST_ERROR');
    });
    miniApp.use(errorSanitizer);

    const res = await supertest(miniApp).get('/throw');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('TEST_ERROR');
    expect(res.body.error).toBe('Test error');
    expect(res.body.errorId).toBeDefined();
    expect(typeof res.body.errorId).toBe('string');
    expect(res.body.errorId!.length).toBe(8);
    expect(res.body.stack).toBeUndefined();
  });

  it('should return generic 500 for non-AppError errors', async () => {
    const miniApp = express();
    miniApp.use('/crash', () => {
      throw new Error('Something broke');
    });
    miniApp.use(errorSanitizer);

    const res = await supertest(miniApp).get('/crash');
    expect(res.status).toBe(500);
    expect(res.body.code).toBe('INTERNAL_ERROR');
    expect(res.body.error).toBe('An unexpected error occurred');
    expect(res.body.errorId).toBeDefined();
  });
});
