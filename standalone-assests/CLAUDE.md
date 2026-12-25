# Flux — Project Master File

> **Flux — a social messaging app where real people talk and summon Aurex (AI) inline via @ai. Not a chatbot.**

---

## Quick Reference

| Field | Value |
|---|---|
| **Project** | Flux |
| **Root** | `/home/hasan/flux/` |
| **Stack** | Flutter + Node.js/Express + PostgreSQL + Drizzle ORM |
| **State** | Riverpod 2.x |
| **Navigation** | GoRouter |
| **Offline** | Hive |
| **Real-time** | WebSocket (ws) + Drizzle Realtime |
| **AI** | Direct APIs (Cloudflare/HuggingFace/Gemini/OpenRouter) |
| **Backend deploy** | Railway (free tier test, paid prod) |
| **Web deploy** | Vercel (optional, if web built) |
| **Auth** | Email + Username + Password + JWT |
| **Notifications** | Firebase Cloud Messaging (FCM) |

---

## Git Structure

Separate repositories — each with its own `main` branch, commits, and history.

```
flux/
├── backend/     → git init (origin: [backend repo URL])
├── mobile/      → git init (origin: [mobile repo URL])
├── execution/   → Plans only, not part of either repo
└── CLAUDE.md
```

**Commit after every phase completes.** All tests must pass before commit.

### Commit Message Format
```
Phase: [feature/phase-XX-name]

• [component]: What was built — specific and detailed
• [component]: Second change with rationale
• [component]: Third change

Backend changes:
• Created src/routes/auth.ts with signup/login/refresh endpoints
• Added JWT middleware with token refresh logic
• Set up Drizzle schema for users table with indexes

Frontend changes:
• Built SignUpScreen with email/username/password validation
• Added Riverpod auth provider with secure storage persistence

Tests:
• 12 tests covering signup validation, login error cases, token refresh
```

---

## Execution Plan Structure

Every feature lives under `execution/<feature>/` with numbered phase folders.
Each phase folder contains 4 files:

| File | Purpose |
|---|---|
| `overview.md` | Feature definition, summary, dependencies, deliverable |
| `plan.md` | Files to create/edit, architecture decisions, data flow |
| `process.md` | Step-by-step todos, Mermaid flow diagrams, validation |
| `tests.md` | Given/When/Then natural language test specs |

**One phase = one complete feature unit with full CRUD.** Nothing half-done.

---

## Full Execution Index

### 01. INFRASTRUCTURE — Foundation (5 phases)
```
execution/01-infrastructure/
├── phase-01-project-scaffold/       → Init backend + mobile, separate git inits
├── phase-02-database-foundation/    → Railway PostgreSQL, Drizzle config, migrations
├── phase-03-backend-foundation/     → Express shell, middleware, Pino logging, env
├── phase-04-test-infrastructure/    → Vitest, Flutter test helpers, CI workflows
└── phase-05-git-conventions/        → Branch strategy, commit templates, hooks
```

### 02. AUTH — Complete Auth System (17 phases)
```
execution/02-auth/
├── phase-01-backend-user-schema/       → Users, sessions, email_verifications, password_resets tables
├── phase-02-backend-crypto-service/    → bcrypt hashing, JWT issuance/refresh/verify
├── phase-03-backend-auth-middleware/   → Auth middleware, CORS, helmet, cookie parsing
├── phase-04-backend-signup/            → POST /auth/signup with Zod validation + rate limiting
├── phase-05-backend-email-service/     → SMTP/Resend integration, HTML templates
├── phase-06-backend-email-verification/→ Verify email token, resend verification
├── phase-07-backend-login/             → POST /auth/login (email OR username), JWT pair
├── phase-08-backend-forgot-password/   → Request reset, validate user, email token
├── phase-09-backend-reset-password/    → Validate token, update hash, invalidate sessions
├── phase-10-backend-profile/           → GET/PUT profile, change password, delete account
├── phase-11-backend-security-audit/    → Rate limiting prod, OWASP headers, sanitization
├── phase-12-flutter-auth-foundation/   → Riverpod providers, FlutterSecureStorage, Dio client
├── phase-13-flutter-auth-service/      → Dio interceptors, token refresh, error handling
├── phase-14-flutter-signup-screen/     → Sign-up screen with validation UX
├── phase-15-flutter-login-screen/      → Sign-in screen (email/username toggle)
├── phase-16-flutter-password-flow/     → Forgot password + reset password screens
└── phase-17-flutter-profile-screen/    → Profile screen, edit, change password, delete
```

