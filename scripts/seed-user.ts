/**
 * Seed a verified test user directly in the database.
 *
 * Usage:
 *   npx tsx scripts/seed-user.ts
 *
 * This bypasses email verification — use only for development/testing.
 * The created user has isVerified = true and can log in immediately.
 *
 * Environment variables:
 *   EMAIL=test@flux.app
 *   USERNAME=testuser
 *   PASSWORD=Password123!
 */

import { db } from '../src/db/index.js';
import { users } from '../src/db/schema/index.js';
import { eq } from 'drizzle-orm';
import { cryptoService } from '../src/services/crypto.service.js';

const email = process.env.EMAIL || 'test@flux.app';
const username = process.env.USERNAME || 'testuser';
const password = process.env.PASSWORD || 'Password123!';
const displayName = process.env.DISPLAY_NAME || 'Test User';

async function main() {
  console.log('Creating verified test user...');
  console.log(`  Email:       ${email}`);
  console.log(`  Username:    ${username}`);
  console.log(`  Password:    ${password}`);
  console.log(`  DisplayName: ${displayName}`);
  console.log('');

  // Check if user already exists
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1)
    .then(r => r[0]);

  if (existing) {
    console.log('⚠️  User already exists. Updating password and marking verified...');
    const passwordHash = await cryptoService.hashPassword(password);
    await db.update(users)
      .set({ passwordHash, isVerified: true })
      .where(eq(users.id, existing.id));
    console.log('✅ User updated.');
    return;
  }

  // Create new user
  const passwordHash = await cryptoService.hashPassword(password);
  const [user] = await db.insert(users).values({
    email,
    username,
    passwordHash,
    displayName,
    isVerified: true, // Bypass email verification for development
  }).returning();

  console.log(`✅ User created!`);
  console.log(`   ID: ${user.id}`);
  console.log(`   Email: ${user.email}`);
  console.log(`   Username: ${user.username}`);
  console.log(`   Verified: ${user.isVerified}`);
  console.log('');
  console.log('You can now log in with these credentials via the Flutter app.');
}

main().catch((err) => {
  console.error('❌ Failed:', err.message);
  process.exit(1);
});
