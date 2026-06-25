import { Router } from 'express';
import { db } from '../db/index.js';
import { users, friends, friendRequests } from '../db/schema/index.js';
import { eq, and, or, sql } from 'drizzle-orm';
import { authenticate } from '../middleware/auth/index.js';
import { validateQuery } from '../middleware/validation/index.js';
import { searchQuerySchema } from '../validators/user-search.validator.js';

const router = Router();

router.use(authenticate);

// ─── GET /search?q=<query> — Search users by username ───
router.get(
  '/search',
  validateQuery(searchQuerySchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const query = (req.query.q as string).toLowerCase().trim();

      // Get IDs to exclude: self + friends + blocked users + blockers
      const excludeIds = new Set<string>();
      excludeIds.add(userId);

      // Existing friends (both directions)
      const friendRows = await db
        .select({ userAId: friends.userAId, userBId: friends.userBId })
        .from(friends)
        .where(or(eq(friends.userAId, userId), eq(friends.userBId, userId)));
      for (const row of friendRows) {
        excludeIds.add(row.userAId === userId ? row.userBId : row.userAId);
      }

      // Users blocked by current user
      const blockedByMe = await db
        .select({ receiverId: friendRequests.receiverId })
        .from(friendRequests)
        .where(
          and(
            eq(friendRequests.senderId, userId),
            eq(friendRequests.status, 'blocked'),
          ),
        );
      for (const row of blockedByMe) excludeIds.add(row.receiverId);

      // Users who blocked current user
      const blockedMe = await db
        .select({ senderId: friendRequests.senderId })
        .from(friendRequests)
        .where(
          and(
            eq(friendRequests.receiverId, userId),
            eq(friendRequests.status, 'blocked'),
          ),
        );
      for (const row of blockedMe) excludeIds.add(row.senderId);

      // Fetch matching users (prefix ILIKE, max 20)
      const results = await db
        .select({
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
        })
        .from(users)
        .where(
          and(
            sql`${users.username} ILIKE ${query + '%'}`,
            eq(users.isDeleted, false),
          ),
        )
        .limit(30);

      // Filter out excluded users, limit to 20
      const filtered = results
        .filter((u) => !excludeIds.has(u.id))
        .slice(0, 20);

      // Check pending request status for each result
      const pendingMap = new Map<
        string,
        { status: string; requestId: string }
      >();
      if (filtered.length > 0) {
        const allPending = await db
          .select({
            id: friendRequests.id,
            senderId: friendRequests.senderId,
            receiverId: friendRequests.receiverId,
          })
          .from(friendRequests)
          .where(
            and(
              eq(friendRequests.status, 'pending'),
              or(
                eq(friendRequests.senderId, userId),
                eq(friendRequests.receiverId, userId),
              ),
            ),
          );

        const resultIds = new Set(filtered.map((u) => u.id));
        for (const req of allPending) {
          if (req.senderId === userId && resultIds.has(req.receiverId)) {
            pendingMap.set(req.receiverId, {
              status: 'sent',
              requestId: req.id,
            });
          } else if (req.receiverId === userId && resultIds.has(req.senderId)) {
            pendingMap.set(req.senderId, {
              status: 'received',
              requestId: req.id,
            });
          }
        }
      }

      res.json({
        success: true,
        data: filtered.map((u) => {
          const p = pendingMap.get(u.id);
          return {
            ...u,
            isFriend: false,
            requestStatus: p?.status ?? null,
            pendingRequestId: p?.requestId ?? null,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
