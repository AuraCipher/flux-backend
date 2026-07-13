import { Router } from 'express';
import { db } from '../db/index.js';
import {
  conversations,
  conversationMembers,
  groups,
  messages,
  friends,
  users,
  notifications,
} from '../db/schema/index.js';
import { eq, and, or, sql, isNull, inArray } from 'drizzle-orm';
import { authenticate } from '../middleware/auth/index.js';
import { z } from 'zod';
import { validate, validateParams } from '../middleware/validation/index.js';
import { broadcastToConversation, broadcastToUser } from '../ws/ws-server.js';
import { fcmService } from '../services/fcm.service.js';

const router = Router();
router.use(authenticate);

const groupIdParamSchema = z.object({ id: z.string().uuid() });
const userIdParamSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
});

const createGroupSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  memberIds: z.array(z.string().uuid()).min(1).max(49), // max 50 total inc. owner
});

const updateGroupSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  avatarUrl: z.string().url().max(500).optional(),
  messageMode: z.enum(['everyone', 'admin_only']).optional(),
});

const roleSchema = z.object({ role: z.enum(['admin', 'member']) });
const inviteSchema = z.object({ userId: z.string().uuid() });

// ─── Helper: verify membership + get role ───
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

// ─── POST / — Create group ───
router.post('/', validate(createGroupSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const { name, description, memberIds } = req.body as {
      name: string;
      description?: string;
      memberIds: string[];
    };

    // All invited members must be friends with creator
    const friendRows = await db
      .select()
      .from(friends)
      .where(
        or(
          and(eq(friends.userAId, userId), inArray(friends.userBId, memberIds)),
          and(inArray(friends.userAId, memberIds), eq(friends.userBId, userId)),
        ),
      );

    const friendIds = new Set(
      friendRows.map((f) => (f.userAId === userId ? f.userBId : f.userAId)),
    );
    const notFriends = memberIds.filter((id) => !friendIds.has(id));
    if (notFriends.length > 0) {
      res.status(400).json({
        success: false,
        error: 'You can only add friends to a group',
        code: 'NOT_FRIENDS',
      });
      return;
    }

    // Create conversation + group + members in transaction
    const result = await db.transaction(async (tx) => {
      const [conv] = await tx
        .insert(conversations)
        .values({ type: 'group' })
        .returning();

      const [group] = await tx
        .insert(groups)
        .values({ conversationId: conv.id, ownerId: userId, name, description })
        .returning();

      // Insert all members: owner gets 'owner' role, others get 'member'
      const allMemberIds = [userId, ...memberIds.filter((id) => id !== userId)];
      await tx.insert(conversationMembers).values(
        allMemberIds.map((mId) => ({
          conversationId: conv.id,
          userId: mId,
          role: mId === userId ? 'owner' : 'member',
        })),
      );

      // System message: group created
      await tx.insert(messages).values({
        conversationId: conv.id,
        senderId: userId,
        content: `Group "${name}" was created`,
        type: 'system',
      });

      return { conversation: conv, group };
    });

    // Send FCM notifications to invited members
    const [creator] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    for (const memberId of memberIds) {
      await db.insert(notifications).values({
        userId: memberId,
        type: 'group_invite',
        referenceId: result.group.id,
        actorId: userId,
        title: 'New Group',
        body: `${creator.username} added you to "${name}"`,
      });

      broadcastToUser(memberId, {
        type: 'GROUP_INVITE',
        payload: {
          groupId: result.group.id,
          groupName: name,
          conversationId: result.conversation.id,
          invitedBy: creator.username,
        },
      });

      fcmService.sendToUser(memberId, {
        title: 'New Group',
        body: `${creator.username} added you to "${name}"`,
        data: { type: 'group_invite', groupId: result.group.id },
      }).catch(() => {});
    }

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// ─── GET /:id — Get group info + members ───
router.get('/:id', validateParams(groupIdParamSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const groupId = String(req.params.id);

    const [group] = await db
      .select()
      .from(groups)
      .where(eq(groups.id, groupId))
      .limit(1);

    if (!group) {
      res.status(404).json({ success: false, error: 'Group not found', code: 'NOT_FOUND' });
      return;
    }

    const membership = await getMembership(group.conversationId, userId);
    if (!membership) {
      res.status(403).json({ success: false, error: 'Not a member', code: 'FORBIDDEN' });
      return;
    }

    const members = await db.execute(sql`
      SELECT cm.id, cm.user_id, cm.role, cm.joined_at,
             u.username, u.display_name, u.avatar_url
      FROM conversation_members cm
      JOIN users u ON u.id = cm.user_id
      WHERE cm.conversation_id = ${group.conversationId} AND cm.left_at IS NULL
      ORDER BY
        CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
        cm.joined_at ASC
    `);

    res.json({
      success: true,
      data: { group, members: members.rows, myRole: membership.role },
    });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /:id — Update group settings ───
router.patch('/:id', validateParams(groupIdParamSchema), validate(updateGroupSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const groupId = String(req.params.id);
    const updates = req.body as { name?: string; description?: string; avatarUrl?: string; messageMode?: string };

    const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!group) { res.status(404).json({ success: false, error: 'Group not found', code: 'NOT_FOUND' }); return; }

    const membership = await getMembership(group.conversationId, userId);
    if (!membership || !['owner', 'admin'].includes(membership.role)) {
      res.status(403).json({ success: false, error: 'Only owner/admin can update group', code: 'FORBIDDEN' });
      return;
    }

    const [updated] = await db
      .update(groups)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(groups.id, groupId))
      .returning();

    broadcastToConversation(group.conversationId, { type: 'GROUP_UPDATED', payload: updated });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// ─── POST /:id/invite — Invite a user to the group ───
router.post('/:id/invite', validateParams(groupIdParamSchema), validate(inviteSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const groupId = String(req.params.id);
    const { userId: inviteeId } = req.body as { userId: string };

    const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!group) { res.status(404).json({ success: false, error: 'Group not found', code: 'NOT_FOUND' }); return; }

    const membership = await getMembership(group.conversationId, userId);
    if (!membership || !['owner', 'admin'].includes(membership.role)) {
      res.status(403).json({ success: false, error: 'Only owner/admin can invite', code: 'FORBIDDEN' });
      return;
    }

    // Check if already a member
    const existing = await getMembership(group.conversationId, inviteeId);
    if (existing) {
      res.status(409).json({ success: false, error: 'User is already a member', code: 'ALREADY_MEMBER' });
      return;
    }

    // Must be friends with inviter
    const [friendship] = await db.select().from(friends).where(
      or(
        and(eq(friends.userAId, userId), eq(friends.userBId, inviteeId)),
        and(eq(friends.userAId, inviteeId), eq(friends.userBId, userId)),
      ),
    ).limit(1);

    if (!friendship) {
      res.status(403).json({ success: false, error: 'You must be friends to invite', code: 'NOT_FRIENDS' });
      return;
    }

    const [newMember] = await db
      .insert(conversationMembers)
      .values({ conversationId: group.conversationId, userId: inviteeId, role: 'member' })
      .returning();

    const [inviter] = await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1);

    // System message
    const [invitee] = await db.select({ username: users.username }).from(users).where(eq(users.id, inviteeId)).limit(1);
    await db.insert(messages).values({
      conversationId: group.conversationId,
      senderId: userId,
      content: `${invitee.username} was added to the group`,
      type: 'system',
    });

    // Notification
    await db.insert(notifications).values({
      userId: inviteeId,
      type: 'group_invite',
      referenceId: group.id,
      actorId: userId,
      title: 'Added to group',
      body: `${inviter.username} added you to "${group.name}"`,
    });

    broadcastToUser(inviteeId, {
      type: 'GROUP_INVITE',
      payload: { groupId: group.id, groupName: group.name, conversationId: group.conversationId, invitedBy: inviter.username },
    });

    broadcastToConversation(group.conversationId, {
      type: 'MEMBER_JOINED',
      payload: { conversationId: group.conversationId, userId: inviteeId, username: invitee.username },
    });

    fcmService.sendToUser(inviteeId, {
      title: 'Added to group',
      body: `${inviter.username} added you to "${group.name}"`,
      data: { type: 'group_invite', groupId: group.id },
    }).catch(() => {});

    res.status(201).json({ success: true, data: newMember });
  } catch (err) {
    next(err);
  }
});

// ─── DELETE /:id/members/:userId — Kick a member ───
router.delete('/:id/members/:userId', async (req, res, next) => {
  try {
    const actorId = req.user!.userId;
    const groupId = String(req.params.id);
    const targetId = String(req.params.userId);

    const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!group) { res.status(404).json({ success: false, error: 'Group not found', code: 'NOT_FOUND' }); return; }

    const actorMembership = await getMembership(group.conversationId, actorId);
    if (!actorMembership || !['owner', 'admin'].includes(actorMembership.role)) {
      res.status(403).json({ success: false, error: 'Only owner/admin can kick', code: 'FORBIDDEN' });
      return;
    }

    const targetMembership = await getMembership(group.conversationId, targetId);
    if (!targetMembership) {
      res.status(404).json({ success: false, error: 'Member not found', code: 'NOT_FOUND' });
      return;
    }

    // Owner cannot be kicked; admin cannot kick admin (must be owner)
    if (targetMembership.role === 'owner') {
      res.status(403).json({ success: false, error: 'Cannot kick the owner', code: 'CANNOT_KICK_OWNER' });
      return;
    }
    if (targetMembership.role === 'admin' && actorMembership.role !== 'owner') {
      res.status(403).json({ success: false, error: 'Only owner can kick admins', code: 'FORBIDDEN' });
      return;
    }

    // Soft-remove: set leftAt
    await db
      .update(conversationMembers)
      .set({ leftAt: new Date() })
      .where(
        and(
          eq(conversationMembers.conversationId, group.conversationId),
          eq(conversationMembers.userId, targetId),
        ),
      );

    const [actor] = await db.select({ username: users.username }).from(users).where(eq(users.id, actorId)).limit(1);
    const [target] = await db.select({ username: users.username }).from(users).where(eq(users.id, targetId)).limit(1);

    // System message
    await db.insert(messages).values({
      conversationId: group.conversationId,
      senderId: actorId,
      content: `${target.username} was removed from the group`,
      type: 'system',
    });

    // Notify kicked user
    await db.insert(notifications).values({
      userId: targetId,
      type: 'group_kick',
      referenceId: group.id,
      actorId,
      title: 'Removed from group',
      body: `${actor.username} removed you from "${group.name}"`,
    });

    broadcastToUser(targetId, {
      type: 'MEMBER_KICKED',
      payload: { groupId: group.id, conversationId: group.conversationId },
    });

    broadcastToConversation(group.conversationId, {
      type: 'MEMBER_LEFT',
      payload: { conversationId: group.conversationId, userId: targetId, username: target.username },
    });

    fcmService.sendToUser(targetId, {
      title: 'Removed from group',
      body: `${actor.username} removed you from "${group.name}"`,
      data: { type: 'group_kick', groupId: group.id },
    }).catch(() => {});

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /:id/members/:userId/role — Promote or demote ───
router.patch('/:id/members/:userId/role', validate(roleSchema), async (req, res, next) => {
  try {
    const actorId = req.user!.userId;
    const groupId = String(req.params.id);
    const targetId = String(req.params.userId);
    const { role } = req.body as { role: 'admin' | 'member' };

    const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!group) { res.status(404).json({ success: false, error: 'Group not found', code: 'NOT_FOUND' }); return; }

    // Only owner can promote/demote
    const actorMembership = await getMembership(group.conversationId, actorId);
    if (!actorMembership || actorMembership.role !== 'owner') {
      res.status(403).json({ success: false, error: 'Only owner can change roles', code: 'FORBIDDEN' });
      return;
    }

    const targetMembership = await getMembership(group.conversationId, targetId);
    if (!targetMembership || targetMembership.role === 'owner') {
      res.status(400).json({ success: false, error: 'Invalid target', code: 'INVALID_TARGET' });
      return;
    }

    await db
      .update(conversationMembers)
      .set({ role })
      .where(
        and(
          eq(conversationMembers.conversationId, group.conversationId),
          eq(conversationMembers.userId, targetId),
        ),
      );

    const [target] = await db.select({ username: users.username }).from(users).where(eq(users.id, targetId)).limit(1);

    broadcastToConversation(group.conversationId, {
      type: 'MEMBER_ROLE_CHANGED',
      payload: { conversationId: group.conversationId, userId: targetId, role },
    });

    broadcastToUser(targetId, {
      type: 'GROUP_ROLE_CHANGED',
      payload: { groupId: group.id, groupName: group.name, newRole: role },
    });

    res.json({ success: true, data: { userId: targetId, role } });
  } catch (err) {
    next(err);
  }
});

// ─── DELETE /:id/leave — Leave group ───
router.delete('/:id/leave', validateParams(groupIdParamSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const groupId = String(req.params.id);

    const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!group) { res.status(404).json({ success: false, error: 'Group not found', code: 'NOT_FOUND' }); return; }

    const membership = await getMembership(group.conversationId, userId);
    if (!membership) {
      res.status(404).json({ success: false, error: 'Not a member', code: 'NOT_FOUND' });
      return;
    }

    // Owner must delete group or transfer ownership
    if (membership.role === 'owner') {
      // Auto-delete if owner leaves
      await db.delete(conversations).where(eq(conversations.id, group.conversationId));
      broadcastToConversation(group.conversationId, { type: 'GROUP_DELETED', payload: { groupId, conversationId: group.conversationId } });
      res.json({ success: true, data: { groupDeleted: true } });
      return;
    }

    await db
      .update(conversationMembers)
      .set({ leftAt: new Date() })
      .where(
        and(
          eq(conversationMembers.conversationId, group.conversationId),
          eq(conversationMembers.userId, userId),
        ),
      );

    const [leaver] = await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1);

    await db.insert(messages).values({
      conversationId: group.conversationId,
      senderId: userId,
      content: `${leaver.username} left the group`,
      type: 'system',
    });

    broadcastToConversation(group.conversationId, {
      type: 'MEMBER_LEFT',
      payload: { conversationId: group.conversationId, userId, username: leaver.username },
    });

    res.json({ success: true, data: { groupDeleted: false } });
  } catch (err) {
    next(err);
  }
});

// ─── DELETE /:id — Delete group (owner only) ───
router.delete('/:id', validateParams(groupIdParamSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const groupId = String(req.params.id);

    const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!group) { res.status(404).json({ success: false, error: 'Group not found', code: 'NOT_FOUND' }); return; }

    if (group.ownerId !== userId) {
      res.status(403).json({ success: false, error: 'Only owner can delete the group', code: 'FORBIDDEN' });
      return;
    }

    broadcastToConversation(group.conversationId, {
      type: 'GROUP_DELETED',
      payload: { groupId, conversationId: group.conversationId },
    });

    // Cascade deletes conversation → members → messages
    await db.delete(conversations).where(eq(conversations.id, group.conversationId));

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
