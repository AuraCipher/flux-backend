import nodemailer, { Transporter, SentMessageInfo } from 'nodemailer';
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

export class EmailService {
  private transporter: Transporter | null = null;
  private readonly from: string;
  private readonly frontendUrl: string;
  private readonly nodeEnv: string;

  constructor() {
    this.from = config.smtpFrom;
    this.frontendUrl = config.frontendUrl;
    this.nodeEnv = config.nodeEnv;
  }

  private async getTransporter(): Promise<Transporter> {
    if (this.transporter) return this.transporter;

    if (!config.smtpHost) {
      if (this.nodeEnv === 'test') {
        // Console logger for test — no real email
        this.transporter = nodemailer.createTransport({
          name: 'console',
          send: (
            mail: any,
            callback: (err: Error | null, info: SentMessageInfo) => void,
          ) => {
            logger.debug(
              { to: mail.data.to, subject: mail.data.subject },
              'Email logged (test)',
            );
            callback(null, {
              messageId: 'test-message-id',
              envelope: mail.data,
            });
          },
        }) as unknown as Transporter;
      } else {
        // Development: create Ethereal test account
        const testAccount = await nodemailer.createTestAccount();
        this.transporter = nodemailer.createTransport({
          host: 'smtp.ethereal.email',
          port: 587,
          secure: false,
          auth: {
            user: testAccount.user,
            pass: testAccount.pass,
          },
        });
        logger.info(
          { etherealUser: testAccount.user },
          'Using Ethereal email for development. View at https://ethereal.email/login',
        );
      }
    } else {
      // Production SMTP
      this.transporter = nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpSecure,
        auth: {
          user: config.smtpUser,
          pass: config.smtpPass,
        },
        pool: true,
        maxConnections: 5,
        rateDelta: 1000,
        rateLimit: 5,
      });
    }

    return this.transporter;
  }

  private async sendMail(
    to: string,
    subject: string,
    html: string,
  ): Promise<SendResult> {
    try {
      const transporter = await this.getTransporter();
      const info: SentMessageInfo = await transporter.sendMail({
        from: `"Flux" <${this.from}>`,
        to,
        subject,
        html,
      });

      logger.info(
        { to, subject, messageId: info.messageId },
        'Email sent successfully',
      );

      // Log Ethereal URL in development
      if (!config.smtpHost && this.nodeEnv !== 'test') {
        const previewUrl = nodemailer.getTestMessageUrl(info);
        if (previewUrl) {
          logger.info({ previewUrl }, 'Preview email at');
        }
      }

      return { success: true, messageId: info.messageId };
    } catch (error) {
      logger.error({ error, to, subject }, 'Failed to send email');
      return { success: false, error: 'Failed to send email' };
    }
  }

  async sendVerificationEmail(
    to: string,
    token: string,
  ): Promise<SendResult> {
    const html = verificationEmailHtml(token, {
      frontendUrl: this.frontendUrl,
      verificationUrl: config.verificationUrl || undefined,
    });
    return this.sendMail(to, 'Verify your Flux email', html);
  }

  async sendPasswordResetEmail(
    to: string,
    token: string,
  ): Promise<SendResult> {
    const html = passwordResetEmailHtml(token, {
      frontendUrl: this.frontendUrl,
    });
    return this.sendMail(to, 'Reset your Flux password', html);
  }

  async sendWelcomeEmail(
    to: string,
    username: string,
  ): Promise<SendResult> {
    const html = welcomeEmailHtml(username, {
      frontendUrl: this.frontendUrl,
    });
    return this.sendMail(to, 'Welcome to Flux!', html);
  }
}

export const emailService = new EmailService();
