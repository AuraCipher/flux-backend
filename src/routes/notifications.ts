import { Router } from 'express';
import { db } from '../db/index.js';
import { notifications, fcmTokens } from '../db/schema/index.js';
import { eq, and, desc } from 'drizzle-orm';
import { authenticate } from '../middleware/auth/index.js';
import { z } from 'zod';
import { validate, validateParams } from '../middleware/validation/index.js';

const router = Router();
router.use(authenticate);

const notifIdParam = z.object({ id: z.string().uuid() });
const fcmTokenSchema = z.object({
  token: z.string().min(1).max(512),
  deviceId: z.string().min(1).max(200),
  platform: z.enum(['android', 'ios', 'web']).optional().default('android'),
});

// ─── GET / — List notifications for current user ───
router.get('/', async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const limit = parseInt(req.query.limit as string) || 30;

    const notifs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit);

    const unreadCount = notifs.filter((n) => !n.isRead).length;

    res.json({ success: true, data: { notifications: notifs, unreadCount } });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /:id/read — Mark single notification as read ───
router.patch('/:id/read', validateParams(notifIdParam), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const notifId = String(req.params.id);

    const [notif] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, notifId))
      .limit(1);

    if (!notif) {
      res.status(404).json({ success: false, error: 'Notification not found', code: 'NOT_FOUND' });
      return;
    }

    // Ensure the notification belongs to the requesting user
    if (notif.userId !== userId) {
      res.status(403).json({ success: false, error: 'Access denied', code: 'FORBIDDEN' });
      return;
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, notifId));

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ─── POST /read-all — Mark all as read ───
router.post('/read-all', async (req, res, next) => {
  try {
    const userId = req.user!.userId;

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, userId));

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ─── POST /fcm-token — Register or update FCM token ───
router.post('/fcm-token', validate(fcmTokenSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const { token, deviceId, platform } = req.body as {
      token: string;
      deviceId: string;
      platform: 'android' | 'ios' | 'web';
    };

    // Upsert: if same device exists, update token
    await db
      .insert(fcmTokens)
      .values({ userId, token, deviceId, platform })
      .onConflictDoUpdate({
        target: [fcmTokens.userId, fcmTokens.deviceId],
        set: { token, updatedAt: new Date() },
      });

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ─── DELETE /fcm-token/:deviceId — Remove FCM token on logout ───
router.delete('/fcm-token/:deviceId', async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const deviceId = String(req.params.deviceId);

    await db
      .delete(fcmTokens)
      .where(and(eq(fcmTokens.userId, userId), eq(fcmTokens.deviceId, deviceId)));

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
