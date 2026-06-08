import { db } from '../../src/db/index.js';
import { users, sessions } from '../../src/db/schema/index.js';
import { eq } from 'drizzle-orm';
import crypto from 'crypto';

export async function createUser(
  overrides: Partial<typeof users.$inferInsert> = {},
) {
  const [user] = await db
    .insert(users)
    .values({
      username:
        overrides.username ??
        `testuser_${crypto.randomBytes(4).toString('hex')}`,
      email:
        overrides.email ??
        `test-${crypto.randomBytes(4).toString('hex')}@flux.test`,
      passwordHash: overrides.passwordHash ?? '$2b$10$test_hash',
      displayName: overrides.displayName ?? 'Test User',
      isVerified: overrides.isVerified ?? true,
    })
    .returning();
  return user;
}

export async function createSession(
  userId: string,
  overrides: Partial<typeof sessions.$inferInsert> = {},
) {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const [session] = await db
    .insert(sessions)
    .values({
      userId,
      refreshToken:
        overrides.refreshToken ?? crypto.randomBytes(32).toString('hex'),
      expiresAt: overrides.expiresAt ?? expiresAt,
    })
    .returning();
  return session;
}

export function authHeaders(userId: string): Record<string, string> {
  return { Authorization: `Bearer mock-token-for-${userId}` };
}
