import { logger } from './logger.js';

const REQUIRED_VARS = ['DATABASE_URL', 'JWT_SECRET'];

export function validateEnv(): void {
  const missing: string[] = [];

  for (const key of REQUIRED_VARS) {
    if (!process.env[key]) {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    logger.error(
      { missing },
      `Missing required environment variables: ${missing.join(', ')}`,
    );
    process.exit(1);
  }

  logger.info('Environment validation passed');
}
