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
let extraUser: { id: string; token: string };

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
  extraUser = await createUser('extrauser', 'extra@flux.test');
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE friend_requests, friends CASCADE`);
});

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

describe('GET /api/users/search', () => {
  it('should find users by username prefix', async () => {
    const res = await supertest(app)
      .get('/api/users/search?q=alpha')
      .set(auth(userB.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].username).toBe('alpha');
  });

  it('should exclude self from results', async () => {
    const res = await supertest(app)
      .get('/api/users/search?q=alpha')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    // Only alpha user in DB — should be excluded since it's self
    // But 'alpha' won't match other users, so empty
    expect(res.body.data).toHaveLength(0);
  });

  it('should exclude friends from results', async () => {
    // Make userA and userB friends
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });
    await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/accept`)
      .set(auth(userB.token));

    // userA searches for 'bravo' — should not find bravo (they're friends)
    const res = await supertest(app)
      .get('/api/users/search?q=bravo')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('should exclude blocked users', async () => {
    // userA blocks userB
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    // userA searches for 'bravo' — should be excluded
    const res = await supertest(app)
      .get('/api/users/search?q=bravo')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('should return non-friend non-self users', async () => {
    const res = await supertest(app)
      .get('/api/users/search?q=extra')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    expect(res.body.data.some((u: any) => u.username === 'extrauser')).toBe(true);
  });

  it('should include isFriend false for all results', async () => {
    const res = await supertest(app)
      .get('/api/users/search?q=extra')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    for (const user of res.body.data) {
      expect(user.isFriend).toBe(false);
    }
  });

  it('should return 400 for empty query', async () => {
    const res = await supertest(app)
      .get('/api/users/search?q=')
      .set(auth(userA.token));

    expect(res.status).toBe(400);
  });

  it('should be case-insensitive', async () => {
    const res = await supertest(app)
      .get('/api/users/search?q=ALPHA')
      .set(auth(userB.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].username).toBe('alpha');
  });
});
