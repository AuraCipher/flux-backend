-- Flux: Messaging, Groups, Notifications, FCM Tokens
-- Migration 0004

-- Conversations (container for DM and group chats)
CREATE TABLE IF NOT EXISTS "conversations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "type" varchar(10) NOT NULL DEFAULT 'dm',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "ck_conversations_type" CHECK ("type" IN ('dm', 'group'))
);

-- Conversation members (who is in each conversation, with role)
CREATE TABLE IF NOT EXISTS "conversation_members" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL REFERENCES "conversations"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "role" varchar(10) NOT NULL DEFAULT 'member',
  "joined_at" timestamp NOT NULL DEFAULT now(),
  "left_at" timestamp,
  CONSTRAINT "ck_conversation_members_role" CHECK ("role" IN ('member', 'admin', 'owner'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_conversation_member" ON "conversation_members" ("conversation_id", "user_id");
CREATE INDEX IF NOT EXISTS "idx_conv_members_conv_id" ON "conversation_members" ("conversation_id");
CREATE INDEX IF NOT EXISTS "idx_conv_members_user_id" ON "conversation_members" ("user_id");

-- Messages
CREATE TABLE IF NOT EXISTS "messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL REFERENCES "conversations"("id") ON DELETE CASCADE,
  "sender_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "content" text NOT NULL,
  "type" varchar(10) NOT NULL DEFAULT 'text',
  "is_deleted" boolean NOT NULL DEFAULT false,
  "deleted_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "ck_messages_type" CHECK ("type" IN ('text', 'image', 'system'))
);
CREATE INDEX IF NOT EXISTS "idx_messages_conversation_id" ON "messages" ("conversation_id");
CREATE INDEX IF NOT EXISTS "idx_messages_sender_id" ON "messages" ("sender_id");
CREATE INDEX IF NOT EXISTS "idx_messages_conv_created" ON "messages" ("conversation_id", "created_at");

-- Message read receipts
CREATE TABLE IF NOT EXISTS "message_reads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "message_id" uuid NOT NULL REFERENCES "messages"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "read_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_message_reads_msg_user" ON "message_reads" ("message_id", "user_id");

-- Groups (1:1 with conversations of type='group')
CREATE TABLE IF NOT EXISTS "groups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL UNIQUE REFERENCES "conversations"("id") ON DELETE CASCADE,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" varchar(100) NOT NULL,
  "description" text,
  "avatar_url" varchar(500),
  "message_mode" varchar(15) NOT NULL DEFAULT 'everyone',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "ck_groups_message_mode" CHECK ("message_mode" IN ('everyone', 'admin_only'))
);
CREATE INDEX IF NOT EXISTS "idx_groups_owner_id" ON "groups" ("owner_id");

-- In-app notifications
CREATE TABLE IF NOT EXISTS "notifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "type" varchar(30) NOT NULL,
  "reference_id" uuid,
  "actor_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "title" varchar(100) NOT NULL,
  "body" text NOT NULL,
  "is_read" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "ck_notifications_type" CHECK ("type" IN ('friend_request', 'friend_accepted', 'message', 'group_invite', 'group_message', 'group_kick', 'group_role_change'))
);
CREATE INDEX IF NOT EXISTS "idx_notifications_user_id" ON "notifications" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_notifications_user_read" ON "notifications" ("user_id", "is_read");

-- FCM device tokens
CREATE TABLE IF NOT EXISTS "fcm_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token" varchar(512) NOT NULL,
  "device_id" varchar(200) NOT NULL,
  "platform" varchar(10) NOT NULL DEFAULT 'android',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "ck_fcm_tokens_platform" CHECK ("platform" IN ('android', 'ios', 'web'))
);
CREATE INDEX IF NOT EXISTS "idx_fcm_tokens_user_id" ON "fcm_tokens" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_fcm_tokens_device" ON "fcm_tokens" ("user_id", "device_id");
