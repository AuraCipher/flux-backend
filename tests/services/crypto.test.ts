import { describe, it, expect } from 'vitest';
import { CryptoService } from '../../src/services/crypto.service.js';

const crypto = new CryptoService();

describe('CryptoService', () => {
  describe('Password hashing', () => {
    it('hashPassword returns bcrypt hash with 12 rounds', async () => {
      const hash = await crypto.hashPassword('hello');
      expect(hash).toMatch(/^\$2[ab]\$12\$/);
    });

    it('verifyPassword returns true for correct password', async () => {
      const hash = await crypto.hashPassword('hello');
      const result = await crypto.verifyPassword('hello', hash);
      expect(result).toBe(true);
    });

    it('verifyPassword returns false for wrong password', async () => {
      const hash = await crypto.hashPassword('hello');
      const result = await crypto.verifyPassword('wrong', hash);
      expect(result).toBe(false);
    });
  });

  describe('JWT tokens', () => {
    const payload = { userId: '123e4567-e89b-12d3-a456-426614174000' };

    it('generateAccessToken returns a valid JWT', () => {
      const token = crypto.generateAccessToken(payload);
      expect(token.split('.')).toHaveLength(3);
    });

    it('verifyAccessToken returns original payload', () => {
      const token = crypto.generateAccessToken(payload);
      const decoded = crypto.verifyAccessToken(token);
      expect(decoded.userId).toBe(payload.userId);
    });

    it('verifyAccessToken throws on tampered token', () => {
      const token = crypto.generateAccessToken(payload) + 'x';
      expect(() => crypto.verifyAccessToken(token)).toThrow('Invalid access token');
    });

    it('generateRandomToken returns 64-char hex string', () => {
      const token = crypto.generateRandomToken();
      expect(token).toHaveLength(64);
      expect(/^[0-9a-f]+$/.test(token)).toBe(true);
    });

    it('generateRandomToken with custom length', () => {
      const token = crypto.generateRandomToken(16);
      expect(token).toHaveLength(32);
    });
  });
});
