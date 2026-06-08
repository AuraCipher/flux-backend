import { describe, it, expect } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { AppError } from '../../src/types/errors.js';

function createAppWithError() {
  const app = express();
  app.get('/app-error', () => {
    throw new AppError('Custom error', 400, 'CUSTOM_ERROR');
  });
  app.get('/server-error', () => {
    throw new Error('Unexpected');
  });
  app.get('/zod-error', () => {
    const { ZodError } = require('zod');
    throw new ZodError([
      { path: ['email'], message: 'Invalid email', code: 'invalid_string' },
    ]);
  });
  app.use(errorHandler);
  return app;
}

describe('Error handler', () => {
  it('handles AppError with status code', async () => {
    const res = await supertest(createAppWithError()).get('/app-error');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CUSTOM_ERROR');
  });

  it('handles unexpected errors as 500', async () => {
    const res = await supertest(createAppWithError()).get('/server-error');
    expect(res.status).toBe(500);
    expect(res.body.code).toBe('INTERNAL_ERROR');
  });
});