### 03. APP-SHELL — Main Screen with Bottom Nav (1 phase)
```
execution/03-app-shell/
└── phase-01-main-shell/      → Bottom nav (Home, AI, Search, Ax, Profile), IndexedStack, GoRouter redirect
```

### 04. FRIENDS — Full Friend System (6 phases)
```
execution/04-friends/
├── phase-01-backend-friend-schema/     → friend_requests + friends tables
├── phase-02-backend-friend-request-api/→ Send/accept/decline/cancel requests
├── phase-03-backend-friend-list-api/   → List friends, unfriend, block/unblock
├── phase-04-backend-friend-search/     → Fuzzy search users by username
├── phase-05-flutter-friend-request-ui/ → Send request, incoming requests screen
└── phase-06-flutter-friend-list-ui/    → Friends list with status + unfriend
```

### 05. DMS — 1-on-1 Conversations (5 phases)
```
execution/05-dms/
├── phase-01-backend-dm-schema/         → Conversations (is_group=false) + members
├── phase-02-backend-dm-api/            → Create DM (idempotent), list, get, delete
├── phase-03-backend-dm-messages/       → Cursor pagination, clear chat, block
├── phase-04-flutter-dm-providers/      → Riverpod DM providers, unread count
└── phase-05-flutter-dm-inbox/          → Inbox screen with preview + badges
```

### 06. GROUPS — Full Group System (7 phases)
```
execution/06-groups/
├── phase-01-backend-group-schema/      → Groups (is_group=true), members with roles
├── phase-02-backend-group-create/      → Create group, auto-add creator as admin
├── phase-03-backend-group-invite/      → Invite/accept/decline pending invites
├── phase-04-backend-group-admin/       → Promote/demote, transfer ownership, delete
├── phase-05-backend-group-member-mgmt/ → Kick, leave, join requests
├── phase-06-backend-group-notifications/→ Group event push + in-app notifications
└── phase-07-flutter-group-screens/     → Create/info/member-list/invite UI
```

### 07. MESSAGING — Real-Time Chat (9 phases)
```
execution/07-messaging/
├── phase-01-backend-messages-schema/   → messages + reactions tables, Drizzle indexes
├── phase-02-backend-messages-api/      → Send, paginate (cursor), delete messages
├── phase-03-backend-realtime-ws/       → WebSocket per-conversation delivery
├── phase-04-backend-reactions-reply/   → Reactions CRUD, reply threading, edit
├── phase-05-backend-read-receipts/     → ✓→✓✓ tracking, last_read_at per member
├── phase-06-backend-media-upload/      → File/image upload, validation, thumbnails
├── phase-07-flutter-chat-screen-shell/ → Chat layout, header, input bar, reply bar
├── phase-08-flutter-message-bubbles/   → Mine/theirs/AI bubbles, reactions UI
└── phase-09-flutter-optimistic-send/   → Optimistic send, Hive offline, virtual window
```

### 08. NOTIFICATIONS — Instagram-Like (4 phases)
```
execution/08-notifications/
├── phase-01-backend-notification-schema/   → Device tokens + preferences + history tables
├── phase-02-backend-fcm-service/           → FCM push for messages/friend requests/groups
├── phase-03-backend-notification-prefs/    → Mute, quiet hours, per-type toggles
└── phase-04-flutter-notifications/         → In-app center, deep links, token registration
```

### 09. AI-CORE — @ai Mention System (8 phases)
```
execution/09-ai-core/
├── phase-01-backend-ai-gateway/        → Abstraction layer for all AI providers
├── phase-02-backend-context-tables/    → conversation_summaries + user_preferences
├── phase-03-backend-ai-mention/        → POST /ai/mention with L1-L5 context assembly
├── phase-04-backend-vibe-classifier/   → Pre-response mood/energy classifier
├── phase-05-backend-safety-layer/      → Hard block, prompt injection protection
├── phase-06-flutter-ai-ui/             → AI bubble, thinking indicator, @ai popup
└── phase-07-ai-integration-tests/      → End-to-end AI pipeline tests
```

### 10. IMAGE-GENERATION — 3-Tier Pipeline (6 phases)
```
execution/10-image-generation/
├── phase-01-backend-key-rotation/      → API key rotation service (80% threshold)
├── phase-02-backend-image-router/      → Cloudflare/HuggingFace/Gemini waterfall
├── phase-03-backend-image-api/         → POST /ai/image, prompt enhancement
├── phase-04-flutter-image-ui/          → @image tier picker, image bubble
└── phase-05-image-integration/         → End-to-end tests
```

### 11. AI-STYLES — Message Rewriting (3 phases)
```
execution/11-ai-styles/
├── phase-01-backend-styles-api/        → 12 moods + 3 translations API
├── phase-02-flutter-styles-screen/     → AI Styles screen with card states
└── phase-03-styles-integration/        → End-to-end tests
```

