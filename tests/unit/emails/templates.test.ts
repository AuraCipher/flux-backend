import { describe, it, expect } from 'vitest';
import {
  verificationEmailHtml,
  passwordResetEmailHtml,
  welcomeEmailHtml,
} from '../../../src/emails/templates.js';

const options = { frontendUrl: 'http://localhost:5173' };

describe('Email templates', () => {
  describe('verificationEmailHtml', () => {
    it('should include the verification token in the URL', () => {
      const html = verificationEmailHtml('abc123token', options);
      expect(html).toContain('/verify-email?token=abc123token');
      expect(html).toContain('Verify Email');
    });

    it('should encode special characters in token', () => {
      const html = verificationEmailHtml(
        'token+with/special?chars',
        options,
      );
      expect(html).toContain('token%2Bwith%2Fspecial%3Fchars');
    });

    it('should mention 24 hour expiry', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).toContain('24 hours');
    });

    it('should contain Flux branding', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).toContain('Flux');
    });

    it('should not contain <style> tags (inline only)', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).not.toMatch(/<style[^>]*>/);
    });
  });

  describe('passwordResetEmailHtml', () => {
    it('should include the reset token in the URL', () => {
      const html = passwordResetEmailHtml('reset-token-123', options);
      expect(html).toContain('/reset-password?token=reset-token-123');
      expect(html).toContain('Reset Password');
    });

    it('should mention 1 hour expiry', () => {
      const html = passwordResetEmailHtml('token', options);
      expect(html).toContain('1 hour');
    });

    it('should warn about unauthorized requests', () => {
      const html = passwordResetEmailHtml('token', options);
      expect(html).toContain("didn't request");
    });
  });

  describe('welcomeEmailHtml', () => {
    it('should include the username', () => {
      const html = welcomeEmailHtml('johndoe', options);
      expect(html).toContain('@johndoe');
    });

    it('should have a link to the app', () => {
      const html = welcomeEmailHtml('johndoe', options);
      expect(html).toContain('http://localhost:5173');
    });
  });

  it('all templates should be valid HTML with doctype', () => {
    const verification = verificationEmailHtml('tok', options);
    const reset = passwordResetEmailHtml('tok', options);
    const welcome = welcomeEmailHtml('user', options);

    [verification, reset, welcome].forEach((html) => {
      expect(html.trim().startsWith('<!DOCTYPE html>')).toBe(true);
    });
  });
});
