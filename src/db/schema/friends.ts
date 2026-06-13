import {
  pgTable,
  uuid,
  timestamp,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.js';

export const friends = pgTable(
  'friends',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userAId: uuid('user_a_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userBId: uuid('user_b_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    // Prevent duplicate friend pairs
    uniquePair: uniqueIndex('uq_friends_pair').on(table.userAId, table.userBId),
    // Fast lookup by user_a
    userAIdx: index('idx_friends_user_a').on(table.userAId),
    // Fast lookup by user_b
    userBIdx: index('idx_friends_user_b').on(table.userBId),
    // Enforce ordering: user_a_id must be lexicographically less than user_b_id
    // This ensures one row per pair, not two
    orderingCheck: check(
      'ck_friends_ordering',
      sql`${table.userAId} < ${table.userBId}`,
    ),
  }),
);
