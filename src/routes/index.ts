import { Express } from 'express';
import healthRouter from './health.js';
import authRouter from './auth/index.js';
import friendRequestsRouter from './friend-requests.js';

export function registerRoutes(app: Express): void {
  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/api/friends/requests', friendRequestsRouter);
}
