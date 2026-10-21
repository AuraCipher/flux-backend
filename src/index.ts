import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import http from 'http';
import { config } from './config/index.js';
import { securityConfig } from './config/security.js';
import { logger, createHttpLoggerMiddleware, type Logger } from './lib/logger.js';
import { validateEnv } from './lib/env-validator.js';
import { registerRoutes } from './routes/index.js';
import { notFoundHandler } from './middleware/error/index.js';
import { createSecurityHeaders } from './middleware/security/security-headers.js';
import { globalRateLimit } from './middleware/rate-limiter/rate-limit-global.js';
import { bodyLimit } from './middleware/validation/body-limit.js';
import { auditLoggerMiddleware } from './middleware/audit/audit-logger.js';
import { errorSanitizer } from './middleware/error/error-sanitizer.js';
import { createWsServer } from './ws/ws-server.js';

export function createApp(requestLogger: Logger = logger): express.Application {
  const app = express();

  // 1. Security headers FIRST
  app.use(createSecurityHeaders());

  // 2. CORS
  app.use(
    cors({
      origin: config.nodeEnv === 'production' ? securityConfig.corsOrigins : '*',
      credentials: true,
      maxAge: securityConfig.corsMaxAge,
    }),
  );

  // 3. Global rate limiter (skips /health)
  app.use(globalRateLimit);

  // 4. Request logging (redacts tokens/credentials — see src/lib/logger.ts)
  app.use(createHttpLoggerMiddleware(requestLogger));

  // 5. Body limits
  app.use(bodyLimit);
  app.use(express.json({ limit: securityConfig.maxBodySize }));

  // 6. Cookie parser
  app.use(cookieParser());

  // 7. Audit logger (response interceptor for auth routes)
  app.use(auditLoggerMiddleware);

  // 8. Routes
  registerRoutes(app);

  // 9. 404 handler
  app.use(notFoundHandler);

  // 10. Error sanitizer (last — strips stacks in prod, adds errorId)
  app.use(errorSanitizer);

  return app;
}

const isDirectExecution =
  process.argv[1]?.endsWith('index.ts') ||
  process.argv[1]?.endsWith('index.js');

if (isDirectExecution) {
  validateEnv();
  const app = createApp();

  // Create HTTP server so both Express and WebSocket share the same port
  const httpServer = http.createServer(app);

  // Mount WebSocket server
  createWsServer(httpServer);

  httpServer.listen(config.port, () => {
    logger.info(`Flux backend listening on port ${config.port} (HTTP + WebSocket)`);
  });
}