### 12. MEMORY-SYSTEM — Summaries & Recall (5 phases)
```
execution/12-memory-system/
├── phase-01-backend-summary-schema/    → Summary + thread_state tables
├── phase-02-backend-summary-gen/       → Fire-and-forget summary generation
├── phase-03-backend-recall/            → Urdu+English message recall (L5)
├── phase-04-backend-preference-learning/→ Passive preference signals
└── phase-05-memory-integration/        → End-to-end tests
```

### 13. CONVERSATION-SETTINGS — Full Settings (4 phases)
```
execution/13-conversation-settings/
├── phase-01-backend-settings-schema/   → Conversation context extension
├── phase-02-backend-settings-api/      → CRUD settings with overrides
├── phase-03-flutter-settings-page/     → Full settings page UI
└── phase-04-settings-integration/      → Spice confirmation + tests
```

### 14. PRESENCE — Online/Offline (3 phases)
```
execution/14-presence/
├── phase-01-backend-presence-ws/       → WebSocket presence + heartbeat
├── phase-02-flutter-presence-ui/       → Online dots, typing indicators
└── phase-03-presence-integration/      → End-to-end tests
```

### 15. CHATBOOK — Stories/Games/Notes (3 phases)
```
execution/15-chatbook/
├── phase-01-backend-chatbook-schema/   → chat_book_entries table
├── phase-02-backend-chatbook-api/      → CRUD entries
└── phase-03-flutter-chatbook-ui/       → Bottom sheet with 3 tabs
```

### 16. PROSPERITY — PUBG-Style Relationship Score (18 phases)
```
execution/16-prosperity/
├── phase-01-db-schema-core/            → user_prosperity + prosperity_events tables
├── phase-02-db-schema-stats/           → prosperity_stats + prosperity_privacy tables
├── phase-03-db-migration-rls/          → Full migration, RLS policies, access grants
├── phase-04-award-rpc/                 → award_prosperity() PostgreSQL SECURITY DEFINER
├── phase-05-tier-logic/                → getTierInfo() — 9 tiers (Bronze→Max)
├── phase-06-prosperity-api/            → GET /api/prosperity/:pairId (privacy-filtered)
├── phase-07-privacy-api/               → GET/PUT /api/prosperity/privacy
├── phase-08-event-classifier/          → detectEventType() — message/image/video/link/voice
├── phase-09-event-hooks/               → Wire award into messaging (1-on-1 only)
├── phase-10-anti-spam/                 → Rate limiter (10/min/pair) + 500ms dedup
├── phase-11-flutter-providers/         → Riverpod prosperity + privacy providers
├── phase-12-flutter-realtime/          → Live badge updates via WebSocket
├── phase-13-flutter-badge-widget/      → ProsperityBadge inline button
├── phase-14-flutter-modal/             → ProsperityModal with progress + stats
├── phase-15-flutter-privacy-ui/        → Toggle switches for score/detail visibility
├── phase-16-flutter-profile-section/   → Prosperity card on user profile
├── phase-17-online-notif-toggle/       → "Notify when online" toggle (modal + menu)
├── phase-18-online-notif-logic/        → Backend presence→notification logic
├── phase-19-backend-tests/             → 20+ integration tests
└── phase-20-frontend-tests/            → Widget + providers + integration tests
```

**Point values:** message=1, image=3, video=5, link=2, voice=4
**Tier thresholds:** Bronze(0) → Silver(1k) → Gold(5k) → Platinum(15k) → Diamond(50k) → Crown(150k) → Ace(300k) → Ace Master(600k) → Max(1M)
**Key rules:** Pairs only (no groups), never resets, privacy controls per-user, fire-and-forget hook

### 17. PROFILE — Chat Profiles (3 phases)
```
execution/17-profile/
├── phase-01-backend-profile-api/       → Profile endpoints
├── phase-02-flutter-profile-screen/    → Profile screen with actions
└── phase-03-profile-integration/       → Tests
```

### 19. SEARCH — User & Message Search (2 phases)
```
execution/19-search/
├── phase-01-backend-search-api/        → Fuzzy user search + message search
└── phase-02-flutter-search-ui/         → Search bar with debounce
```

### 18. SCALABILITY — Performance (4 phases)
```
execution/18-scalability/
├── phase-01-redis-cache/               → Redis setup, session/API cache
├── phase-02-query-optimization/        → N+1 audit, indexing, connection pooling
├── phase-03-load-testing/              → k6 scripts, bottleneck analysis
└── phase-04-monitoring/                → Pino logging, Grafana dashboard
```

