import { Express } from 'express';
import healthRouter from './health.js';
import authRouter from './auth/index.js';
import friendRequestsRouter from './friend-requests.js';
import friendsRouter from './friends.js';
import userSearchRouter from './user-search.js';
import conversationsRouter from './conversations.js';
import messagesRouter from './messages.js';
import groupsRouter from './groups.js';
import notificationsRouter from './notifications.js';
import publicProfileRouter from './public-profile.routes.js';

export function registerRoutes(app: Express): void {
  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/api/friends/requests', friendRequestsRouter);
  app.use('/api/friends', friendsRouter);
  app.use('/api/users', userSearchRouter);
  app.use('/api/profiles', publicProfileRouter);
  app.use('/api/conversations', conversationsRouter);
  app.use('/api', messagesRouter);          // /api/conversations/:id/messages + /api/messages/:id
  app.use('/api/groups', groupsRouter);
  app.use('/api/notifications', notificationsRouter);
}
