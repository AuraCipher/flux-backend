import { describe, it, expect } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../src/index.js';

const app = createApp();

describe('GET /health', () => {
  it('returns ok status', async () => {
    const res = await supertest(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body).toHaveProperty('timestamp');
  });
});

describe('GET /nonexistent', () => {
  it('returns 404', async () => {
    const res = await supertest(app).get('/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});
