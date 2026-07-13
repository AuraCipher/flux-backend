import {
  pgTable,
  uuid,
  text,
  varchar,
  boolean,
  timestamp,
  check,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { conversations } from './conversations.js';
import { users } from './users.js';

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    // 'text' | 'image' | 'system' (system = "X joined the group" etc.)
    type: varchar('type', { length: 10 }).notNull().default('text'),
    isDeleted: boolean('is_deleted').notNull().default(false),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    typeCheck: check(
      'ck_messages_type',
      sql`${table.type} IN ('text', 'image', 'system')`,
    ),
    convIdx: index('idx_messages_conversation_id').on(table.conversationId),
    senderIdx: index('idx_messages_sender_id').on(table.senderId),
    // For paginated queries newest-first
    convCreatedIdx: index('idx_messages_conv_created').on(
      table.conversationId,
      table.createdAt,
    ),
  }),
);

export const messageReads = pgTable(
  'message_reads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at').notNull().defaultNow(),
  },
  (table) => ({
    msgUserIdx: index('idx_message_reads_msg_user').on(
      table.messageId,
      table.userId,
    ),
  }),
);