### 20. DEPLOYMENT — Production Launch (3 phases)
```
execution/20-deployment/
├── phase-01-backend-deploy/            → Railway, Dockerfile, health checks
├── phase-02-web-deploy/                → Vercel deploy for Flutter Web
└── phase-03-production-launch/         → SSL, domain, monitoring, backup
```

### 21. RESEARCH-SIMULATION — Biomedical Research (6 phases)
```
execution/21-research-simulation/
├── phase-01-access-gate/            → research_access table, admin grant/revoke, gate middleware
├── phase-02-simulation-service/     → Groq fast screening + DeepSeek deep simulation pipeline
├── phase-03-image-batch/            → Frame builder + image count scaling + batch gen
├── phase-04-flowchart-renderer/     → Mermaid flowchart validator + Flutter renderer
├── phase-05-flutter-viewer/         → Sim toggle, sub-header, prompt input, results viewer
└── phase-06-admin-panel/            → Admin grant/revoke UI, user search, domain selection
```

**Research simulation:** Two-layer AI pipeline (Groq screen → DeepSeek deep sim), 4000-token research budget, multi-angle medical image generation via Modal FLUX, Mermaid flowchart rendering, admin-gated research access.

### Extended Phases in Existing Features

**08-ai-core** now has 8 phases:
- `phase-08-research-mode` — Token budget modes (chat=660, research=4000, recall=2660), Urdu/Roman-Urdu detection, thread-state topic-shift clearing

**09-image-generation** now has 6 phases:
- `phase-06-modal-flux` — Modal.com FLUX.1-dev deployment for medical illustration style images

**11-memory-system** (phase-02 updated):
- pg_cron trigger (every 2min) replaces setInterval for summary generation
- Thread state topic-shift detection (< 20% overlap clears state)

---

## Architecture Decisions

| Decision | Choice | Why |
|---|---|---|
| **Database** | PostgreSQL + Drizzle ORM | Full control, type-safe queries, no vendor lock-in |
| **Backend** | Node.js/Express | Largest ecosystem, WebSocket-native, easy debugging |
| **Frontend** | Flutter + Riverpod 2.x | Native perf, less boilerplate than Bloc, single codebase |
| **Navigation** | GoRouter | Official Flutter, type-safe, deep link support |
| **Auth** | Email + Username + Password + JWT | Simple, familiar, no OAuth dependency |
| **AI Gateway** | Direct provider APIs | Full control, no middleman, lower latency |
| **Real-time** | WebSocket (ws) + Drizzle | Ephemeral events offloaded from DB writes |
| **Offline** | Hive | Flutter-native, fast for key-value, LRU eviction |
| **Notifications** | Firebase Cloud Messaging | Industry standard, free, deep link support |
| **Deploy (BE)** | Railway | Simple deploy, Docker support, auto-scaling |
| **Deploy (Web)** | Vercel | Best Flutter Web hosting, auto-SSL |

---

## Development Workflow

### Per-Phase TDD Cycle
```
1. Read phase overview.md + plan.md + process.md + tests.md
2. Write tests first (failing)
3. Implement backend (Drizzle schema → API routes → service layer)
4. Implement frontend (Riverpod providers → screens → widgets)
5. Run tests — all pass
6. git add . && git commit -m "Phase: ..."
7. Move to next phase
```

### Branch Strategy
```
main → stable, deployable
  └── feat/phase-XX-name → branched for active work, merged on completion
```

### Running the Project
```bash
# Backend
cd backend && npm run dev

# Mobile
cd mobile && flutter run

# Tests
cd backend && npm test
cd mobile && flutter test
```

---

## Stack Reference

### Backend Dependencies
```json
{
  "express": "^4.21",
  "drizzle-orm": "^0.38",
  "postgres": "^3.4",
  "bcryptjs": "^2.4",
  "jsonwebtoken": "^9",
  "zod": "^3.24",
  "pino": "^9",
  "ws": "^8",
  "nodemailer": "^6",
  "firebase-admin": "^12"
}
```

### Flutter Dependencies
```yaml
dependencies:
  flutter_riverpod: ^3.3.1
  go_router: ^17.3.0
  dio: ^5.9.2
  flutter_secure_storage: ^10.3.1
  hive: ^4.0.0
  hive_flutter: ^2.0.0
  json_annotation: ^4.12.0
  freezed_annotation: ^3.1.0
  firebase_messaging: ^15.2.0
  cached_network_image: ^3.4.0
  connectivity_plus: ^6.1.0
```

---

## Credentials

**Git Author:** Hasan Shahid
**Git Email:** hassanshahid098890@gmail.com
