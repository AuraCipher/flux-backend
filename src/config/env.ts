import { z } from 'zod';
import dotenv from 'dotenv';

// ─── Env file layering ────────────────────────────────────────────────────────
// Which file is loaded depends on the environment the app starts in:
//
//   NODE_ENV=production  →  `.env` only           (production values)
//   NODE_ENV=test        →  no files at all — vitest.config.ts provides the
//                           full inline env, so tests never touch .env* files
//                           or the network
//   anything else (dev)  →  `.env` (base) + `.env.local` (local dev — wins)
//
// `override: true` on `.env.local` makes local dev values beat everything,
// including variables pre-injected by `tsx` (it auto-loads `.env`).
// ──────────────────────────────────────────────────────────────────────────────

if (process.env.NODE_ENV === 'production') {
  dotenv.config({ path: '.env' });
} else if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: '.env' });
  dotenv.config({ path: '.env.local', override: true });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // ─── Core ──────────────────────────────────────────────────────────────────
  // Optional — defaults to 3000.
  PORT: z.string().default('3000'),
  // Required. Postgres connection string.
  DATABASE_URL: z.string().url(),
  // Optional — set to 'true' only when the DB requires TLS (managed providers).
  DATABASE_SSL: z.enum(['true', 'false']).optional(),

  // ─── Auth ──────────────────────────────────────────────────────────────────
  // Required in production (min 32 chars — enforced by hardening below).
  // Dev falls back to a dev-only secret in config/index.ts.
  JWT_SECRET: z.string().min(1).optional(),
  // Optional — falls back to JWT_SECRET + '-refresh'.
  JWT_REFRESH_SECRET: z.string().optional(),

  // ─── URLs ──────────────────────────────────────────────────────────────────
  // Optional — where users' browsers go (verification / reset / email CTA links).
  // Falls back to http://localhost:3000.
  FRONTEND_URL: z.string().url().or(z.literal('')).optional(),
  // Optional — base for images used in emails. Falls back to FRONTEND_URL.
  WEB_URL: z.string().url().or(z.literal('')).optional(),
  // Optional — overrides FRONTEND_URL for the verify link only.
  VERIFICATION_URL: z.string().url().or(z.literal('')).optional(),

  // ─── Email (Resend) ────────────────────────────────────────────────────────
  // Optional — without a key, emails are logged to the console only.
  RESEND_API_KEY: z.string().optional(),
  // Optional — sender identity, e.g. 'Flux <noreply@flux.app>'.
  RESEND_FROM: z.string().optional(),
  // Legacy — kept as the from-address fallback only.
  SMTP_FROM: z.string().optional(),

  // ─── Push notifications (Firebase) ─────────────────────────────────────────
  // Optional — full service-account JSON on a single line. Without it,
  // push notifications are silently disabled.
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),

  // ─── Security / misc (all optional) ────────────────────────────────────────
  CORS_ORIGINS: z.string().optional(),
  RATE_LIMIT_WINDOW_MS: z.string().default('60000'),
  RATE_LIMIT_MAX: z.string().default('100'),
  MAX_BODY_SIZE: z.string().default('100kb'),
  AUDIT_LOG_ENABLED: z.enum(['true', 'false']).default('true'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  parsed.error.issues.forEach((issue) => {
    console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  });
  process.exit(1);
}

// ─── Production-only hardening (post-parse) ───────────────────────────────────
const data = parsed.data;

if (data.NODE_ENV === 'production') {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Reject known JWT_SECRET placeholders and short secrets in production
  const JWT_SECRET_PLACEHOLDERS = [
    'dev-secret-change-in-production',
    'change_me',
    'changeme',
    'replace_me',
    'replace-with',
    'replace_with',
    'your_secret',
    'default_secret',
    'secret_key',
    'test-secret',
    'test_secret',
  ];
  if (!data.JWT_SECRET) {
    errors.push('JWT_SECRET is required in production. Generate one: openssl rand -hex 64');
  } else {
    if (data.JWT_SECRET.length < 32) {
      errors.push(
        'JWT_SECRET must be at least 32 characters in production. Generate one: openssl rand -hex 64',
      );
    }
    const jwtLower = data.JWT_SECRET.toLowerCase();
    if (JWT_SECRET_PLACEHOLDERS.some((p) => jwtLower.includes(p))) {
      errors.push(
        'JWT_SECRET contains a known placeholder value. Generate a real secret: openssl rand -hex 64',
      );
    }
  }

  // Reject known placeholder connection strings (valid URL, fake creds)
  if (data.DATABASE_URL.includes('user:password@') || data.DATABASE_URL.includes('@host:')) {
    errors.push('DATABASE_URL still contains a placeholder value. Set the real production connection string.');
  }

  // Non-fatal production warnings
  if (!data.RESEND_API_KEY) {
    warnings.push('RESEND_API_KEY is not set — emails will only be logged to the console.');
  } else if (data.RESEND_API_KEY === 're_xxxxxxxxxxxx') {
    warnings.push('RESEND_API_KEY is still the placeholder value — real emails will fail.');
  }
  if (data.FRONTEND_URL && /localhost|127\.0\.0\.1/i.test(data.FRONTEND_URL)) {
    warnings.push(
      'FRONTEND_URL points at localhost in production — email links will be unreachable.',
    );
  }

  warnings.forEach((w) => console.warn(`⚠️  ${w}`));
  if (errors.length) {
    console.error('❌ Production configuration errors:');
    errors.forEach((e) => console.error(` - ${e}`));
    process.exit(1);
  }
}

export default data;
