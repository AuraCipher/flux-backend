import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db, pool } from './index.js';
import { logger } from '../lib/logger.js';

async function runMigrations(): Promise<void> {
  logger.info('Running database migrations...');
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    logger.info('Migrations completed successfully');
  } catch (error) {
    logger.error(error, 'Migration failed');
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigrations();
