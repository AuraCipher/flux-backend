import { Pool } from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { config } from '../config/index.js';
import { logger } from '../lib/logger.js';
import { db, pool } from './index.js';

/**
 * Drops the database, recreates it empty, and re-applies all migrations.
 * Usage: npm run db:fresh
 * Safety: refuses to run when NODE_ENV=production.
 */

async function dropAndCreateDatabase(databaseUrl: string, dbName: string): Promise<void> {
  // Connect to the server's maintenance DB ("postgres") on the same host,
  // since a database cannot be dropped while connected to it.
  const url = new URL(databaseUrl);
  url.pathname = '/postgres';

  const adminPool = new Pool({
    connectionString: url.toString(),
    ssl: config.databaseSsl ? { rejectUnauthorized: false } : false,
    max: 1,
  });

  try {
    // Terminate any connections that would block the drop
    await adminPool.query(
      `SELECT pg_terminate_backend(pid)
       FROM pg_stat_activity
       WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [dbName],
    );

    const quoted = `"${dbName.replace(/"/g, '""')}"`;
    await adminPool.query(`DROP DATABASE IF EXISTS ${quoted}`);
    await adminPool.query(`CREATE DATABASE ${quoted}`);
  } finally {
    await adminPool.end();
  }
}

async function main(): Promise<void> {
  if (config.nodeEnv === 'production') {
    logger.error('db:fresh is disabled when NODE_ENV=production.');
    process.exit(1);
  }

  if (!config.databaseUrl) {
    logger.error('DATABASE_URL is not set.');
    process.exit(1);
  }

  let dbName: string;
  try {
    dbName = new URL(config.databaseUrl).pathname.replace(/^\//, '');
  } catch {
    logger.error('DATABASE_URL is not a valid connection string.');
    process.exit(1);
  }

  if (!dbName) {
    logger.error('DATABASE_URL does not contain a database name.');
    process.exit(1);
  }

  logger.info(`Dropping and recreating database "${dbName}"...`);

  await dropAndCreateDatabase(config.databaseUrl, dbName);
  logger.info(`Database "${dbName}" recreated. Running migrations...`);

  try {
    await migrate(db, { migrationsFolder: './drizzle' });
    logger.info('Migrations completed successfully — database is fresh and empty.');
  } catch (error) {
    logger.error(error, 'Migration failed');
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
