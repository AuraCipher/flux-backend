import { Resend } from 'resend';
import { config } from '../config/index.js';
import { logger } from '../lib/logger.js';
import {
  verificationEmailHtml,
  passwordResetEmailHtml,
  welcomeEmailHtml,
} from '../emails/index.js';

export interface SendResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

// ─── Resend client (lazy) ─────────────────────────────────────────────────────
// Set RESEND_API_KEY in your .env — get one at https://resend.com/api-keys
// Set RESEND_FROM to your verified sender, e.g. "Flux <noreply@flux.app>"
// ─────────────────────────────────────────────────────────────────────────────

let _resend: Resend | null = null;

function getResend(): Resend | null {
  if (_resend) return _resend;
  const apiKey = config.resendApiKey;
  if (!apiKey) {
    logger.warn('Email: RESEND_API_KEY not set — emails will be logged to console only');
    return null;
  }
  _resend = new Resend(apiKey);
  return _resend;
}

export function frontendUrlProductionWarning(
  nodeEnv: string,
  frontendUrl: string,
): string | null {
  if (nodeEnv !== 'production') return null;
  if (/^(https?:\/\/)?(localhost|127\.0\.0\.1)([:/]|$)/i.test(frontendUrl)) {
    return 'FRONTEND_URL points at localhost in production — verification and password-reset emails will contain unreachable links. Set FRONTEND_URL to the deployed frontend URL.';
  }
  return null;
}

export class EmailService {
  private readonly from: string;
  private readonly frontendUrl: string;
  private readonly webUrl: string;

  constructor() {
    // RESEND_FROM overrides legacy SMTP_FROM
    this.from = config.resendFrom || config.smtpFrom || 'Flux <noreply@flux.app>';
    this.frontendUrl = config.frontendUrl;
    this.webUrl = config.webUrl;
    const warning = frontendUrlProductionWarning(config.nodeEnv, this.frontendUrl);
    if (warning) {
      logger.warn({ frontendUrl: this.frontendUrl }, warning);
    }
  }

  private async sendMail(
    to: string,
    subject: string,
    html: string,
  ): Promise<SendResult> {
    const resend = getResend();

    // Dev fallback — just log the email when no API key is set
    if (!resend) {
      logger.info({ to, subject }, '[Email dev] Would have sent email (no RESEND_API_KEY)');
      return { success: true, messageId: 'dev-no-op' };
    }

    try {
      const { data, error } = await resend.emails.send({
        from: this.from,
        to,
        subject,
        html,
      });

      if (error) {
        logger.error({ error, to, subject }, 'Resend: failed to send email');
        return { success: false, error: error.message };
      }

      logger.info({ to, subject, messageId: data?.id }, 'Email sent via Resend');
      return { success: true, messageId: data?.id };
    } catch (err) {
      logger.error({ err, to, subject }, 'Resend: unexpected error');
      return { success: false, error: 'Failed to send email' };
    }
  }

  async sendVerificationEmail(to: string, token: string): Promise<SendResult> {
    const html = verificationEmailHtml(token, {
      frontendUrl: this.frontendUrl,
      verificationUrl: config.verificationUrl || undefined,
    });
    return this.sendMail(to, 'Verify your Flux email', html);
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<SendResult> {
    const html = passwordResetEmailHtml(token, { frontendUrl: this.frontendUrl });
    return this.sendMail(to, 'Reset your Flux password', html);
  }

  async sendWelcomeEmail(to: string, username: string): Promise<SendResult> {
    const html = welcomeEmailHtml(username, {
      frontendUrl: this.frontendUrl,
      webUrl: this.webUrl,
    });
    return this.sendMail(to, 'Welcome to Flux!', html);
  }
}

export const emailService = new EmailService();
