import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  check,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { conversations } from './conversations.js';
import { users } from './users.js';

export const groups = pgTable(
  'groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // 1:1 with conversations.id (type='group')
    conversationId: uuid('conversation_id')
      .notNull()
      .unique()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    avatarUrl: varchar('avatar_url', { length: 500 }),
    // 'everyone' — any member can send | 'admin_only' — only owner/admin can send
    messageMode: varchar('message_mode', { length: 15 }).notNull().default('everyone'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    messageModeCheck: check(
      'ck_groups_message_mode',
      sql`${table.messageMode} IN ('everyone', 'admin_only')`,
    ),
    ownerIdx: index('idx_groups_owner_id').on(table.ownerId),
  }),
);
