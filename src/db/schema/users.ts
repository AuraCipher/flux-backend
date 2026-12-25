import {
  pgTable,
  uuid,
  varchar,
  boolean,
  timestamp,
  text,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: varchar('username', { length: 30 }).notNull().unique(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  displayName: varchar('display_name', { length: 100 }),
  avatarUrl: varchar('avatar_url', { length: 500 }),
  bio: text('bio'),
  isVerified: boolean('is_verified').notNull().default(false),
  isDeleted: boolean('is_deleted').notNull().default(false),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),

  // Task 05 — profile editing fields.
  // gender stores one of the approved option values ('female', 'male',
  // 'non_binary', 'prefer_not_to_say') or NULL when the user never chose
  // — nobody is forced to pick a value.
  gender: varchar('gender', { length: 32 }),
  // 'AI-generated profile' label the user opted into on their profile.
  aiGeneratedProfile: boolean('ai_generated_profile').notNull().default(false),
});
