import { Express } from 'express';
import healthRouter from './health.js';
import authRouter from './auth/index.js';

export function registerRoutes(app: Express): void {
  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
}
