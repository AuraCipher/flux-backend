import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config/index.js';
import { logger } from './lib/logger.js';
import { db } from './db/index.js';
import { sql } from 'drizzle-orm';

export function createApp(): express.Application {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.nodeEnv === 'production' ? process.env.CORS_ORIGIN : '*',
    }),
  );
  app.use(express.json());

  app.get('/health', async (_req, res) => {
    let dbStatus = 'disconnected';
    try {
      await db.execute(sql`SELECT 1`);
      dbStatus = 'connected';
    } catch {
      dbStatus = 'disconnected';
    }
    res.json({
      status: 'ok',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });

  return app;
}

const isDirectExecution =
  process.argv[1]?.endsWith('index.ts') ||
  process.argv[1]?.endsWith('index.js');
if (isDirectExecution) {
  const app = createApp();
  app.listen(config.port, () => {
    logger.info(`Flux backend listening on port ${config.port}`);
  });
}
