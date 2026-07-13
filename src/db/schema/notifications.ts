import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  check,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.js';

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // What triggered this notification
    type: varchar('type', { length: 30 }).notNull(),
    // ID of the thing being referenced (requestId, messageId, groupId etc.)
    referenceId: uuid('reference_id'),
    // Who performed the action (sender of request, message, invite etc.)
    actorId: uuid('actor_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    title: varchar('title', { length: 100 }).notNull(),
    body: text('body').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    typeCheck: check(
      'ck_notifications_type',
      sql`${table.type} IN ('friend_request', 'friend_accepted', 'message', 'group_invite', 'group_message', 'group_kick', 'group_role_change')`,
    ),
    userIdx: index('idx_notifications_user_id').on(table.userId),
    userReadIdx: index('idx_notifications_user_read').on(
      table.userId,
      table.isRead,
    ),
  }),
);

export const fcmTokens = pgTable(
  'fcm_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: varchar('token', { length: 512 }).notNull(),
    // Unique device identifier (platform + device fingerprint)
    deviceId: varchar('device_id', { length: 200 }).notNull(),
    platform: varchar('platform', { length: 10 }).notNull().default('android'), // 'android' | 'ios'
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    platformCheck: check(
      'ck_fcm_tokens_platform',
      sql`${table.platform} IN ('android', 'ios', 'web')`,
    ),
    userIdx: index('idx_fcm_tokens_user_id').on(table.userId),
    // Each device has one token per user
    uniqueDevice: index('uq_fcm_tokens_device').on(table.userId, table.deviceId),
  }),
);
