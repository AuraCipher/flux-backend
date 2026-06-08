-- Auth Phase 01 — Schema upgrades for existing tables

-- users: add bio, soft-delete columns
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bio" text;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_deleted" boolean DEFAULT false NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp;

-- sessions: replace device_info with user_agent, add is_revoked
ALTER TABLE "sessions" DROP COLUMN IF EXISTS "device_info";
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "user_agent" varchar(500);
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "is_revoked" boolean DEFAULT false NOT NULL;

-- email_verifications: add is_used
ALTER TABLE "email_verifications" ADD COLUMN IF NOT EXISTS "is_used" boolean DEFAULT false NOT NULL;

-- password_resets: replace user_id FK with email, add is_used
ALTER TABLE "password_resets" DROP CONSTRAINT IF EXISTS "password_resets_user_id_users_id_fk";
ALTER TABLE "password_resets" DROP COLUMN IF EXISTS "user_id";
ALTER TABLE "password_resets" DROP COLUMN IF EXISTS "used_at";
ALTER TABLE "password_resets" ADD COLUMN IF NOT EXISTS "email" varchar(255) NOT NULL DEFAULT '';
ALTER TABLE "password_resets" ADD COLUMN IF NOT EXISTS "is_used" boolean DEFAULT false NOT NULL;

-- Add performance indexes
CREATE INDEX IF NOT EXISTS "users_email_idx" ON "users"("email");
CREATE INDEX IF NOT EXISTS "users_username_idx" ON "users"("username");
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions"("user_id");
CREATE INDEX IF NOT EXISTS "sessions_refresh_token_idx" ON "sessions"("refresh_token");
CREATE INDEX IF NOT EXISTS "email_verifications_token_idx" ON "email_verifications"("token");
CREATE INDEX IF NOT EXISTS "password_resets_token_idx" ON "password_resets"("token");
CREATE INDEX IF NOT EXISTS "password_resets_email_idx" ON "password_resets"("email");

-- Remove default from password_resets.email after migration
ALTER TABLE "password_resets" ALTER COLUMN "email" DROP DEFAULT;
