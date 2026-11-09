import env from './env.js';

// ─── Application configuration ────────────────────────────────────────────────
// Raw env loading + zod validation + production hardening live in ./env.ts.
// This file maps the validated values to the shape the rest of the app uses,
// applying dev-only fallbacks.
// ──────────────────────────────────────────────────────────────────────────────

export const config = {
  port: parseInt(env.PORT, 10),
  nodeEnv: env.NODE_ENV,

  // ─── Database ───────────────────────────────────────────────────────────────
  databaseUrl: env.DATABASE_URL,
  databaseSsl: env.DATABASE_SSL === 'true',

  // ─── Auth ───────────────────────────────────────────────────────────────────
  // Dev fallback only — production hardening in env.ts rejects it.
  jwtSecret: env.JWT_SECRET || 'dev-secret-change-in-production',
  jwtRefreshSecret: env.JWT_REFRESH_SECRET || '',

  // ─── URLs ───────────────────────────────────────────────────────────────────
  // Where users' browsers go (verification / password-reset / email CTA links)
  frontendUrl: env.FRONTEND_URL || 'http://localhost:3000',
  // Hosted web app URL — base for images in emails (falls back to frontendUrl)
  webUrl: env.WEB_URL || env.FRONTEND_URL || '',
  // Optional override — used for the verify link only
  verificationUrl: env.VERIFICATION_URL || '',

  // ─── Email (Resend) ─────────────────────────────────────────────────────────
  resendApiKey: env.RESEND_API_KEY || '',
  resendFrom: env.RESEND_FROM || '',
  // Legacy SMTP keys kept for from-address fallback only — not used by ResendService
  smtpFrom: env.SMTP_FROM || 'noreply@flux.app',

  // ─── Push notifications (Firebase) ──────────────────────────────────────────
  firebaseServiceAccountJson: env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
};
