import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, friends, friendRequests } from '../../../src/db/schema/index.js';
import { sql } from 'drizzle-orm';
import { cryptoService } from '../../../src/services/crypto.service.js';
import type { Express } from 'express';

let app: Express;
let passwordHash: string;
const TEST_PASSWORD = 'Password123!';

let userA: { id: string; token: string };
let userB: { id: string; token: string };
let userC: { id: string; token: string };

async function createUser(
  username: string,
  email: string,
): Promise<{ id: string; token: string }> {
  const [user] = await db
    .insert(users)
    .values({ email, username, passwordHash, isVerified: true })
    .returning();
  const login = await supertest(app)
    .post('/auth/login')
    .send({ login: username, password: TEST_PASSWORD });
  return { id: user.id, token: login.body.data.accessToken };
}

beforeAll(async () => {
  app = createApp();
  passwordHash = await cryptoService.hashPassword(TEST_PASSWORD);
  await db.execute(sql`TRUNCATE users, friend_requests, friends CASCADE`);
  userA = await createUser('alpha', 'alpha@flux.test');
  userB = await createUser('bravo', 'bravo@flux.test');
  userC = await createUser('charlie', 'charlie@flux.test');
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE friend_requests, friends CASCADE`);
});

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

describe('GET /api/users/search', () => {
  it('finds users by username prefix', async () => {
    const res = await supertest(app).get('/api/users/search?q=alpha').set(auth(userB.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].username).toBe('alpha');
  });

  it('excludes self from results', async () => {
    const res = await supertest(app).get('/api/users/search?q=alpha').set(auth(userA.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('excludes friends from results', async () => {
    const sendRes = await supertest(app).post('/api/friends/requests/send').set(auth(userA.token)).send({ receiverId: userB.id });
    await supertest(app).post(`/api/friends/requests/${sendRes.body.data.id}/accept`).set(auth(userB.token));

    const res = await supertest(app).get('/api/users/search?q=bravo').set(auth(userA.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('excludes blocked users', async () => {
    await supertest(app).post('/api/friends/block').set(auth(userA.token)).send({ userId: userB.id });
    const res = await supertest(app).get('/api/users/search?q=bravo').set(auth(userA.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('returns non-friend non-self users', async () => {
    const res = await supertest(app).get('/api/users/search?q=charlie').set(auth(userA.token));
    expect(res.status).toBe(200);
    expect(res.body.data.some((u: any) => u.username === 'charlie')).toBe(true);
  });

  it('returns isFriend false for all results', async () => {
    const res = await supertest(app).get('/api/users/search?q=charlie').set(auth(userA.token));
    expect(res.status).toBe(200);
    for (const u of res.body.data) expect(u.isFriend).toBe(false);
  });

  it('rejects empty query', async () => {
    const res = await supertest(app).get('/api/users/search?q=').set(auth(userA.token));
    expect(res.status).toBe(400);
  });

  it('is case-insensitive', async () => {
    const res = await supertest(app).get('/api/users/search?q=ALPHA').set(auth(userB.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it('excludes users who blocked the searcher', async () => {
    await supertest(app).post('/api/friends/block').set(auth(userB.token)).send({ userId: userA.id });
    const res = await supertest(app).get('/api/users/search?q=bravo').set(auth(userA.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('returns empty for no match', async () => {
    const res = await supertest(app).get('/api/users/search?q=zzzzzz').set(auth(userA.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('requires auth', async () => {
    const res = await supertest(app).get('/api/users/search?q=alpha');
    expect(res.status).toBe(401);
  });

  it('rejects query over 50 chars', async () => {
    const res = await supertest(app).get('/api/users/search?q=' + 'a'.repeat(51)).set(auth(userA.token));
    expect(res.status).toBe(400);
  });

  it('matches prefix not substring', async () => {
    const res = await supertest(app).get('/api/users/search?q=ar').set(auth(userB.token));
    for (const u of res.body.data) expect(u.username.startsWith('ar')).toBe(false);
  });

  it('still finds users with pending requests', async () => {
    await supertest(app).post('/api/friends/requests/send').set(auth(userC.token)).send({ receiverId: userA.id });
    const res = await supertest(app).get('/api/users/search?q=charlie').set(auth(userA.token));
    expect(res.status).toBe(200);
    expect(res.body.data.some((u: any) => u.username === 'charlie')).toBe(true);
  });

  it('finds user after unblock', async () => {
    await supertest(app).post('/api/friends/block').set(auth(userB.token)).send({ userId: userA.id });
    await supertest(app).post('/api/friends/unblock').set(auth(userB.token)).send({ userId: userA.id });
    const res = await supertest(app).get('/api/users/search?q=alpha').set(auth(userB.token));
    expect(res.status).toBe(200);
    expect(res.body.data.some((u: any) => u.id === userA.id)).toBe(true);
  });

  it('trims whitespace from query', async () => {
    const res = await supertest(app).get('/api/users/search?q=  alpha  ').set(auth(userB.token));
    expect(res.status).toBe(200);
    expect(res.body.data.some((u: any) => u.username === 'alpha')).toBe(true);
  });

  it('handles special characters in query', async () => {
    const res = await supertest(app).get('/api/users/search?q=a!%40%23').set(auth(userB.token));
    expect(res.status).toBe(200);
  });

  it('limits results to 20', async () => {
    const values = Array.from({ length: 25 }, (_, i) =>
      `('zzb${i}@f.com', 'zzb${i}', 'hash', true)`,
    ).join(', ');
    await db.execute(sql`INSERT INTO "users" (email, username, password_hash, is_verified) VALUES ${sql.raw(values)} ON CONFLICT (email) DO NOTHING`);

    const res = await supertest(app).get('/api/users/search?q=zzb').set(auth(userA.token));
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeLessThanOrEqual(20);
  });

  it('does not find deleted users', async () => {
    await db.execute(sql`UPDATE "users" SET is_deleted = true WHERE username = 'alpha'`);
    const res = await supertest(app).get('/api/users/search?q=alpha').set(auth(userB.token));
    expect(res.status).toBe(200);
    expect(res.body.data.some((u: any) => u.username === 'alpha')).toBe(false);
    await db.execute(sql`UPDATE "users" SET is_deleted = false WHERE username = 'alpha'`);
  });
});
