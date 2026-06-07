import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config/index.js';
import { logger } from './lib/logger.js';

export function createApp(): express.Application {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.nodeEnv === 'production' ? process.env.CORS_ORIGIN : '*',
    }),
  );
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  return app;
}

// Only listen when executed directly (not in tests)
const isDirectExecution =
  process.argv[1]?.endsWith('index.ts') ||
  process.argv[1]?.endsWith('index.js');
if (isDirectExecution) {
  const app = createApp();
  app.listen(config.port, () => {
    logger.info(`QuickChat backend listening on port ${config.port}`);
  });
}
