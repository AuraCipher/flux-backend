import { Router } from 'express';
import { db } from '../db/index.js';
import {
  conversations,
  conversationMembers,
  messages,
  groups,
  friends,
} from '../db/schema/index.js';
import { eq, and, or, sql, desc, isNull } from 'drizzle-orm';
import { authenticate } from '../middleware/auth/index.js';
import { z } from 'zod';
import { validate } from '../middleware/validation/index.js';

const router = Router();
router.use(authenticate);

// ─── POST /dm — Create or get DM conversation with a friend ───
const createDmSchema = z.object({ friendId: z.string().uuid() });

router.post('/dm', validate(createDmSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const { friendId } = req.body as { friendId: string };

    if (userId === friendId) {
      res.status(400).json({ success: false, error: 'Cannot DM yourself', code: 'SELF_DM' });
      return;
    }

    // Verify friendship exists
    const [friendship] = await db
      .select()
      .from(friends)
      .where(
        or(
          and(eq(friends.userAId, userId), eq(friends.userBId, friendId)),
          and(eq(friends.userAId, friendId), eq(friends.userBId, userId)),
        ),
      )
      .limit(1);

    if (!friendship) {
      res.status(403).json({ success: false, error: 'You must be friends to DM', code: 'NOT_FRIENDS' });
      return;
    }

    // Check if DM already exists between the two users
    // Find conversation where both users are members and type='dm'
    const existing = await db.execute(sql`
      SELECT c.id
      FROM conversations c
      JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ${userId} AND cm1.left_at IS NULL
      JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ${friendId} AND cm2.left_at IS NULL
      WHERE c.type = 'dm'
      LIMIT 1
    `);

    if (existing.rows.length > 0) {
      const convId = (existing.rows[0] as { id: string }).id;
      res.json({ success: true, data: { conversationId: convId, isNew: false } });
      return;
    }

    // Create new DM conversation
    const result = await db.transaction(async (tx) => {
      const [conv] = await tx
        .insert(conversations)
        .values({ type: 'dm' })
        .returning();

      await tx.insert(conversationMembers).values([
        { conversationId: conv.id, userId, role: 'member' },
        { conversationId: conv.id, userId: friendId, role: 'member' },
      ]);

      return conv;
    });

    res.status(201).json({ success: true, data: { conversationId: result.id, isNew: true } });
  } catch (err) {
    next(err);
  }
});

// ─── GET / — List all conversations with last message + unread count ───
router.get('/', async (req, res, next) => {
  try {
    const userId = req.user!.userId;

    // Get all conversations the user is a member of (not left)
    const rows = await db.execute(sql`
      SELECT
        c.id AS conversation_id,
        c.type,
        c.updated_at,
        -- Group info (null for DMs)
        g.id AS group_id,
        g.name AS group_name,
        g.avatar_url AS group_avatar,
        -- For DMs: the other user
        dm_user.id AS dm_user_id,
        dm_user.username AS dm_username,
        dm_user.display_name AS dm_display_name,
        dm_user.avatar_url AS dm_avatar_url,
        -- Last message
        lm.id AS last_message_id,
        lm.content AS last_message_content,
        lm.type AS last_message_type,
        lm.is_deleted AS last_message_deleted,
        lm.created_at AS last_message_at,
        lm_sender.username AS last_message_sender,
        -- Unread count
        (
          SELECT COUNT(*)::int
          FROM messages m2
          WHERE m2.conversation_id = c.id
            AND m2.sender_id != ${userId}
            AND m2.is_deleted = false
            AND NOT EXISTS (
              SELECT 1 FROM message_reads mr
              WHERE mr.message_id = m2.id AND mr.user_id = ${userId}
            )
        ) AS unread_count
      FROM conversations c
      JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ${userId} AND cm.left_at IS NULL
      -- Group join
      LEFT JOIN groups g ON g.conversation_id = c.id
      -- DM other user
      LEFT JOIN conversation_members cm_other ON cm_other.conversation_id = c.id
        AND cm_other.user_id != ${userId}
        AND c.type = 'dm'
      LEFT JOIN users dm_user ON dm_user.id = cm_other.user_id
      -- Last message
      LEFT JOIN LATERAL (
        SELECT id, content, type, is_deleted, created_at, sender_id
        FROM messages
        WHERE conversation_id = c.id
        ORDER BY created_at DESC
        LIMIT 1
      ) lm ON true
      LEFT JOIN users lm_sender ON lm_sender.id = lm.sender_id
      ORDER BY COALESCE(lm.created_at, c.updated_at) DESC
    `);

    res.json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

// ─── GET /:id — Get conversation details + members ───
router.get('/:id', async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const conversationId = String(req.params.id);

    // Verify user is a member
    const [membership] = await db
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

    if (!membership) {
      res.status(403).json({ success: false, error: 'Access denied', code: 'FORBIDDEN' });
      return;
    }

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);

    // Get all active members with user info
    const members = await db.execute(sql`
      SELECT
        cm.id, cm.user_id, cm.role, cm.joined_at,
        u.username, u.display_name, u.avatar_url
      FROM conversation_members cm
      JOIN users u ON u.id = cm.user_id
      WHERE cm.conversation_id = ${conversationId} AND cm.left_at IS NULL
      ORDER BY cm.role DESC, cm.joined_at ASC
    `);

    // Group info if applicable
    const [groupInfo] = conv.type === 'group'
      ? await db.select().from(groups).where(eq(groups.conversationId, conversationId)).limit(1)
      : [null];

    res.json({
      success: true,
      data: {
        conversation: conv,
        group: groupInfo,
        members: members.rows,
        myRole: membership.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /:id/read — Mark all messages in conversation as read ───
router.patch('/:id/read', async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const conversationId = String(req.params.id);

    // Verify membership
    const [membership] = await db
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

    if (!membership) {
      res.status(403).json({ success: false, error: 'Access denied', code: 'FORBIDDEN' });
      return;
    }

    // Insert read receipts for all unread messages (ignore conflicts)
    await db.execute(sql`
      INSERT INTO message_reads (id, message_id, user_id, read_at)
      SELECT gen_random_uuid(), m.id, ${userId}, NOW()
      FROM messages m
      WHERE m.conversation_id = ${conversationId}
        AND m.sender_id != ${userId}
        AND m.is_deleted = false
        AND NOT EXISTS (
          SELECT 1 FROM message_reads mr
          WHERE mr.message_id = m.id AND mr.user_id = ${userId}
        )
      ON CONFLICT DO NOTHING
    `);

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
