import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../src/index.js';
import { db } from '../../src/db/index.js';
import { users, profileLinks, profileBanners } from '../../src/db/schema/index.js';
import { eq, sql } from 'drizzle-orm';
import { cryptoService } from '../../src/services/crypto.service.js';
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
});

async function createUser(overrides: Partial<typeof users.$inferInsert> = {}) {
  const [user] = await db
    .insert(users)
    .values({
      email: 'public@flux.test',
      username: 'publicuser',
      passwordHash,
      isVerified: true,
      displayName: 'Public User',
      bio: 'A shareable bio',
      gender: 'female',
      aiGeneratedProfile: true,
      ...overrides,
    })
    .returning();
  return user;
}

describe('GET /api/profiles/:username', () => {
  it('returns the shareable profile with links and banners', async () => {
    const user = await createUser();
    await db.insert(profileLinks).values({
      userId: user.id,
      title: 'Website',
      url: 'https://example.com',
    });
    await db.insert(profileBanners).values({
      userId: user.id,
      kind: 'music',
      title: 'Playlist',
      url: 'https://music.example.com',
    });

    const res = await supertest(app).get('/api/profiles/publicuser');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      username: 'publicuser',
      displayName: 'Public User',
      bio: 'A shareable bio',
      isVerified: true,
    });
    expect(res.body.data.links).toHaveLength(1);
    expect(res.body.data.links[0].title).toBe('Website');
    expect(res.body.data.banners).toHaveLength(1);
    expect(res.body.data.banners[0].kind).toBe('music');
  });

  it('never exposes private account data', async () => {
    await createUser();

    const res = await supertest(app).get('/api/profiles/publicuser');
    const data = res.body.data as Record<string, unknown>;

    expect(data).not.toHaveProperty('email');
    expect(data).not.toHaveProperty('id');
    expect(data).not.toHaveProperty('gender');
    expect(data).not.toHaveProperty('aiGeneratedProfile');
    expect(data).not.toHaveProperty('isDeleted');
    expect(JSON.stringify(data)).not.toContain('public@flux.test');
  });

  it('returns 404 for an unknown username', async () => {
    const res = await supertest(app).get('/api/profiles/nosuchuser');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('PROFILE_NOT_FOUND');
  });

  it('returns 404 for a soft-deleted account', async () => {
    const user = await createUser();
    await db
      .update(users)
      .set({ isDeleted: true, deletedAt: new Date() })
      .where(eq(users.id, user.id));

    const res = await supertest(app).get('/api/profiles/publicuser');
    expect(res.status).toBe(404);
  });

  it('rejects malformed usernames', async () => {
    const short = await supertest(app).get('/api/profiles/ab');
    expect(short.status).toBe(400);

    const invalid = await supertest(app).get(
      '/api/profiles/bad%20name%21',
    );
    expect(invalid.status).toBe(400);
  });
});
