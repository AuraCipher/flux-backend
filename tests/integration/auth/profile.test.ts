import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../../src/index.js';
import { db } from '../../../src/db/index.js';
import { users, sessions, usernameChanges } from '../../../src/db/schema/index.js';
import { eq, sql } from 'drizzle-orm';
import { cryptoService } from '../../../src/services/crypto.service.js';
import { updateProfile } from '../../../src/services/profile.service.js';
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
    sql`TRUNCATE users, sessions, email_verifications, password_resets, username_changes CASCADE`,
  );
  resetLoginRateLimit();
});

async function createUser(email = 'profile@flux.test', username = 'profileuser') {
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

describe('GET /auth/profile', () => {
  it('should return the authenticated users profile', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(accessToken));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe(user.email);
    expect(res.body.data.username).toBe(user.username);
    expect(res.body.data).not.toHaveProperty('passwordHash');
  });

  it('should return 401 without auth token', async () => {
    const res = await supertest(app).get('/auth/profile');
    expect(res.status).toBe(401);
  });

  it('should return 404 for soft-deleted user', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // Delete the account
    await db
      .update(users)
      .set({ isDeleted: true, deletedAt: new Date() })
      .where(eq(users.id, user.id));

    const res = await supertest(app)
      .get('/auth/profile')
      .set(authHeader(accessToken));

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('USER_NOT_FOUND');
  });
});

