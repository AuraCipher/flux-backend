import {
  pgTable,
  uuid,
  varchar,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';

/**
 * Profile links (Task 05) — the items the user curates under the Links
 * section of Edit Profile. Every row belongs to exactly one user and is
 * removed with their account (ON DELETE cascade).
 */
export const profileLinks = pgTable(
  'profile_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    title: varchar('title', { length: 64 }).notNull(),
    url: varchar('url', { length: 500 }).notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('profile_links_user_id_idx').on(table.userId)],
);

/**
 * Profile banners (Task 05) — curated cards under the Banners section
 * ("Add music, profiles and more."). [kind] is one of the approved banner
 * types (enforced by a CHECK constraint in the migration): 'music',
 * 'profile' or 'other'.
 */
export const profileBanners = pgTable(
  'profile_banners',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    kind: varchar('kind', { length: 16 }).notNull(),
    title: varchar('title', { length: 64 }).notNull(),
    url: varchar('url', { length: 500 }).notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('profile_banners_user_id_idx').on(table.userId)],
);
