import { pgTable, uuid, varchar, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users.js';

export const usernameChanges = pgTable('username_changes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  oldUsername: varchar('old_username', { length: 30 }).notNull(),
  newUsername: varchar('new_username', { length: 30 }).notNull(),
  changedAt: timestamp('changed_at').notNull().defaultNow(),
});
