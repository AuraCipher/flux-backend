import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || '',
  databaseSsl: process.env.DATABASE_SSL === 'true',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-in-production',

  // ─── Email (Resend) ───────────────────────────────────────────────────────
  // Legacy SMTP keys kept for smtpFrom fallback only — not used by ResendService
  smtpFrom: process.env.RESEND_FROM || process.env.SMTP_FROM || 'noreply@flux.app',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  verificationUrl: process.env.VERIFICATION_URL || '',
};