describe('PUT /auth/profile', () => {
  it('should update displayName', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ displayName: 'New Display Name' });

    expect(res.status).toBe(200);
    expect(res.body.data.displayName).toBe('New Display Name');
  });

  it('should update bio', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ bio: 'This is my bio' });

    expect(res.status).toBe(200);
    expect(res.body.data.bio).toBe('This is my bio');
  });

  it('should update avatarUrl', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ avatarUrl: 'https://example.com/avatar.jpg' });

    expect(res.status).toBe(200);
    expect(res.body.data.avatarUrl).toBe('https://example.com/avatar.jpg');
  });

  it('should update username and create history entry', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'newusername' });

    expect(res.status).toBe(200);
    expect(res.body.data.username).toBe('newusername');

    // Verify history entry
    const history = await db
      .select()
      .from(usernameChanges)
      .where(eq(usernameChanges.userId, user.id));

    expect(history.length).toBe(1);
    expect(history[0].oldUsername).toBe(user.username);
    expect(history[0].newUsername).toBe('newusername');
  });

  it('should return 409 for duplicate username', async () => {
    const user1 = await createUser('user1@flux.test', 'user1');
    const user2 = await createUser('user2@flux.test', 'user2');

    const { accessToken } = await loginAs(user1.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'user2' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('USERNAME_TAKEN');
  });

  it('should return 409 when renaming onto a soft-deleted account username', async () => {
    const user1 = await createUser('user1@flux.test', 'user1');
    const user2 = await createUser('user2@flux.test', 'deleteduser');

    // Soft-delete user2 — its username stays occupied by the unique index.
    await db
      .update(users)
      .set({ isDeleted: true, deletedAt: new Date() })
      .where(eq(users.id, user2.id));

    const { accessToken } = await loginAs(user1.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'deleteduser' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('USERNAME_TAKEN');
    expect(res.body.error).not.toMatch(/duplicate key|23505/i);

    // user1 must be unchanged and no history row may exist.
    const [after] = await db
      .select()
      .from(users)
      .where(eq(users.id, user1.id));
    expect(after.username).toBe('user1');
    const history = await db
      .select()
      .from(usernameChanges)
      .where(eq(usernameChanges.userId, user1.id));
    expect(history.length).toBe(0);
  });

  it('maps a unique-constraint race to 409 USERNAME_TAKEN and rolls back the losing rename', async () => {
    // Two users race to the same new username. Whichever loses must get a
    // domain 409 (never a raw 500), keep its old username, and leave no
    // history row behind — proving the transaction rolled back both the
    // user update and the history insert mid-flight.
    const user1 = await createUser('race1@flux.test', 'raceuser1');
    const user2 = await createUser('race2@flux.test', 'raceuser2');

    const [auth1, auth2] = await Promise.all([
      loginAs(user1.email),
      loginAs(user2.email),
    ]);

    const results = await Promise.all([
      supertest(app)
        .put('/auth/profile')
        .set(authHeader(auth1.accessToken))
        .send({ username: 'samerename' }),
      supertest(app)
        .put('/auth/profile')
        .set(authHeader(auth2.accessToken))
        .send({ username: 'samerename' }),
    ]);

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);

    const winner = results.find((r) => r.status === 200)!;
    const loser = results.find((r) => r.status === 409)!;
    expect(winner.body.data.username).toBe('samerename');
    expect(loser.body.code).toBe('USERNAME_TAKEN');
    expect(loser.body.error).not.toMatch(/duplicate key|23505/i);

    // Loser keeps its old username and has no phantom history entry:
    // exactly two rows remain — the loser's original name and the winner's
    // renamed row.
    const rows = await db.select().from(users);
    expect(rows.length).toBe(2);
    const loserRow = rows.find(
      (r) => r.username === 'raceuser1' || r.username === 'raceuser2',
    );
    expect(loserRow).toBeDefined();
    const winnerRow = rows.find((r) => r.username === 'samerename');
    expect(winnerRow).toBeDefined();
    // The two rows are the two racing users (winner is one of them).
    expect(
      [user1.id, user2.id].sort().join(','),
    ).toBe([loserRow!.id, winnerRow!.id].sort().join(','));

    // Exactly one history row exists — the winner's.
    const history = await db.select().from(usernameChanges);
    expect(history.length).toBe(1);
    expect(history[0].newUsername).toBe('samerename');
    expect(history[0].userId).toBe(winnerRow!.id);
  });

  it('leaves no phantom history entry when the username update fails inside the transaction', async () => {
    // Direct service-level call with a username longer than the DB column
    // (varchar(30)) — the validator would reject it upstream, but the
    // service must still fail atomically: the users UPDATE fails, the
    // history INSERT (which comes after it inside the same transaction)
    // must never land.
    const user = await createUser('phantom@flux.test', 'phantomuser');
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ displayName: 'Phantom Check' });

    expect(res.status).toBe(200);

    // Now the atomicity probe: a 31-char username exceeds the DB column
    // (varchar(30)) and would be rejected by the validator upstream, so it
    // is invoked directly at service level. The users UPDATE fails inside
    // the transaction — the history INSERT after it must never land.
    await expect(
      updateProfile(user.id, { username: 'a'.repeat(31) }),
    ).rejects.toThrow();

    const [after] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id));
    expect(after.username).toBe('phantomuser');

    const history = await db
      .select()
      .from(usernameChanges)
      .where(eq(usernameChanges.userId, user.id));
    expect(history.length).toBe(0);
  });

  it('should return 429 for username change within 7 days', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // First change
    await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'newname1' });

    // Second change immediately
    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'newname2' });

    expect(res.status).toBe(429);
    expect(res.body.code).toBe('USERNAME_COOLDOWN');
  });

  it('should return 400 for invalid displayName (too long)', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ displayName: 'a'.repeat(101) });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for invalid username format', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'invalid username!' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for a username shorter than 3 characters', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'ab' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for a username longer than 30 characters', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'a'.repeat(31) });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should accept a 30-character username at the limit', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'a'.repeat(30) });

    expect(res.status).toBe(200);
    expect(res.body.data.username).toBe('a'.repeat(30));
  });

  it('should return 400 for a display name longer than 50 characters', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ displayName: 'a'.repeat(51) });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should trim surrounding whitespace from the display name', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ displayName: '  Bob Builder  ' });

    expect(res.status).toBe(200);
    expect(res.body.data.displayName).toBe('Bob Builder');
  });

  it('should return 400 for a bio longer than 500 characters', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ bio: 'a'.repeat(501) });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should accept an http:// avatar URL', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ avatarUrl: 'http://example.com/avatar.png' });

    expect(res.status).toBe(200);
    expect(res.body.data.avatarUrl).toBe('http://example.com/avatar.png');
  });

  it.each([
    ['javascript:alert(1)', 'javascript scheme'],
    ['data:image/png;base64,AAAA', 'data scheme'],
    ['/relative/path.png', 'relative URL'],
    ['ftp://example.com/avatar.png', 'ftp scheme'],
    ['not a url at all', 'malformed URL'],
  ])('should reject avatar URL: %s (%s)', async (badUrl) => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ avatarUrl: badUrl });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /auth/profile/username-history', () => {
  it('should return username change history', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // Change username twice
    await supertest(app)
      .put('/auth/profile')
      .set(authHeader(accessToken))
      .send({ username: 'secondname' });

    // Manually clear cooldown for testing (insert directly)
    await db.insert(usernameChanges).values({
      userId: user.id,
      oldUsername: 'secondname',
      newUsername: 'thirdname',
    });

    const res = await supertest(app)
      .get('/auth/profile/username-history')
      .set(authHeader(accessToken));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(2);
    expect(res.body.data[0].newUsername).toBe('thirdname');
    expect(res.body.data[1].newUsername).toBe('secondname');
  });
});

