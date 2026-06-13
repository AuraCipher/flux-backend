-- Phase 4.1 — Friend requests + friends tables

-- Friend requests table: tracks the full lifecycle of requests
CREATE TABLE IF NOT EXISTS "friend_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "sender_id" uuid NOT NULL,
  "receiver_id" uuid NOT NULL,
  "status" varchar(20) NOT NULL DEFAULT 'pending',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

-- Foreign keys to users table
ALTER TABLE "friend_requests"
  ADD CONSTRAINT "friend_requests_sender_id_users_id_fk"
  FOREIGN KEY ("sender_id")
  REFERENCES "users"("id")
  ON DELETE cascade;

ALTER TABLE "friend_requests"
  ADD CONSTRAINT "friend_requests_receiver_id_users_id_fk"
  FOREIGN KEY ("receiver_id")
  REFERENCES "users"("id")
  ON DELETE cascade;

-- Unique constraint: no duplicate requests between same pair
CREATE UNIQUE INDEX IF NOT EXISTS "uq_friend_requests_pair"
  ON "friend_requests"("sender_id", "receiver_id");

-- Indexes for fast lookups
CREATE INDEX IF NOT EXISTS "idx_friend_requests_sender"
  ON "friend_requests"("sender_id");

CREATE INDEX IF NOT EXISTS "idx_friend_requests_receiver"
  ON "friend_requests"("receiver_id");

-- Status constraint: only valid values
ALTER TABLE "friend_requests"
  ADD CONSTRAINT "ck_friend_requests_status"
  CHECK ("status" IN ('pending', 'accepted', 'declined', 'cancelled', 'blocked'));

-- Friends table: confirmed bidirectional friendships
CREATE TABLE IF NOT EXISTS "friends" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_a_id" uuid NOT NULL,
  "user_b_id" uuid NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- Foreign keys to users table
ALTER TABLE "friends"
  ADD CONSTRAINT "friends_user_a_id_users_id_fk"
  FOREIGN KEY ("user_a_id")
  REFERENCES "users"("id")
  ON DELETE cascade;

ALTER TABLE "friends"
  ADD CONSTRAINT "friends_user_b_id_users_id_fk"
  FOREIGN KEY ("user_b_id")
  REFERENCES "users"("id")
  ON DELETE cascade;

-- Unique constraint: one row per friend pair
CREATE UNIQUE INDEX IF NOT EXISTS "uq_friends_pair"
  ON "friends"("user_a_id", "user_b_id");

-- Indexes for fast lookups
CREATE INDEX IF NOT EXISTS "idx_friends_user_a"
  ON "friends"("user_a_id");

CREATE INDEX IF NOT EXISTS "idx_friends_user_b"
  ON "friends"("user_b_id");

-- Ordering constraint: user_a_id must be less than user_b_id
-- This ensures each pair appears exactly once
ALTER TABLE "friends"
  ADD CONSTRAINT "ck_friends_ordering"
  CHECK ("user_a_id" < "user_b_id");
