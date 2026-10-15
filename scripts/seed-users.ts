/**
 * Seed two dev users: hasan + noman
 * Usage: npx tsx scripts/seed-users.ts
 */

import { db } from '../src/db/index.js';
import { users } from '../src/db/schema/index.js';
import { eq, or } from 'drizzle-orm';
import { cryptoService } from '../src/services/crypto.service.js';

interface SeedUser {
  username: string;
  email: string;
  password: string;
  displayName: string;
}

const USERS: SeedUser[] = [
  {
    username: 'hasan',
    email: 'hasan@flux.app',
    password: 'Hassan@123',
    displayName: 'Hasan',
  },
  {
    username: 'noman',
    email: 'noman@flux.app',
    password: 'Noman@123',
    displayName: 'Noman',
  },
];

async function main() {
  for (const user of USERS) {
    const existing = await db
      .select()
      .from(users)
      .where(
        or(eq(users.username, user.username), eq(users.email, user.email)),
      )
      .limit(1)
      .then((r) => r[0]);

    const passwordHash = await cryptoService.hashPassword(user.password);

    if (existing) {
      await db
        .update(users)
        .set({
          username: user.username,
          email: user.email,
          passwordHash,
          displayName: user.displayName,
          isVerified: true,
        })
        .where(eq(users.id, existing.id));
      console.log(`✅ Updated: ${user.username} (was ${existing.username})`);
    } else {
      const [created] = await db
        .insert(users)
        .values({
          username: user.username,
          email: user.email,
          passwordHash,
          displayName: user.displayName,
          isVerified: true,
        })
        .returning();
      console.log(`✅ Created: ${created.username} (${created.id})`);
    }
  }

  console.log('\nAll done!');
  const all = await db
    .select({ id: users.id, username: users.username, email: users.email, verified: users.isVerified })
    .from(users);
  console.table(all);
}

main().catch((err) => {
  console.error('❌ Failed:', err.message);
  process.exit(1);
});
