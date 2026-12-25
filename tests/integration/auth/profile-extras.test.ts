import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users } from '../../../src/db/schema/index.js';
import { sql } from 'drizzle-orm';
import { cryptoService } from '../../../src/services/crypto.service.js';
import { resetLoginRateLimit } from '../../../src/middleware/rate-limiter/login-rate-limit.js';
import type { Express } from 'express';

let app: Express;
let passwordHash: string;
const TEST_PASSWORD = 'Password123!';

beforeAll(async () => {
  app = createApp();
  passwordHash = await cryptoService.hashPassword(TEST_PASSWORD);
});

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE users, sessions, email_verifications, password_resets, username_changes, profile_links, profile_banners CASCADE`,
  );
  resetLoginRateLimit();
});

async function createUser(
  email = 'extras@flux.test',
  username = 'extrasuser',
) {
  const [user] = await db
    .insert(users)
    .values({
      email,
      username,
      passwordHash,
      isVerified: true,
    })
    .returning();
  return user;
}

async function loginAs(email: string, password = TEST_PASSWORD) {
  const res = await supertest(app)
    .post('/auth/login')
    .send({ login: email, password });
  return res.body.data;
}

function authHeader(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}` };
}

describe('GET /auth/profile — Task 05 extras', () => {
  it('returns gender, AI label, links, banners and the public profile URL', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const res = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(accessToken));

    expect(res.status).toBe(200);
    expect(res.body.data.gender).toBeNull();
    expect(res.body.data.aiGeneratedProfile).toBe(false);
    expect(res.body.data.links).toEqual([]);
    expect(res.body.data.banners).toEqual([]);
    expect(res.body.data.profileUrl).toMatch(/\/u\/extrasuser$/);
  });
});

describe('PUT /auth/profile — gender and AI label', () => {
  it('persists a gender selection', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const put = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ gender: 'prefer_not_to_say' });
    expect(put.status).toBe(200);
    expect(put.body.data.gender).toBe('prefer_not_to_say');

    const get = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(accessToken));
    expect(get.body.data.gender).toBe('prefer_not_to_say');
  });

  it('persists the AI-generated-profile label toggle', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const put = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ aiGeneratedProfile: true });
    expect(put.status).toBe(200);
    expect(put.body.data.aiGeneratedProfile).toBe(true);

    const get = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(accessToken));
    expect(get.body.data.aiGeneratedProfile).toBe(true);
  });

  it('rejects an unknown gender value', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ gender: 'martian' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /auth/profile/links', () => {
  it('creates a link and lists it on the profile', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const created = await supertest(app)
      .post('/auth/profile/links')
      .set(authHeader(accessToken))
      .send({ title: 'My website', url: 'https://example.com' });
    expect(created.status).toBe(201);
    expect(created.body.data.title).toBe('My website');

    const get = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(accessToken));
    expect(get.body.data.links).toHaveLength(1);
    expect(get.body.data.links[0]).toMatchObject({
      title: 'My website',
      url: 'https://example.com',
    });
  });

  it('rejects non-HTTP(S) URLs and empty titles', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const badUrl = await supertest(app)
      .post('/auth/profile/links')
      .set(authHeader(accessToken))
      .send({ title: 'Bad', url: 'javascript:alert(1)' });
    expect(badUrl.status).toBe(400);
    expect(badUrl.body.code).toBe('VALIDATION_ERROR');

    const badTitle = await supertest(app)
      .post('/auth/profile/links')
      .set(authHeader(accessToken))
      .send({ title: '   ', url: 'https://example.com' });
    expect(badTitle.status).toBe(400);
  });

  it('requires authentication', async () => {
    const res = await supertest(app)
      .post('/auth/profile/links')
      .send({ title: 'x', url: 'https://example.com' });
    expect(res.status).toBe(401);
  });
});

