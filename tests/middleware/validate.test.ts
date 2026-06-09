import { describe, it, expect } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import { z } from 'zod';
import { validate } from '../../src/middleware/validation/index.js';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

function createValidateApp() {
  const app = express();
  app.use(express.json());
  app.post('/test', validate(schema), (req, res) => {
    res.json({ success: true, data: req.body });
  });
  return app;
}

describe('validate middleware', () => {
  it('passes through valid data', async () => {
    const res = await supertest(createValidateApp())
      .post('/test')
      .send({ email: 'test@flux.test', password: '123456' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('returns 400 for invalid email', async () => {
    const res = await supertest(createValidateApp())
      .post('/test')
      .send({ email: 'not-an-email', password: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 for short password', async () => {
    const res = await supertest(createValidateApp())
      .post('/test')
      .send({ email: 'test@flux.test', password: '123' });
    expect(res.status).toBe(400);
    expect(res.body.details[0].path).toBe('password');
  });

  it('returns 400 for missing fields', async () => {
    const res = await supertest(createValidateApp())
      .post('/test')
      .send({});
    expect(res.status).toBe(400);
  });
});
