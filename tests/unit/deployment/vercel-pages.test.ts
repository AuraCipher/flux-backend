import { describe, it, expect } from 'vitest';
import path from 'path';
import fs from 'fs';

const pagesRoot = path.join(process.cwd(), '..', 'vercel-pages');

function readPagesFile(name: string): string {
  return fs.readFileSync(path.join(pagesRoot, name), 'utf-8');
}

describe('vercel-pages deployment config', () => {
  it('maps both verification and reset routes in vercel.json', () => {
    const config = JSON.parse(readPagesFile('vercel.json')) as {
      rewrites: Array<{ source: string; destination: string }>;
    };
    expect(config.rewrites).toContainEqual({
      source: '/verify',
      destination: '/verify.html',
    });
    expect(config.rewrites).toContainEqual({
      source: '/reset-password',
      destination: '/reset-password.html',
    });
  });

  it('keeps the reset page pointing at the existing backend contract', () => {
    const html = readPagesFile('reset-password.html');
    expect(html).toContain('"/auth/reset-password"');
    expect(html).toContain('/auth/reset-password/validate?token=');
    expect(html).toContain('token: TOKEN,');
    expect(html).toContain('password: password,');
  });

  it('collects a new password and its confirmation', () => {
    const html = readPagesFile('reset-password.html');
    expect(html).toContain('id="password-input"');
    expect(html).toContain('id="confirm-input"');
    expect(html).toContain('Create a new password');
  });

  it('mirrors backend password policy messages verbatim', () => {
    const html = readPagesFile('reset-password.html');
    expect(html).toContain('Password must be at least 8 characters');
    expect(html).toContain('Password must be under 128 characters');
    expect(html).toContain('Password must contain at least one uppercase letter');
    expect(html).toContain('Password must contain at least one lowercase letter');
    expect(html).toContain('Password must contain at least one digit');
    expect(html).toContain('Passwords do not match');
  });

  it('displays useful invalid and expired token states', () => {
    const html = readPagesFile('reset-password.html');
    expect(html).toContain('Invalid reset link. No token found.');
    expect(html).toContain('This reset link is invalid or has expired');
  });

  it('never logs token or password values', () => {
    const html = readPagesFile('reset-password.html');
    expect(html).not.toContain('console.log');
    expect(html).not.toContain('console.debug');
  });

  it('keeps the verify page and its API_BASE switch intact', () => {
    const verifyHtml = readPagesFile('verify.html');
    expect(verifyHtml).toContain('"/auth/verify-email"');
    expect(verifyHtml).toContain('https://api.flux.app');
    const resetHtml = readPagesFile('reset-password.html');
    expect(resetHtml).toContain('https://api.flux.app');
  });
});
