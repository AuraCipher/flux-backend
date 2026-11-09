import dotenv from 'dotenv';

// Same env layering as src/config/index.ts (dev → .env.local wins, prod → .env)
if (process.env.NODE_ENV === 'production') {
  dotenv.config({ path: '.env' });
} else {
  dotenv.config({ path: '.env' });
  dotenv.config({ path: '.env.local', override: true });
}

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
