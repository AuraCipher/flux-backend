-- Phase 10 — Username change history table

CREATE TABLE IF NOT EXISTS "username_changes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "old_username" varchar(30) NOT NULL,
  "new_username" varchar(30) NOT NULL,
  "changed_at" timestamp NOT NULL DEFAULT now()
);

-- Foreign key constraint
ALTER TABLE "username_changes"
  ADD CONSTRAINT "username_changes_user_id_users_id_fk"
  FOREIGN KEY ("user_id")
  REFERENCES "users"("id")
  ON DELETE cascade;

-- Index for quick lookups by user
CREATE INDEX IF NOT EXISTS "username_changes_user_id_idx"
  ON "username_changes"("user_id");
