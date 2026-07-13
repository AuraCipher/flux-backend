import { Router } from 'express';
import { db } from '../db/index.js';
import {
  messages,
  conversationMembers,
  groups,
} from '../db/schema/index.js';
import { eq, and, isNull, sql } from 'drizzle-orm';
import { authenticate } from '../middleware/auth/index.js';
import { z } from 'zod';
import { validate, validateParams, validateQuery } from '../middleware/validation/index.js';
import { broadcastToConversation } from '../ws/ws-server.js';
import { fcmService } from '../services/fcm.service.js';

const router = Router();
router.use(authenticate);

const convIdParamSchema = z.object({ id: z.string().uuid() });
const msgIdParamSchema = z.object({ id: z.string().uuid() });

const sendMessageSchema = z.object({
  content: z.string().min(1).max(4000),
  type: z.enum(['text', 'image']).optional().default('text'),
});

const messagesQuerySchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().min(1).max(100).optional().default(50),
});

// ─── Helper: verify user is active member ───
async function getMembership(conversationId: string, userId: string) {
  const [m] = await db
    .select()
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
        isNull(conversationMembers.leftAt),
      ),
    )
    .limit(1);
  return m ?? null;
}

// ─── GET /conversations/:id/messages — Paginated message history ───
router.get(
  '/conversations/:id/messages',
  validateParams(convIdParamSchema),
  validateQuery(messagesQuerySchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const conversationId = String(req.params.id);
      const cursor = req.query.cursor as string | undefined;
      const limit = Number(req.query.limit) || 50;

      const membership = await getMembership(conversationId, userId);
      if (!membership) {
        res.status(403).json({ success: false, error: 'Access denied', code: 'FORBIDDEN' });
        return;
      }

      const rows = await db.execute(sql`
        SELECT
          m.id, m.conversation_id, m.sender_id, m.content, m.type,
          m.is_deleted, m.deleted_at, m.created_at, m.updated_at,
          u.username AS sender_username,
          u.display_name AS sender_display_name,
          u.avatar_url AS sender_avatar_url,
          COALESCE(
            json_agg(mr.user_id) FILTER (WHERE mr.user_id IS NOT NULL),
            '[]'
          ) AS read_by
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        LEFT JOIN message_reads mr ON mr.message_id = m.id
        WHERE m.conversation_id = ${conversationId}
          ${cursor ? sql`AND m.created_at < (SELECT created_at FROM messages WHERE id = ${cursor})` : sql``}
        GROUP BY m.id, u.id
        ORDER BY m.created_at DESC
        LIMIT ${limit}
      `);

      const messageList = rows.rows;
      const hasMore = messageList.length === limit;
      const nextCursor = hasMore ? (messageList[messageList.length - 1] as any).id : null;

      res.json({
        success: true,
        data: {
          messages: messageList.reverse(), // oldest first
          nextCursor,
          hasMore,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── POST /conversations/:id/messages — Send a message ───
router.post(
  '/conversations/:id/messages',
  validateParams(convIdParamSchema),
  validate(sendMessageSchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const conversationId = String(req.params.id);
      const { content, type } = req.body as { content: string; type: 'text' | 'image' };

      const membership = await getMembership(conversationId, userId);
      if (!membership) {
        res.status(403).json({ success: false, error: 'Access denied', code: 'FORBIDDEN' });
        return;
      }

      // Check group messageMode
      const [groupInfo] = await db
        .select()
        .from(groups)
        .where(eq(groups.conversationId, conversationId))
        .limit(1);

      if (groupInfo?.messageMode === 'admin_only' && membership.role === 'member') {
        res.status(403).json({
          success: false,
          error: 'Only admins can send messages in this group',
          code: 'ADMIN_ONLY_MODE',
        });
        return;
      }

      const [message] = await db
        .insert(messages)
        .values({ conversationId, senderId: userId, content, type })
        .returning();

      const fullMessage = await db.execute(sql`
        SELECT
          m.id, m.conversation_id, m.sender_id, m.content, m.type,
          m.is_deleted, m.created_at, m.updated_at,
          u.username AS sender_username,
          u.display_name AS sender_display_name,
          u.avatar_url AS sender_avatar_url,
          '[]'::json AS read_by
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.id = ${message.id}
      `);

      const msgPayload = fullMessage.rows[0];

      // Auto-read for sender
      await db.execute(sql`
        INSERT INTO message_reads (id, message_id, user_id, read_at)
        VALUES (gen_random_uuid(), ${message.id}, ${userId}, NOW())
        ON CONFLICT DO NOTHING
      `);

      broadcastToConversation(conversationId, { type: 'NEW_MESSAGE', payload: msgPayload });
      fcmService.sendMessageNotification(conversationId, userId, content, groupInfo?.name ?? undefined).catch(() => {});

      res.status(201).json({ success: true, data: msgPayload });
    } catch (err) {
      next(err);
    }
  },
);

// ─── DELETE /messages/:id — Soft-delete own message ───
router.delete(
  '/messages/:id',
  validateParams(msgIdParamSchema),
  async (req, res, next) => {
    try {
      const userId = req.user!.userId;
      const messageId = String(req.params.id);

      const [msg] = await db
        .select()
        .from(messages)
        .where(eq(messages.id, messageId))
        .limit(1);

      if (!msg) {
        res.status(404).json({ success: false, error: 'Message not found', code: 'NOT_FOUND' });
        return;
      }

      if (msg.senderId !== userId) {
        res.status(403).json({ success: false, error: "Cannot delete others' messages", code: 'FORBIDDEN' });
        return;
      }

      const [updated] = await db
        .update(messages)
        .set({ isDeleted: true, deletedAt: new Date(), content: '' })
        .where(eq(messages.id, messageId))
        .returning();

      broadcastToConversation(msg.conversationId, {
        type: 'MESSAGE_DELETED',
        payload: { messageId: msg.id, conversationId: msg.conversationId },
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
