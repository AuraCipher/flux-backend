import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage, Server } from 'http';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { logger } from '../lib/logger.js';
import { db } from '../db/index.js';
import { conversationMembers } from '../db/schema/index.js';
import { and, eq, isNull } from 'drizzle-orm';

// ─── Types ───────────────────────────────────────────────────────────────────

interface AuthenticatedSocket extends WebSocket {
  userId: string;
  subscribedConversations: Set<string>;
  isAlive: boolean;
}

interface WsIncoming {
  type: 'JOIN_CONVERSATION' | 'LEAVE_CONVERSATION' | 'PING';
  conversationId?: string;
}

interface WsOutgoing {
  type: string;
  payload?: unknown;
}

// ─── State ───────────────────────────────────────────────────────────────────

// Map: conversationId → Set<AuthenticatedSocket>
const conversationRooms = new Map<string, Set<AuthenticatedSocket>>();

// Map: userId → Set<AuthenticatedSocket> (a user may have multiple tabs/devices)
const userSockets = new Map<string, Set<AuthenticatedSocket>>();

// ─── Helpers ─────────────────────────────────────────────────────────────────

function sendJSON(socket: WebSocket, data: WsOutgoing): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(data));
  }
}

/** Broadcast a message to all sockets subscribed to a conversation */
export function broadcastToConversation(conversationId: string, data: WsOutgoing): void {
  const room = conversationRooms.get(conversationId);
  if (!room) return;
  for (const socket of room) {
    sendJSON(socket, data);
  }
}

/** Send a message to all sockets belonging to a specific user */
export function broadcastToUser(userId: string, data: WsOutgoing): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  for (const socket of sockets) {
    sendJSON(socket, data);
  }
}

// ─── Room management ─────────────────────────────────────────────────────────

function joinRoom(socket: AuthenticatedSocket, conversationId: string): void {
  if (!conversationRooms.has(conversationId)) {
    conversationRooms.set(conversationId, new Set());
  }
  conversationRooms.get(conversationId)!.add(socket);
  socket.subscribedConversations.add(conversationId);
}

function leaveRoom(socket: AuthenticatedSocket, conversationId: string): void {
  const room = conversationRooms.get(conversationId);
  if (room) {
    room.delete(socket);
    if (room.size === 0) conversationRooms.delete(conversationId);
  }
  socket.subscribedConversations.delete(conversationId);
}

function cleanupSocket(socket: AuthenticatedSocket): void {
  // Remove from all rooms
  for (const convId of socket.subscribedConversations) {
    leaveRoom(socket, convId);
  }
  // Remove from user sockets
  const userSets = userSockets.get(socket.userId);
  if (userSets) {
    userSets.delete(socket);
    if (userSets.size === 0) userSockets.delete(socket.userId);
  }
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

interface AuthResult {
  userId: string;
  exp: number; // Unix timestamp when the token expires
}

function authenticateUpgrade(req: IncomingMessage): AuthResult | null {
  try {
    const url = new URL(req.url!, `http://${req.headers.host}`);
    const token = url.searchParams.get('token');
    if (!token) return null;

    const payload = jwt.verify(token, config.jwtSecret) as { userId: string; exp: number };
    if (!payload.userId) return null;
    return { userId: payload.userId, exp: payload.exp ?? 0 };
  } catch (err: any) {
    // Expired token — let the upgrade fail cleanly (Flutter will get 401 HTTP)
    return null;
  }
}

// ─── Server Setup ─────────────────────────────────────────────────────────────

export function createWsServer(httpServer: Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  // Handle HTTP upgrade to WebSocket
  httpServer.on('upgrade', (req, socket, head) => {
    const auth = authenticateUpgrade(req);
    if (!auth) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const s = ws as AuthenticatedSocket;
      s.userId = auth.userId;
      s.subscribedConversations = new Set();
      s.isAlive = true;

      // Schedule a close with 4401 when the JWT is about to expire
      // (5 seconds before actual expiry so client can refresh in time)
      const msUntilExpiry = auth.exp * 1000 - Date.now() - 5_000;
      if (msUntilExpiry > 0) {
        setTimeout(() => {
          if (s.readyState === WebSocket.OPEN) {
            logger.info({ userId: auth.userId }, 'WS: JWT expiring — closing with 4401');
            s.close(4401, 'Token expired');
          }
        }, msUntilExpiry);
      }

      wss.emit('connection', ws, req);
    });
  });

  // ─── Connection handler ───
  wss.on('connection', async (rawWs) => {
    const socket = rawWs as AuthenticatedSocket;
    const { userId } = socket;

    logger.info({ userId }, 'WS client connected');

    // Track user socket
    if (!userSockets.has(userId)) userSockets.set(userId, new Set());
    userSockets.get(userId)!.add(socket);

    // Auto-join all of the user's active conversations
    try {
      const memberships = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(and(eq(conversationMembers.userId, userId), isNull(conversationMembers.leftAt)));

      for (const { conversationId } of memberships) {
        joinRoom(socket, conversationId);
      }
    } catch (err) {
      logger.error({ err }, 'Failed to auto-join conversations');
    }

    // Send connection ack
    sendJSON(socket, { type: 'CONNECTED', payload: { userId } });

    // ─── Message handler ───
    socket.on('message', async (raw) => {
      let msg: WsIncoming;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      switch (msg.type) {
        case 'JOIN_CONVERSATION': {
          if (!msg.conversationId) break;
          // Verify user is actually a member before allowing join
          const [membership] = await db
            .select()
            .from(conversationMembers)
            .where(
              and(
                eq(conversationMembers.conversationId, msg.conversationId),
                eq(conversationMembers.userId, userId),
                isNull(conversationMembers.leftAt),
              ),
            )
            .limit(1);

          if (membership) {
            joinRoom(socket, msg.conversationId);
            sendJSON(socket, { type: 'JOINED', payload: { conversationId: msg.conversationId } });
          }
          break;
        }

        case 'LEAVE_CONVERSATION': {
          if (!msg.conversationId) break;
          leaveRoom(socket, msg.conversationId);
          sendJSON(socket, { type: 'LEFT', payload: { conversationId: msg.conversationId } });
          break;
        }

        case 'PING': {
          socket.isAlive = true;
          sendJSON(socket, { type: 'PONG' });
          break;
        }
      }
    });

    // ─── Close handler ───
    socket.on('close', () => {
      logger.info({ userId }, 'WS client disconnected');
      cleanupSocket(socket);
    });

    socket.on('error', (err) => {
      logger.error({ userId, err }, 'WS error');
      cleanupSocket(socket);
    });
  });

  // ─── Heartbeat: terminate dead connections every 30s ───
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((rawWs) => {
      const socket = rawWs as AuthenticatedSocket;
      if (!socket.isAlive) {
        logger.info({ userId: socket.userId }, 'Terminating dead WS connection');
        cleanupSocket(socket);
        socket.terminate();
        return;
      }
      socket.isAlive = false;
      socket.ping();
    });
  }, 30_000);

  wss.on('close', () => clearInterval(heartbeatInterval));

  logger.info('WebSocket server initialized');
  return wss;
}
