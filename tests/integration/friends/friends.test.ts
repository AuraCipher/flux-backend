import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, friends, friendRequests } from '../../../src/db/schema/index.js';
import { sql, eq, and, or } from 'drizzle-orm';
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

  userA = await createUser('friendlist_a', 'friendlist_a@flux.test');
  userB = await createUser('friendlist_b', 'friendlist_b@flux.test');
  userC = await createUser('friendlist_c', 'friendlist_c@flux.test');
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE friend_requests, friends CASCADE`);
});

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

/// Helper: create a friendship between userA and userB by sending + accepting
async function makeFriends(
  requesterToken: string,
  requesterId: string,
  accepterToken: string,
  accepterId: string,
) {
  const sendRes = await supertest(app)
    .post('/api/friends/requests/send')
    .set(auth(requesterToken))
    .send({ receiverId: accepterId });

  await supertest(app)
    .post(`/api/friends/requests/${sendRes.body.data.id}/accept`)
    .set(auth(accepterToken));
}

// ─── LIST ───
describe('GET /api/friends', () => {
  it('should return empty list when no friends', async () => {
    const res = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('should list confirmed friends with profile', async () => {
    await makeFriends(userA.token, userA.id, userB.token, userB.id);

    const res = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].friend.username).toBe('friendlist_b');
    expect(res.body.data[0].friend.id).toBe(userB.id);
  });

  it('should list friends from both sides of pair', async () => {
    await makeFriends(userA.token, userA.id, userB.token, userB.id);

    const resB = await supertest(app)
      .get('/api/friends')
      .set(auth(userB.token));

    expect(resB.status).toBe(200);
    expect(resB.body.data).toHaveLength(1);
    expect(resB.body.data[0].friend.id).toBe(userA.id);
  });
});

// ─── UNFRIEND ───
describe('DELETE /api/friends/:id', () => {
  it('should unfriend successfully', async () => {
    await makeFriends(userA.token, userA.id, userB.token, userB.id);

    // Get the friend row
    const listRes = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));

    const friendId = listRes.body.data[0].id;

    const delRes = await supertest(app)
      .delete(`/api/friends/${friendId}`)
      .set(auth(userA.token));

    expect(delRes.status).toBe(200);

    // Verify friend is gone
    const afterRes = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));

    expect(afterRes.body.data).toHaveLength(0);
  });

  it('should reject unfriend by non-member', async () => {
    await makeFriends(userA.token, userA.id, userB.token, userB.id);

    const listRes = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));

    const friendId = listRes.body.data[0].id;

    // userC tries to unfriend userA's friend
    const res = await supertest(app)
      .delete(`/api/friends/${friendId}`)
      .set(auth(userC.token));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('should return 404 for non-existent friendship', async () => {
    const res = await supertest(app)
      .delete('/api/friends/00000000-0000-0000-0000-000000000000')
      .set(auth(userA.token));

    expect(res.status).toBe(404);
  });
});

// ─── BLOCK ───
describe('POST /api/friends/block', () => {
  it('should block a user', async () => {
    const res = await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('blocked');
    expect(res.body.data.senderId).toBe(userA.id);
    expect(res.body.data.receiverId).toBe(userB.id);
  });

  it('should reject self-block', async () => {
    const res = await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userA.id });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('SELF_BLOCK');
  });

  it('should remove friendship when blocking a friend', async () => {
    await makeFriends(userA.token, userA.id, userB.token, userB.id);

    // Block userB
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    // Verify not friends anymore
    const listRes = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));

    expect(listRes.body.data).toHaveLength(0);
  });
});

// ─── UNBLOCK ───
describe('POST /api/friends/unblock', () => {
  it('should unblock a previously blocked user', async () => {
    // Block first
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    // Unblock
    const res = await supertest(app)
      .post('/api/friends/unblock')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    expect(res.status).toBe(200);
  });

  it('should return 404 when unblocking a non-blocked user', async () => {
    const res = await supertest(app)
      .post('/api/friends/unblock')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_BLOCKED');
  });
});

// ─── EDGE CASES ───
describe('friend list edge cases', () => {
  it('should return 401 when listing friends without auth', async () => {
    const res = await supertest(app).get('/api/friends');
    expect(res.status).toBe(401);
  });

  it('should reject block with missing userId', async () => {
    const res = await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({});
    expect(res.status).toBe(400);
  });

  it('should block same user twice idempotently', async () => {
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    const res = await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });
    expect(res.status).toBe(201);
  });

  it('should unfriend and remove from both sides', async () => {
    await makeFriends(userA.token, userA.id, userB.token, userB.id);

    const listA = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));
    await supertest(app)
      .delete(`/api/friends/${listA.body.data[0].id}`)
      .set(auth(userA.token));

    const afterA = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));
    const afterB = await supertest(app)
      .get('/api/friends')
      .set(auth(userB.token));
    expect(afterA.body.data).toHaveLength(0);
    expect(afterB.body.data).toHaveLength(0);
  });

  it('should reject block without auth', async () => {
    const res = await supertest(app)
      .post('/api/friends/block')
      .send({ userId: userB.id });
    expect(res.status).toBe(401);
  });

  it('should reject unblock without auth', async () => {
    const res = await supertest(app)
      .post('/api/friends/unblock')
      .send({ userId: userB.id });
    expect(res.status).toBe(401);
  });

  it('blocking removes pending requests between the two', async () => {
    // First make them friends then unfriend to get a clean state
    await makeFriends(userA.token, userA.id, userB.token, userB.id);
    const listA = await supertest(app)
      .get('/api/friends')
      .set(auth(userA.token));
    await supertest(app)
      .delete(`/api/friends/${listA.body.data[0].id}`)
      .set(auth(userA.token));

    // Send new pending request
    await supertest(app)
      .post('/api/friends/requests/send')
      .set(auth(userA.token))
      .send({ receiverId: userB.id });

    // Block — should delete the pending request
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    const pending = await supertest(app)
      .get('/api/friends/requests/pending')
      .set(auth(userB.token));
    expect(pending.body.data).toHaveLength(0);
  });

  it('should return 404 when unfriending non-existent id', async () => {
    const res = await supertest(app)
      .delete('/api/friends/00000000-0000-0000-0000-000000000000')
      .set(auth(userA.token));
    expect(res.status).toBe(404);
  });

  it('should block and unblock cycle multiple times', async () => {
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });
    await supertest(app)
      .post('/api/friends/unblock')
      .set(auth(userA.token))
      .send({ userId: userB.id });
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });
    const res = await supertest(app)
      .post('/api/friends/unblock')
      .set(auth(userA.token))
      .send({ userId: userB.id });
    expect(res.status).toBe(200);
  });

  it('should search and not find a blocked user', async () => {
    await supertest(app)
      .post('/api/friends/block')
      .set(auth(userA.token))
      .send({ userId: userB.id });

    const search = await supertest(app)
      .get('/api/users/search?q=bravo')
      .set(auth(userA.token));
    expect(search.status).toBe(200);
    expect(search.body.data).toHaveLength(0);
  });

  it('should list multiple friends for same user', async () => {
    await makeFriends(userA.token, userA.id, userC.token, userC.id);
    await makeFriends(userB.token, userB.id, userC.token, userC.id);

    const listC = await supertest(app)
      .get('/api/friends')
      .set(auth(userC.token));
    expect(listC.status).toBe(200);
    expect(listC.body.data).toHaveLength(2);
  });
});