describe('PUT/DELETE /auth/profile/links/:id', () => {
  it('updates and deletes an owned link', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const created = await supertest(app)
      .post('/auth/profile/links')
      .set(authHeader(accessToken))
      .send({ title: 'Old', url: 'https://example.com/old' });
    const id = created.body.data.id;

    const updated = await supertest(app)
      .put(`/auth/profile/links/${id}`)
      .set(authHeader(accessToken))
      .send({ title: 'New', url: 'https://example.com/new' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.title).toBe('New');

    const removed = await supertest(app)
      .delete(`/auth/profile/links/${id}`)
      .set(authHeader(accessToken));
    expect(removed.status).toBe(200);

    const get = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(accessToken));
    expect(get.body.data.links).toEqual([]);

    const again = await supertest(app)
      .delete(`/auth/profile/links/${id}`)
      .set(authHeader(accessToken));
    expect(again.status).toBe(404);
  });

  it('reports another account\'s link as 404 and never modifies it', async () => {
    await createUser('a@flux.test', 'user_a');
    await createUser('b@flux.test', 'user_b');
    const a = await loginAs('a@flux.test');
    const b = await loginAs('b@flux.test');

    const created = await supertest(app)
      .post('/auth/profile/links')
      .set(authHeader(a.accessToken))
      .send({ title: 'A link', url: 'https://example.com/a' });
    const id = created.body.data.id;

    const updateByB = await supertest(app)
      .put(`/auth/profile/links/${id}`)
      .set(authHeader(b.accessToken))
      .send({ title: 'Hijacked' });
    expect(updateByB.status).toBe(404);

    const deleteByB = await supertest(app)
      .delete(`/auth/profile/links/${id}`)
      .set(authHeader(b.accessToken));
    expect(deleteByB.status).toBe(404);

    const getA = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(a.accessToken));
    expect(getA.body.data.links[0].title).toBe('A link');
  });

  it('rejects a malformed link id', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const res = await supertest(app)
      .delete('/auth/profile/links/not-a-uuid')
      .set(authHeader(accessToken));
    expect(res.status).toBe(400);
  });
});

describe('POST/PUT/DELETE /auth/profile/banners', () => {
  it('creates, updates and deletes an owned banner', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const created = await supertest(app)
      .post('/auth/profile/banners')
      .set(authHeader(accessToken))
      .send({
        kind: 'music',
        title: 'My playlist',
        url: 'https://music.example.com/playlist',
      });
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    const updated = await supertest(app)
      .put(`/auth/profile/banners/${id}`)
      .set(authHeader(accessToken))
      .send({ kind: 'other', title: 'Updated banner' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.kind).toBe('other');

    const get = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(accessToken));
    expect(get.body.data.banners).toHaveLength(1);
    expect(get.body.data.banners[0].title).toBe('Updated banner');

    const removed = await supertest(app)
      .delete(`/auth/profile/banners/${id}`)
      .set(authHeader(accessToken));
    expect(removed.status).toBe(200);
  });

  it('rejects an unsupported banner kind', async () => {
    await createUser();
    const { accessToken } = await loginAs('extras@flux.test');

    const res = await supertest(app)
      .post('/auth/profile/banners')
      .set(authHeader(accessToken))
      .send({
        kind: 'advertisement',
        title: 'Nope',
        url: 'https://example.com',
      });
    expect(res.status).toBe(400);
  });

  it('reports another account\'s banner as 404', async () => {
    await createUser('a@flux.test', 'user_a');
    await createUser('b@flux.test', 'user_b');
    const a = await loginAs('a@flux.test');
    const b = await loginAs('b@flux.test');

    const created = await supertest(app)
      .post('/auth/profile/banners')
      .set(authHeader(a.accessToken))
      .send({
        kind: 'profile',
        title: 'A banner',
        url: 'https://example.com/a',
      });
    const id = created.body.data.id;

    const deleteByB = await supertest(app)
      .delete(`/auth/profile/banners/${id}`)
      .set(authHeader(b.accessToken));
    expect(deleteByB.status).toBe(404);

    const getA = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(a.accessToken));
    expect(getA.body.data.banners).toHaveLength(1);
  });
});
