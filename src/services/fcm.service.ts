import { logger } from '../lib/logger.js';
import { config } from '../config/index.js';
import { db } from '../db/index.js';
import { fcmTokens, conversationMembers, users } from '../db/schema/index.js';
import { eq, and, ne, isNull } from 'drizzle-orm';

// ─── Lazy Firebase Admin init via FIREBASE_SERVICE_ACCOUNT_JSON ──────────────
// Set this env var to the full service-account JSON pasted on a single line.
// Example:  FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":...}
//
// How to get it:
//   Firebase Console → Project Settings → Service Accounts → Generate new private key
//   Open the downloaded JSON file, minify it (one line), paste as env value.
//
// The only thing you need to escape is newlines inside the private_key field:
//   On Linux/Mac you can do:  cat key.json | jq -c . | xargs -0 echo
// ─────────────────────────────────────────────────────────────────────────────

let messagingInstance: any = null;

async function getMessaging() {
  if (messagingInstance) return messagingInstance;

  const raw = config.firebaseServiceAccountJson;
  if (!raw) {
    // No credentials set — push notifications silently disabled
    return null;
  }

  try {
    const serviceAccount = JSON.parse(raw) as Record<string, string>;

    // Firebase stores private key with literal \n in JSON — restore real newlines
    if (serviceAccount.private_key) {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }

    const { default: admin } = await import('firebase-admin');
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount as any),
      });
    }
    messagingInstance = admin.messaging();
    logger.info('FCM: Firebase Admin initialized');
    return messagingInstance;
  } catch (err) {
    logger.error({ err }, 'FCM: Failed to initialize — check FIREBASE_SERVICE_ACCOUNT_JSON');
    return null;
  }
}

interface FcmPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

class FcmService {
  /** Send a push notification to all devices of a specific user */
  async sendToUser(userId: string, payload: FcmPayload): Promise<void> {
    const messaging = await getMessaging();
    if (!messaging) return;

    const tokens = await db
      .select({ token: fcmTokens.token, id: fcmTokens.id })
      .from(fcmTokens)
      .where(eq(fcmTokens.userId, userId));

    if (tokens.length === 0) return;

    const invalidIds: string[] = [];

    for (const { token, id } of tokens) {
      try {
        await messaging.send({
          token,
          notification: { title: payload.title, body: payload.body },
          data: payload.data ?? {},
          android: { priority: 'high' },
          apns: {
            payload: { aps: { contentAvailable: true, sound: 'default' } },
          },
        });
      } catch (err: any) {
        if (
          err.code === 'messaging/invalid-registration-token' ||
          err.code === 'messaging/registration-token-not-registered'
        ) {
          invalidIds.push(id);
        } else {
          logger.warn({ err, userId }, 'FCM: send failed');
        }
      }
    }

    // Cleanup stale tokens
    for (const id of invalidIds) {
      await db.delete(fcmTokens).where(eq(fcmTokens.id, id)).catch(() => {});
    }
  }

  /** Notify all conversation members (except sender) of a new message */
  async sendMessageNotification(
    conversationId: string,
    senderId: string,
    content: string,
    groupName?: string,
  ): Promise<void> {
    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          ne(conversationMembers.userId, senderId),
          isNull(conversationMembers.leftAt),
        ),
      );

    if (members.length === 0) return;

    const [sender] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, senderId))
      .limit(1);

    const title = groupName ?? sender?.username ?? 'New Message';
    const bodyPrefix = groupName ? `${sender?.username ?? 'Someone'}: ` : '';
    const truncated = content.length > 80 ? content.slice(0, 77) + '...' : content;
    const body = bodyPrefix + truncated;

    for (const { userId } of members) {
      this.sendToUser(userId, {
        title,
        body,
        data: { type: 'message', conversationId },
      }).catch(() => {});
    }
  }

  /** Friend request sent notification */
  async sendFriendRequestNotification(
    toUserId: string,
    fromUsername: string,
    requestId: string,
  ): Promise<void> {
    await this.sendToUser(toUserId, {
      title: 'Friend Request',
      body: `${fromUsername} sent you a friend request`,
      data: { type: 'friend_request', requestId },
    });
  }

  /** Friend request accepted notification */
  async sendFriendAcceptedNotification(
    toUserId: string,
    fromUsername: string,
  ): Promise<void> {
    await this.sendToUser(toUserId, {
      title: 'Friend Request Accepted',
      body: `${fromUsername} accepted your friend request`,
      data: { type: 'friend_accepted' },
    });
  }
}

export const fcmService = new FcmService();
