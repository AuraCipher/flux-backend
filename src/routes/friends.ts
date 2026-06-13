import { Router } from 'express';
import { db } from '../db/index.js';
import { friends, friendRequests, users } from '../db/schema/index.js';
import { eq, and, or, sql } from 'drizzle-orm';
import { authenticate } from '../middleware/auth/index.js';
import { validate, validateParams } from '../middleware/validation/index.js';
import { blockUserSchema } from '../validators/friends.validator.js';
import { requestIdParamSchema } from '../validators/friend-request.validator.js';

const router = Router();

// All endpoints require authentication
router.use(authenticate);

// ─── GET / — List friends with profile data ───
router.get('/', async (req, res, next) => {
  try {
    const userId = req.user!.userId;

    // Get all friend rows where user is either user_a or user_b
    const friendRows = await db
      .select({
        friendId: friends.id,
        userAId: friends.userAId,
        userBId: friends.userBId,
        createdAt: friends.createdAt,
      })
      .from(friends)
      .where(
        or(eq(friends.userAId, userId), eq(friends.userBId, userId)),
      )
      .orderBy(sql`${friends.createdAt} desc`);

    if (friendRows.length === 0) {
      res.json({ success: true, data: [] });
      return;
    }

    // Extract the other user's ID for each friendship
    const otherUserIds = friendRows.map((row) =>
      row.userAId === userId ? row.userBId : row.userAId,
    );

    // Fetch profiles for those users
    const profiles = await Promise.all(
      otherUserIds.map((id) =>
        db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
          })
          .from(users)
          .where(eq(users.id, id))
          .limit(1)
          .then((rows) => rows[0]),
      ),
    );

    // Merge friend rows with user profiles
    const result = friendRows.map((row, i) => ({
      id: row.friendId,
      friend: profiles[i],
      since: row.createdAt,
    }));

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// ─── DELETE /:id — Unfriend ───
router.delete(
  '/:id',
  validateParams(requestIdParamSchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const friendId = req.params.id;

      // Fetch the friendship
      const [friendship] = await db
        .select()
        .from(friends)
        .where(eq(friends.id, friendId))
        .limit(1);

      if (!friendship) {
        res.status(404).json({
          success: false,
          error: 'Friendship not found',
          code: 'NOT_FOUND',
        });
        return;
      }

      // Verify current user is part of this friendship
      if (friendship.userAId !== userId && friendship.userBId !== userId) {
        res.status(403).json({
          success: false,
          error: 'You are not part of this friendship',
          code: 'FORBIDDEN',
        });
        return;
      }

      // Delete friendship
      await db.delete(friends).where(eq(friends.id, friendId));

      // Also cancel any pending friend requests between the two
      const otherId = friendship.userAId === userId
        ? friendship.userBId
        : friendship.userAId;

      await db
        .delete(friendRequests)
        .where(
          or(
            and(
              eq(friendRequests.senderId, userId),
              eq(friendRequests.receiverId, otherId),
            ),
            and(
              eq(friendRequests.senderId, otherId),
              eq(friendRequests.receiverId, userId),
            ),
          ),
        );

      res.json({ success: true, data: null });
    } catch (err) {
      next(err);
    }
  },
);

// ─── POST /block — Block a user ───
router.post(
  '/block',
  validate(blockUserSchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const { userId: targetId } = req.body;

      if (userId === targetId) {
        res.status(400).json({
          success: false,
          error: 'You cannot block yourself',
          code: 'SELF_BLOCK',
        });
        return;
      }

      // Remove any existing friendship between the two
      await db
        .delete(friends)
        .where(
          or(
            and(eq(friends.userAId, userId), eq(friends.userBId, targetId)),
            and(eq(friends.userAId, targetId), eq(friends.userBId, userId)),
          ),
        );

      // Remove any existing pending friend requests between the two
      await db
        .delete(friendRequests)
        .where(
          or(
            and(
              eq(friendRequests.senderId, userId),
              eq(friendRequests.receiverId, targetId),
            ),
            and(
              eq(friendRequests.senderId, targetId),
              eq(friendRequests.receiverId, userId),
            ),
          ),
        );

      // Insert block record
      const [blocked] = await db
        .insert(friendRequests)
        .values({
          senderId: userId,
          receiverId: targetId,
          status: 'blocked',
        })
        .returning();

      res.status(201).json({ success: true, data: blocked });
    } catch (err) {
      next(err);
    }
  },
);

// ─── POST /unblock — Unblock a user ───
router.post(
  '/unblock',
  validate(blockUserSchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const { userId: targetId } = req.body;

      // Find and delete the block record (sender blocked receiver)
      const [deleted] = await db
        .delete(friendRequests)
        .where(
          and(
            eq(friendRequests.senderId, userId),
            eq(friendRequests.receiverId, targetId),
            eq(friendRequests.status, 'blocked'),
          ),
        )
        .returning();

      if (!deleted) {
        res.status(404).json({
          success: false,
          error: 'Block record not found',
          code: 'NOT_BLOCKED',
        });
        return;
      }

      res.json({ success: true, data: deleted });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
