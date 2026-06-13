import {
  pgTable,
  uuid,
  varchar,
  timestamp,
  check,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.js';

export const friendRequests = pgTable(
  'friend_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    receiverId: uuid('receiver_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    // Prevent duplicate friend requests between same pair
    uniquePair: uniqueIndex('uq_friend_requests_pair').on(
      table.senderId,
      table.receiverId,
    ),
    // Fast lookup of sent requests by sender
    senderIdx: index('idx_friend_requests_sender').on(table.senderId),
    // Fast lookup of incoming requests by receiver
    receiverIdx: index('idx_friend_requests_receiver').on(table.receiverId),
    // Enforce valid status values at database level
    statusCheck: check(
      'ck_friend_requests_status',
      sql`${table.status} IN ('pending', 'accepted', 'declined', 'cancelled', 'blocked')`,
    ),
  }),
);
