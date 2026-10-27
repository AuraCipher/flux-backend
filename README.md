# Flux Backend

REST + WebSocket API for **Flux** — a real-time social messaging app (single users, DMs, groups, friends, inline AI mentions, notifications). Built with Express, TypeScript (ESM), PostgreSQL + Drizzle ORM, and `ws`. This repo is backend-only: see `../web/` (Next.js site) and `../mobile/` (Flutter app).

## Stack

| Layer | Choice |
|---|---|
| HTTP framework | Express 4 + helmet, CORS allowlist, cookie parsing |
| Language | TypeScript (NodeNext ESM), runs via `tsx` (dev) / `tsc` build (prod) |
| Database | PostgreSQL + Drizzle ORM (`drizzle-kit` migrations, type-safe queries) |
| Real-time | `ws` — same HTTP server, `noServer` + explicit `upgrade` handling (`src/ws/ws-server.ts`) |
| Auth | JWT access + refresh tokens; refresh token in an httpOnly `sameSite=strict` cookie; bcrypt password hashing |
| Email | Resend SDK — verification, password-reset, notification emails |
| Logging | pino + pino-http with secret redaction (`authorization`, cookies, `set-cookie`, token/password query params → `[REDACTED]`) |
| Rate limiting | per-route + global (express-rate-limit) |
| Push (optional) | Firebase Admin, lazily initialized from `FIREBASE_SERVICE_ACCOUNT_JSON`; boot-safe when unset |

## Getting started

Prerequisites: Node 20+ (22 recommended), PostgreSQL 14+.

```bash
cp .env.example .env        # then edit values (see table below)
createdb flux               # or any psql/roles name you prefer — must match DATABASE_URL
npm ci
npm run db:migrate          # applies schema via Drizzle
npm run dev                 # tsx watch → http://localhost:3000 (HTTP + WebSocket)
```

Handy if there is no local Postgres: `docker run -d --name flux-pg -p 5432:5432 -e POSTGRES_PASSWORD=<pw> postgres:16`.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | dev server with watch (`tsx`) |
| `npm run build` | compile TypeScript → `dist/` |
| `npm start` | run the production build (`node dist/index.js`) |
| `npm test` | run the Vitest suite once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm run db:generate` | generate Drizzle migration SQL from schema |
| `npm run db:migrate` | apply migrations (`tsx src/db/migrate.ts`; needs dev deps installed) |
| `npm run db:push` | push schema directly (dev only) |

## Environment variables

Set in `.env` (loaded by `dotenv` from the working directory). Full placeholders in `.env.example`.

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | HTTP + WebSocket on the same port |
| `NODE_ENV` | `development` | must be `production` for strict mode |
| `DATABASE_URL` | *(none)* | required — e.g. `postgres://user:pw@127.0.0.1:5432/flux` |
| `DATABASE_SSL` | `false` | local Postgres needs no SSL; cloud providers usually `true` |
| `JWT_SECRET` | dev fallback ⚠ | **required in production** — `openssl rand -hex 32` |
| `JWT_REFRESH_SECRET` | derived from `JWT_SECRET` | **set it separately in production** |
| `CORS_ORIGINS` | `*` only in dev | comma-separated allowlist, enforced **only** when `NODE_ENV=production` |
| `FRONTEND_URL` | `http://localhost:3000` | base origin used in email links |
| `VERIFICATION_URL` | *(empty)* | optional override for the email-verification link prefix |
| `RESEND_API_KEY` | *(none)* | without it, email sending is a no-op that still returns success (`Would have sent`) — never leave unset in production |
| `RESEND_FROM` | `noreply@flux.app` | must be a domain verified in your Resend dashboard |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | `60000` / `100` | global limiter; stricter per-route limits live in the route files |
| `MAX_BODY_SIZE` | `100kb` | JSON body cap |
| `AUDIT_LOG_ENABLED` | `true` | |
| `LOG_LEVEL` | `info` | |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | *(none)* | optional, single-line service-account JSON; push notifications stay silently disabled when unset |

## API surface

Mounted under `src/routes/`:

- `auth/` — signup, email verification (+ resend), login, forgot-password, reset-password (validate + submit), session/profile management
- `users` search (`user-search.ts`), friends (`friends.ts`, `friend-requests.ts`)
- conversations (`conversations.ts`), groups (`groups.ts`), messages (`messages.ts`)
- notifications (`notifications.ts`), `health.ts` — service/component health

WebSocket upgrade is attached to the same HTTP server in `src/ws/ws-server.ts`.

## Testing

`npm test` runs the Vitest suite (unit + integration via Supertest against the real Prisma–style route stack — no external services needed). Known-effort areas: email sending is exercised through the service layer without touching the network.

Note: outside this repository, the workspace keeps longer-running checklists in `execution/` (feature execution phases) and `docs/` (auth E2E verification reports).

## Deployment

Current target: single Oracle Cloud always-free VM hosting Nginx (TLS) → Node (systemd) → PostgreSQL (localhost only). The full runbook lives in the workspace at
`execution/20-deployment/phase-01-backend-deploy/vps-oracle.md` (Docker-free, code shipped via `rsync`; no GitHub push required for deploys).

Minimum production checklist:

1. `NODE_ENV=production`, strong `JWT_SECRET` **and** `JWT_REFRESH_SECRET`.
2. `CORS_ORIGINS` set to the exact deployed web origin.
3. `RESEND_API_KEY` + a verified sending domain in `RESEND_FROM`.
4. TLS in front of this service (the Next.js web app is HTTPS-only — plain HTTP would be blocked as mixed content).
