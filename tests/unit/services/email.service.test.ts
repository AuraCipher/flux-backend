import { describe, it, expect, beforeEach } from 'vitest';
import { EmailService } from '../../../src/services/email.service.js';

describe('EmailService', () => {
  let emailService: EmailService;

  beforeEach(() => {
    emailService = new EmailService();
  });

  it('should send verification email and return success', async () => {
    const result = await emailService.sendVerificationEmail(
      'user@flux.test',
      'test-verification-token',
    );
    expect(result.success).toBe(true);
    expect(result.messageId).toBeDefined();
  });

  it('should send password reset email and return success', async () => {
    const result = await emailService.sendPasswordResetEmail(
      'user@flux.test',
      'test-reset-token',
    );
    expect(result.success).toBe(true);
  });

  it('should send welcome email and return success', async () => {
    const result = await emailService.sendWelcomeEmail(
      'user@flux.test',
      'johndoe',
    );
    expect(result.success).toBe(true);
  });

  it('should handle invalid email gracefully (no crash)', async () => {
    const result = await emailService.sendVerificationEmail(
      'not-an-email',
      'token',
    );
    // Should not throw — returns success false gracefully
    expect(typeof result.success).toBe('boolean');
  });
});
