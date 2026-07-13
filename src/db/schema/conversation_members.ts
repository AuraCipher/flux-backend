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
import { conversations } from './conversations.js';
import { users } from './users.js';

export const conversationMembers = pgTable(
  'conversation_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // 'member' | 'admin' | 'owner'  — 'owner' only for groups
    role: varchar('role', { length: 10 }).notNull().default('member'),
    joinedAt: timestamp('joined_at').notNull().defaultNow(),
    // null = still in conversation; timestamp = left/kicked
    leftAt: timestamp('left_at'),
  },
  (table) => ({
    // A user can only appear once per conversation
    uniqueMember: uniqueIndex('uq_conversation_member').on(
      table.conversationId,
      table.userId,
    ),
    roleCheck: check(
      'ck_conversation_members_role',
      sql`${table.role} IN ('member', 'admin', 'owner')`,
    ),
    convIdx: index('idx_conv_members_conv_id').on(table.conversationId),
    userIdx: index('idx_conv_members_user_id').on(table.userId),
  }),
);
