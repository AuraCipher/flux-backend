import {
  pgTable,
  uuid,
  varchar,
  timestamp,
  check,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: varchar('type', { length: 10 }).notNull().default('dm'), // 'dm' | 'group'
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    typeCheck: check(
      'ck_conversations_type',
      sql`${table.type} IN ('dm', 'group')`,
    ),
    typeIdx: index('idx_conversations_type').on(table.type),
  }),
);
