import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { config } from './config/index.js';
import { logger } from './lib/logger.js';
import { validateEnv } from './lib/env-validator.js';
import { registerRoutes } from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/index.js';

export function createApp(): express.Application {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.nodeEnv === 'production' ? process.env.CORS_ORIGIN : '*',
    }),
  );
  app.use(pinoHttp({ logger }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  registerRoutes(app);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const isDirectExecution =
  process.argv[1]?.endsWith('index.ts') ||
  process.argv[1]?.endsWith('index.js');
if (isDirectExecution) {
  validateEnv();
  const app = createApp();
  app.listen(config.port, () => {
    logger.info(`Flux backend listening on port ${config.port}`);
  });
}
