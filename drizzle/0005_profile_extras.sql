-- Task 05 — Profile editing fields: links, banners, gender, AI-generated-profile label

-- users: gender (optional, one of the approved option values or NULL =
-- never chosen) and the AI-generated-profile label toggle.
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "gender" varchar(32),
  ADD COLUMN IF NOT EXISTS "ai_generated_profile" boolean NOT NULL DEFAULT false;

-- Links: user-curated items under the Links section.
CREATE TABLE IF NOT EXISTS "profile_links" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "title" varchar(64) NOT NULL,
  "url" varchar(500) NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- Banners: curated cards ("Add music, profiles and more."). The kind is
-- constrained to the approved banner types.
CREATE TABLE IF NOT EXISTS "profile_banners" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "kind" varchar(16) NOT NULL,
  "title" varchar(64) NOT NULL,
  "url" varchar(500) NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "profile_banners_kind_check" CHECK ("kind" IN ('music', 'profile', 'other'))
);

-- Foreign keys — profile items die with their account.
ALTER TABLE "profile_links"
  ADD CONSTRAINT "profile_links_user_id_users_id_fk"
  FOREIGN KEY ("user_id")
  REFERENCES "users"("id")
  ON DELETE cascade;

ALTER TABLE "profile_banners"
  ADD CONSTRAINT "profile_banners_user_id_users_id_fk"
  FOREIGN KEY ("user_id")
  REFERENCES "users"("id")
  ON DELETE cascade;

-- Indexes for per-user lookups (profile GET / ownership-scoped CRUD).
CREATE INDEX IF NOT EXISTS "profile_links_user_id_idx"
  ON "profile_links"("user_id");

CREATE INDEX IF NOT EXISTS "profile_banners_user_id_idx"
  ON "profile_banners"("user_id");
