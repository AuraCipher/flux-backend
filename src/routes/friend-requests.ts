import { Router } from 'express';
import { db } from '../db/index.js';
import { friendRequests, friends, users, notifications } from '../db/schema/index.js';
import { eq, and, or, sql } from 'drizzle-orm';
import { authenticate } from '../middleware/auth/index.js';
import { validate, validateParams } from '../middleware/validation/index.js';
import {
  sendRequestSchema,
  requestIdParamSchema,
} from '../validators/friend-request.validator.js';
import { createRateLimiter } from '../middleware/rate-limiter/index.js';
import { fcmService } from '../services/fcm.service.js';
import { broadcastToUser } from '../ws/ws-server.js';

const router = Router();

// All friend request endpoints require authentication
router.use(authenticate);

// Rate limiter: max 20 outgoing requests per day per user
const sendLimiter = createRateLimiter({
  windowMs: 24 * 60 * 60 * 1000,
  max: 20,
  message: 'Too many friend requests. Try again tomorrow.',
  skip: process.env.NODE_ENV === 'test',
});

// ─── POST /send — Send a friend request ───
router.post(
  '/send',
  sendLimiter,
  validate(sendRequestSchema),
  async (req, res, next) => {
    try {
      const senderId = req.user!.userId;
      const { receiverId } = req.body;

      // Prevent self-requests
      if (senderId === receiverId) {
        res.status(400).json({
          success: false,
          error: 'You cannot send a friend request to yourself',
          code: 'SELF_REQUEST',
        });
        return;
      }

      // Check receiver exists
      const [receiver] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, receiverId))
        .limit(1);

      if (!receiver) {
        res.status(404).json({
          success: false,
          error: 'User not found',
          code: 'USER_NOT_FOUND',
        });
        return;
      }

      // Check for existing friendship
      const [existingFriend] = await db
        .select({ id: friends.id })
        .from(friends)
        .where(
          or(
            and(eq(friends.userAId, senderId), eq(friends.userBId, receiverId)),
            and(eq(friends.userAId, receiverId), eq(friends.userBId, senderId)),
          ),
        )
        .limit(1);

      if (existingFriend) {
        res.status(409).json({
          success: false,
          error: 'You are already friends with this user',
          code: 'ALREADY_FRIENDS',
        });
        return;
      }

      // Check for existing pending request in either direction
      const [existingRequest] = await db
        .select({
          id: friendRequests.id,
          status: friendRequests.status,
          senderId: friendRequests.senderId,
          receiverId: friendRequests.receiverId,
        })
        .from(friendRequests)
        .where(
          or(
            and(
              eq(friendRequests.senderId, senderId),
              eq(friendRequests.receiverId, receiverId),
            ),
            and(
              eq(friendRequests.senderId, receiverId),
              eq(friendRequests.receiverId, senderId),
            ),
          ),
        )
        .limit(1);

      if (existingRequest) {
        // Blocked by receiver — cannot send request
        if (
          existingRequest.status === 'blocked' &&
          existingRequest.senderId === receiverId
        ) {
          res.status(403).json({
            success: false,
            error: 'You cannot send a request to this user',
            code: 'BLOCKED_BY_USER',
          });
          return;
        }

        if (existingRequest.status === 'pending') {
          res.status(409).json({
            success: false,
            error: 'A pending friend request already exists between you',
            code: 'REQUEST_EXISTS',
          });
          return;
        }

        // Previous request was declined/cancelled — create new one
        await db
          .update(friendRequests)
          .set({
            status: 'pending',
            updatedAt: new Date(),
          })
          .where(eq(friendRequests.id, existingRequest.id));

        // Fetch the updated record
        const [updated] = await db
          .select()
          .from(friendRequests)
          .where(eq(friendRequests.id, existingRequest.id))
          .limit(1);

        res.status(200).json({
          success: true,
          data: updated,
        });
        return;
      }

      // Create new friend request
      const [request] = await db
        .insert(friendRequests)
        .values({ senderId, receiverId })
        .returning();

      // Fetch sender info for notification
      const [sender] = await db
        .select({ username: users.username, displayName: users.displayName })
        .from(users)
        .where(eq(users.id, senderId))
        .limit(1);

      const senderName = sender?.displayName ?? sender?.username ?? 'Someone';

      // In-app notification
      await db.insert(notifications).values({
        userId: receiverId,
        type: 'friend_request',
        referenceId: request.id,
        actorId: senderId,
        title: 'Friend Request',
        body: `${senderName} sent you a friend request`,
      });

      // WS broadcast to receiver
      broadcastToUser(receiverId, {
        type: 'FRIEND_REQUEST',
        payload: {
          requestId: request.id,
          senderId,
          senderUsername: sender?.username,
          senderDisplayName: sender?.displayName,
        },
      });

      // FCM push
      fcmService.sendFriendRequestNotification(receiverId, senderName, request.id).catch(() => {});

      res.status(201).json({ success: true, data: request });
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /pending — List incoming pending requests ───
router.get('/pending', async (req, res, next) => {
  try {
    const userId = req.user!.userId;

    const pendingRequests = await db
      .select({
        id: friendRequests.id,
        senderId: friendRequests.senderId,
        status: friendRequests.status,
        createdAt: friendRequests.createdAt,
        senderUsername: users.username,
        senderDisplayName: users.displayName,
        senderAvatarUrl: users.avatarUrl,
      })
      .from(friendRequests)
      .innerJoin(users, eq(friendRequests.senderId, users.id))
      .where(
        and(
          eq(friendRequests.receiverId, userId),
          eq(friendRequests.status, 'pending'),
        ),
      )
      .orderBy(sql`${friendRequests.createdAt} desc`);

    res.json({
      success: true,
      data: pendingRequests,
    });
  } catch (err) {
    next(err);
  }
});

// ─── POST /:id/accept — Accept an incoming request ───
router.post(
  '/:id/accept',
  validateParams(requestIdParamSchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const requestId = req.params.id as string;

      // Fetch the request
      const [request] = await db
        .select()
        .from(friendRequests)
        .where(eq(friendRequests.id, requestId))
        .limit(1);

      if (!request) {
        res.status(404).json({
          success: false,
          error: 'Friend request not found',
          code: 'REQUEST_NOT_FOUND',
        });
        return;
      }

      // Verify current user is the receiver
      if (request.receiverId !== userId) {
        res.status(403).json({
          success: false,
          error: 'You cannot accept this request',
          code: 'FORBIDDEN',
        });
        return;
      }

      // Verify request is pending
      if (request.status !== 'pending') {
        res.status(400).json({
          success: false,
          error: `This request has already been ${request.status}`,
          code: 'REQUEST_NOT_PENDING',
        });
        return;
      }

      // Transaction: update request + insert friendship
      const result = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(friendRequests)
          .set({ status: 'accepted', updatedAt: new Date() })
          .where(eq(friendRequests.id, requestId))
          .returning();

        // Insert ordered pair: ensure user_a_id < user_b_id
        const userAId =
          request.senderId < request.receiverId
            ? request.senderId
            : request.receiverId;
        const userBId =
          request.senderId < request.receiverId
            ? request.receiverId
            : request.senderId;

        const [friendship] = await tx
          .insert(friends)
          .values({
            userAId,
            userBId,
          })
          .returning();

        return { request: updated, friendship };
      });

      // Notify the original sender that their request was accepted
      const [accepter] = await db
        .select({ username: users.username, displayName: users.displayName })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const accepterName = accepter?.displayName ?? accepter?.username ?? 'Someone';

      await db.insert(notifications).values({
        userId: request.senderId,
        type: 'friend_accepted',
        referenceId: request.id,
        actorId: userId,
        title: 'Friend Request Accepted',
        body: `${accepterName} accepted your friend request`,
      });

      broadcastToUser(request.senderId, {
        type: 'FRIEND_ACCEPTED',
        payload: {
          requestId: request.id,
          acceptedBy: userId,
          accepterUsername: accepter?.username,
        },
      });

      fcmService.sendFriendAcceptedNotification(request.senderId, accepterName).catch(() => {});

      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
);

