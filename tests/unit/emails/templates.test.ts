import { describe, it, expect } from 'vitest';
import {
  verificationEmailHtml,
  passwordResetEmailHtml,
  welcomeEmailHtml,
} from '../../../src/emails/templates/index.js';

const options = { frontendUrl: 'http://localhost:5173' };

describe('Email templates', () => {
  describe('verificationEmailHtml', () => {
    it('should include the verification token in the URL', () => {
      const html = verificationEmailHtml('abc123token', options);
      expect(html).toContain('/verify?token=abc123token');
      expect(html).toContain('Verify Email');
    });

    it('should encode special characters in token', () => {
      const html = verificationEmailHtml(
        'token+with/special?chars',
        options,
      );
      expect(html).toContain('token%2Bwith%2Fspecial%3Fchars');
      expect(html).toContain('/verify?token=');
    });

    it('should mention 24 hour expiry', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).toContain('24 hours');
    });

    it('should contain Flux branding', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).toContain('Flux');
    });

    it('should contain responsive @media queries for mobile', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).toContain('@media only screen');
      expect(html).toContain('max-width: 640px');
      expect(html).toContain('.cta');
    });

    it('should have fluid container with max-width constraint', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).toContain('max-width:640px');
      expect(html).toMatch(/width="?100%"?/);
    });

    it('should prevent iOS auto-zoom on mobile', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).toContain('-webkit-text-size-adjust:100%');
    });

    it('should use the shared CTA button sizing', () => {
      const html = verificationEmailHtml('token', options);
      expect(html).toContain('padding:13px 22px');
      expect(html).toContain('font-size:13px');
    });
  });

  describe('passwordResetEmailHtml', () => {
    it('should include the reset token in the URL', () => {
      const html = passwordResetEmailHtml('reset-token-123', options);
      expect(html).toContain('/reset-password?token=reset-token-123');
      expect(html).toContain('Reset Password');
    });

    it('should mention the correct 15-minute expiry', () => {
      const html = passwordResetEmailHtml('token', options);
      expect(html).toContain('15 minutes');
      expect(html).not.toContain('1 hour');
    });

    it('should warn about unauthorized requests', () => {
      const html = passwordResetEmailHtml('token', options);
      expect(html).toContain("didn't request");
    });

    it('should point the reset link at the configured frontend URL', () => {
      const html = passwordResetEmailHtml('sometoken', {
        frontendUrl: 'https://example.test',
      });
      expect(html).toContain('https://example.test/reset-password?token=sometoken');
    });

    it('should URL-encode the token inside the link', () => {
      const html = passwordResetEmailHtml('a/b+cd', options);
      expect(html).toContain('/reset-password?token=a%2Fb%2Bcd');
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

  describe('cross-template consistency', () => {
    const renderAll = () => [
      verificationEmailHtml('tok', options),
      passwordResetEmailHtml('tok', options),
      welcomeEmailHtml('user', options),
    ];

    it('all templates should be valid HTML with doctype', () => {
      renderAll().forEach((html) => {
        expect(html.trim().startsWith('<!DOCTYPE html>')).toBe(true);
      });
    });

    it('all templates should include responsive @media queries', () => {
      renderAll().forEach((html) => {
        expect(html).toContain('@media only screen');
        expect(html).toContain('max-width:');
        expect(html).toMatch(/width="?100%"?/);
        expect(html).toContain('-webkit-text-size-adjust');
      });
    });

    it('all templates should have iOS viewport meta tag', () => {
      renderAll().forEach((html) => {
        expect(html).toContain('x-apple-disable-message-reformatting');
        expect(html).toContain('viewport');
      });
    });

    it('all templates should have MSO conditional wrapping for Outlook', () => {
      renderAll().forEach((html) => {
        expect(html).toContain('<!--[if mso]>');
        expect(html).toContain('<![endif]-->');
      });
    });

    it('all templates should share the same fluid flat container', () => {
      renderAll().forEach((html) => {
        expect(html).toContain('width:100%; max-width:640px;');
        // No card chrome — flat full-bleed design.
        expect(html).not.toContain('border-radius:26px');
        expect(html).not.toContain('box-shadow:0 12px');
        expect(html).not.toContain('#eceff3');
        expect(html).not.toContain('#f4f5f7');
      });
    });

    it('all templates should share the same flat white page', () => {
      renderAll().forEach((html) => {
        expect(html).toContain('background:#ffffff');
        expect(html).toContain('border-bottom:1px solid #eef2f6');
      });
    });

    it('all templates should share the same dark CTA treatment', () => {
      renderAll().forEach((html) => {
        expect(html).toContain('bgcolor="#101828"');
        expect(html).toContain('padding:13px 22px');
        expect(html).toContain('border-radius:12px');
      });
    });

    it('all templates should share the same header and footer chrome', () => {
      renderAll().forEach((html) => {
        expect(html).toContain('Preferences');
        expect(html).toContain('Support');
        expect(html).toContain(`© ${new Date().getFullYear()} Flux`);
        expect(html).toContain('letter-spacing:2px');
      });
    });

    it('all templates should share the same flat info note, no panel chrome', () => {
      renderAll().forEach((html) => {
        expect(html).toContain('border-top:1px solid #eef2f6');
        expect(html).not.toContain('background:#f7f9fb');
        expect(html).not.toContain('border-radius:16px');
        expect(html).not.toContain('background:#f8fafc');
      });
    });
  });
});
