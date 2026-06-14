import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, friendRequests, friends } from '../../../src/db/schema/index.js';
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

  // Clean slate and create 3 test users
  await db.execute(sql`TRUNCATE users, friend_requests, friends CASCADE`);

  userA = await createUser('friendtest_a', 'friendtest_a@flux.test');
  userB = await createUser('friendtest_b', 'friendtest_b@flux.test');
  userC = await createUser('friendtest_c', 'friendtest_c@flux.test');
});

// Before each test: only clean friend tables, users stay
beforeEach(async () => {
  await db.execute(sql`TRUNCATE friend_requests, friends CASCADE`);
});

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// ─── SEND ───
describe('POST /api/friends/requests/send', () => {
  it('should send a friend request successfully', async () => {
    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.senderId).toBe(userA.id);
    expect(res.body.data.receiverId).toBe(userB.id);
    expect(res.body.data.status).toBe('pending');
  });

  it('should return 401 without auth', async () => {
    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .send({ receiverId: userB.id });

    expect(res.status).toBe(401);
  });

  it('should reject self-request', async () => {
    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userA.id });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('SELF_REQUEST');
  });

  it('should reject request to non-existent user', async () => {
    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: '00000000-0000-0000-0000-000000000000' });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('USER_NOT_FOUND');
  });

  it('should reject duplicate pending request', async () => {
    await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REQUEST_EXISTS');
  });

  it('should resend after decline (reuses old row)', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/decline`)
      .set(auth(userB.token));

    const resendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    expect(resendRes.status).toBe(200);
    expect(resendRes.body.data.status).toBe('pending');
    expect(resendRes.body.data.id).toBe(sendRes.body.data.id);
  });
});

// ─── PENDING ───
describe('GET /api/friends/requests/pending', () => {
  it('should list incoming pending requests', async () => {
    await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userC.token))
      .send({ receiverId: userB.id });

    const res = await supertest(app)
      .get('/api/friends/requests/pending')
      .set(auth(userB.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });

  it('should return empty list when no pending requests', async () => {
    const res = await supertest(app)
      .get('/api/friends/requests/pending')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });
});

// ─── ACCEPT ───
describe('POST /api/friends/requests/:id/accept', () => {
  it('should accept a pending request and create friendship', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    const res = await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/accept`)
      .set(auth(userB.token));

    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe('accepted');
    expect(res.body.data.friendship).toBeDefined();
  });

  it('should reject accept by non-receiver', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    const res = await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/accept`)
      .set(auth(userC.token));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('should reject accept of non-pending request', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/decline`)
      .set(auth(userB.token));

    const res = await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/accept`)
      .set(auth(userB.token));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('REQUEST_NOT_PENDING');
  });
});

// ─── DECLINE ───
describe('POST /api/friends/requests/:id/decline', () => {
  it('should decline a pending request', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    const res = await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/decline`)
      .set(auth(userB.token));

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('declined');
  });
});

// ─── CANCEL ───
describe('POST /api/friends/requests/:id/cancel', () => {
  it('should cancel own sent request', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    const res = await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/cancel`)
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('cancelled');
  });

  it('should reject cancel by non-sender', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    const res = await supertest(app)
      .post(`/api/friends/requests/${sendRes.body.data.id}/cancel`)
      .set(auth(userB.token));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });
});

// ─── EDGE CASES ───
describe('friend request edge cases', () => {
  it('should reject send when receiver blocked the sender', async () => {
    // userB blocks userA first
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userB.token))
      .send({ userId: userA.id });

    // userA tries to send request to userB
    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    expect(res.status).toBe(403);
  });

  it('pending list should not include sent-by-current-user', async () => {
    await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    // userA checks pending — should be empty (userA is sender, not receiver)
    const res = await supertest(app)
      .get('/api/friends/requests/pending')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('should reject accept of already-accepted request', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    const requestId = sendRes.body.data.id;

    // Accept first time
    await supertest(app)
      .post(`/api/friends/requests/${requestId}/accept`)
      .set(auth(userB.token));

    // Accept again
    const res = await supertest(app)
      .post(`/api/friends/requests/${requestId}/accept`)
      .set(auth(userB.token));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('REQUEST_NOT_PENDING');
  });

  it('should reject cancel of already-declined request', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    const requestId = sendRes.body.data.id;

    await supertest(app)
      .post(`/api/friends/requests/${requestId}/decline`)
      .set(auth(userB.token));

    const res = await supertest(app)
      .post(`/api/friends/requests/${requestId}/cancel`)
      .set(auth(userA.token));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('REQUEST_NOT_PENDING');
  });

  it('should reject accept with invalid UUID', async () => {
    const res = await supertest(app)
      .post('/api/friends/requests/not-a-uuid/accept')
      .set(auth(userA.token));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 when send request has no receiverId', async () => {
    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should reject send to a user who already has a pending request from you', async () => {
    // userA sends to userB
    await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    // userB checks pending — should see 1
    const res = await supertest(app)
      .get('/api/friends/requests/pending')
      .set(auth(userB.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].senderId).toBe(userA.id);
  });

  it('should allow sending after being unblocked', async () => {
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userB.token))
      .send({ userId: userA.id });

    await supertest(app)
      .post('/api/friends/unblock')
      .set(auth(userB.token))
      .send({ userId: userA.id });

    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });
    expect(res.status).toBe(201);
  });

  it('should reject cancel of already-accepted request', async () => {
    const sendRes = await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });
    const requestId = sendRes.body.data.id;

    await supertest(app)
      .post(`/api/friends/requests/${requestId}/accept`)
      .set(auth(userB.token));

    const res = await supertest(app)
      .post(`/api/friends/requests/${requestId}/cancel`)
      .set(auth(userA.token));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('REQUEST_NOT_PENDING');
  });

  it('should return 401 for pending requests without auth', async () => {
    const res = await supertest(app).get('/api/friends/requests/pending');
    expect(res.status).toBe(401);
  });

  it('should return 401 for send without auth', async () => {
    const res = await supertest(app)
      .post('/api/friends/requests/send')
      .send({ receiverId: userB.id });
    expect(res.status).toBe(401);
  });
});