// ─── POST /:id/decline — Decline an incoming request ───
router.post(
  '/:id/decline',
  validateParams(requestIdParamSchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const requestId = req.params.id as string;

      const [request] = await db
        .select()
        .from(friendRequests)
        .where(eq(friendRequests.id, requestId))
        .limit(1);

      if (!request) {
        res.status(404).json({
          success: false,
          error: 'Friend request not found',
          code: 'REQUEST_NOT_FOUND',
        });
        return;
      }

      if (request.receiverId !== userId) {
        res.status(403).json({
          success: false,
          error: 'You cannot decline this request',
          code: 'FORBIDDEN',
        });
        return;
      }

      if (request.status !== 'pending') {
        res.status(400).json({
          success: false,
          error: `This request has already been ${request.status}`,
          code: 'REQUEST_NOT_PENDING',
        });
        return;
      }

      const [updated] = await db
        .update(friendRequests)
        .set({ status: 'declined', updatedAt: new Date() })
        .where(eq(friendRequests.id, requestId))
        .returning();

      res.json({
        success: true,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── POST /:id/cancel — Cancel a sent request ───
router.post(
  '/:id/cancel',
  validateParams(requestIdParamSchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const requestId = req.params.id as string;

      const [request] = await db
        .select()
        .from(friendRequests)
        .where(eq(friendRequests.id, requestId))
        .limit(1);

      if (!request) {
        res.status(404).json({
          success: false,
          error: 'Friend request not found',
          code: 'REQUEST_NOT_FOUND',
        });
        return;
      }

      if (request.senderId !== userId) {
        res.status(403).json({
          success: false,
          error: 'You cannot cancel this request',
          code: 'FORBIDDEN',
        });
        return;
      }

      if (request.status !== 'pending') {
        res.status(400).json({
          success: false,
          error: `This request has already been ${request.status}`,
          code: 'REQUEST_NOT_PENDING',
        });
        return;
      }

      const [updated] = await db
        .update(friendRequests)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(friendRequests.id, requestId))
        .returning();

      res.json({
        success: true,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
