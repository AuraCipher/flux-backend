import { Express } from 'express';
import healthRouter from './health.js';
import authRouter from './auth/index.js';
import friendRequestsRouter from './friend-requests.js';
import friendsRouter from './friends.js';
import userSearchRouter from './user-search.js';

export function registerRoutes(app: Express): void {
  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/api/friends/requests', friendRequestsRouter);
  app.use('/api/friends', friendsRouter);
  app.use('/api/users', userSearchRouter);
}
