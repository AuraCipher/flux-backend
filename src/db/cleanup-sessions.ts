import { db } from './index.js';
import { sessions } from './schema/index.js';
import { or, and, lt, eq } from 'drizzle-orm';
import { logger } from '../lib/logger.js';

/**
 * Deletes expired sessions and sessions that have been revoked
 * for more than 30 days. Call this on a schedule (e.g., daily cron).
 */
export async function cleanupSessions(): Promise<void> {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const result = await db
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, new Date()),
        and(
          eq(sessions.isRevoked, true),
          lt(sessions.createdAt, thirtyDaysAgo),
        ),
      ),
    )
    .returning({ id: sessions.id });

  logger.info({ deletedCount: result.length }, 'Session cleanup complete');
}

// Allow running directly: tsx src/db/cleanup-sessions.ts
const isDirectExecution =
  process.argv[1]?.endsWith('cleanup-sessions.ts') ||
  process.argv[1]?.endsWith('cleanup-sessions.js');

if (isDirectExecution) {
  cleanupSessions()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