describe('POST /auth/change-password', () => {
  it('should change password and revoke sessions', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .post('/auth/change-password')
      .set(authHeader(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'NewPassword789!' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toContain('Password changed');

    // Verify sessions are revoked
    const sessionRows = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, user.id));

    expect(sessionRows.every((s) => s.isRevoked)).toBe(true);
  });

  it('should return 401 for wrong current password', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .post('/auth/change-password')
      .set(authHeader(accessToken))
      .send({ currentPassword: 'WrongPassword1!', newPassword: 'NewPassword789!' });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_PASSWORD');
  });

  it('should return 400 for weak new password', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .post('/auth/change-password')
      .set(authHeader(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for new password without uppercase', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .post('/auth/change-password')
      .set(authHeader(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'abcd1234' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for new password without lowercase', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .post('/auth/change-password')
      .set(authHeader(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'ABCD1234' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for new password without digit', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .post('/auth/change-password')
      .set(authHeader(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'Abcdefgh' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for new password over 128 characters', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // 128-char strong core + one extra char → too long; still contains U/L/d.
    const tooLong = 'Aa1b2c3d4e5f6g7h8i9j0'.repeat(6) + 'A1' + 'a';
    expect(tooLong.length).toBe(129);

    const res = await supertest(app)
      .post('/auth/change-password')
      .set(authHeader(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: tooLong });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('should accept a 128-character new password satisfying the policy', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // Exactly 128 chars, containing uppercase, lowercase, digit, special.
    const maxLength = 'Aa1b2c3d4e5f6g7h8i9j0'.repeat(6) + 'A!';
    expect(maxLength.length).toBe(128);

    const res = await supertest(app)
      .post('/auth/change-password')
      .set(authHeader(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: maxLength });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toContain('Password changed');
  });
});

describe('DELETE /auth/profile', () => {
  it('should soft-delete the account', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .delete('/auth/profile')
      .set(authHeader(accessToken))
      .send({ password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toContain('deactivated');

    // Verify user is soft-deleted
    const [deletedUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id));

    expect(deletedUser.isDeleted).toBe(true);
    expect(deletedUser.deletedAt).not.toBeNull();
  });

  it('should return 401 for wrong password', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    const res = await supertest(app)
      .delete('/auth/profile')
      .set(authHeader(accessToken))
      .send({ password: 'WrongPassword1!' });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_PASSWORD');
  });

  it('should revoke all sessions on delete', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    await supertest(app)
      .delete('/auth/profile')
      .set(authHeader(accessToken))
      .send({ password: TEST_PASSWORD });

    const sessionRows = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, user.id));

    expect(sessionRows.length).toBeGreaterThan(0);
    expect(sessionRows.every((s) => s.isRevoked)).toBe(true);
  });
});

describe('POST /auth/recover', () => {
  it('should recover a soft-deleted account within 7 days', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // Delete account
    await supertest(app)
      .delete('/auth/profile')
      .set(authHeader(accessToken))
      .send({ password: TEST_PASSWORD });

    // Recover account
    const res = await supertest(app)
      .post('/auth/recover')
      .send({ email: user.email, password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(user.email);
    expect(res.body.data.message).toContain('recovered');

    // Verify user is restored
    const [restoredUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id));

    expect(restoredUser.isDeleted).toBe(false);
    expect(restoredUser.deletedAt).toBeNull();
  });

  it('should return 400 for non-deleted account', async () => {
    const user = await createUser();

    const res = await supertest(app)
      .post('/auth/recover')
      .send({ email: user.email, password: TEST_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('RECOVERY_FAILED');
  });

  it('should return 401 for wrong password', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    await supertest(app)
      .delete('/auth/profile')
      .set(authHeader(accessToken))
      .send({ password: TEST_PASSWORD });

    const res = await supertest(app)
      .post('/auth/recover')
      .send({ email: user.email, password: 'WrongPassword1!' });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('should anonymize account if past 7-day recovery window', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // Delete account
    await supertest(app)
      .delete('/auth/profile')
      .set(authHeader(accessToken))
      .send({ password: TEST_PASSWORD });

    // Manually set deletedAt to 8 days ago
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await db
      .update(users)
      .set({ deletedAt: eightDaysAgo })
      .where(eq(users.id, user.id));

    // Try to recover
    const res = await supertest(app)
      .post('/auth/recover')
      .send({ email: user.email, password: TEST_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('RECOVERY_EXPIRED');

    // Verify user is anonymized
    const [anonymizedUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id));

    expect(anonymizedUser.username).toMatch(/^deleted_/);
    expect(anonymizedUser.email).toMatch(/@anon\.flux$/);
    expect(anonymizedUser.displayName).toBeNull();
    expect(anonymizedUser.bio).toBeNull();
    expect(anonymizedUser.avatarUrl).toBeNull();
  });
});

describe('Login with deleted account', () => {
  it('should return requiresRecovery flag for recently deleted account', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // Delete account
    await supertest(app)
      .delete('/auth/profile')
      .set(authHeader(accessToken))
      .send({ password: TEST_PASSWORD });

    // Try to login again
    const res = await supertest(app)
      .post('/auth/login')
      .send({ login: user.email, password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.data.requiresRecovery).toBe(true);
    expect(res.body.data.user.isDeleted).toBe(true);
  });

  it('should return invalid credentials for account past 7-day window', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(user.email);

    // Delete account
    await supertest(app)
      .delete('/auth/profile')
      .set(authHeader(accessToken))
      .send({ password: TEST_PASSWORD });

    // Manually set deletedAt to 8 days ago
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await db
      .update(users)
      .set({ deletedAt: eightDaysAgo })
      .where(eq(users.id, user.id));

    // Try to login
    const res = await supertest(app)
      .post('/auth/login')
      .send({ login: user.email, password: TEST_PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });
});
