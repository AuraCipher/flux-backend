import { beforeAll, afterAll } from 'vitest';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.test' });

beforeAll(() => {
  // Env is loaded before any test runs
});

afterAll(() => {
  // Cleanup if needed
});
