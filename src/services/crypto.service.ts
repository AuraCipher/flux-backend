import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { TokenPayload, JwtError } from '../types/auth.js';
import { config } from '../config/index.js';

const SALT_ROUNDS = 12;
const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';

export class CryptoService {
  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, SALT_ROUNDS);
  }

  async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  generateAccessToken(payload: TokenPayload): string {
    return jwt.sign(payload, config.jwtSecret, {
      expiresIn: ACCESS_TOKEN_EXPIRY,
    });
  }

  generateRefreshToken(payload: TokenPayload): string {
    const secret =
      process.env.JWT_REFRESH_SECRET || config.jwtSecret + '-refresh';
    return jwt.sign(payload, secret, { expiresIn: REFRESH_TOKEN_EXPIRY });
  }

  verifyAccessToken(token: string): TokenPayload {
    try {
      const payload = jwt.verify(token, config.jwtSecret) as TokenPayload;
      return payload;
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw new JwtError('Access token expired', 'TOKEN_EXPIRED');
      }
      throw new JwtError('Invalid access token', 'TOKEN_INVALID');
    }
  }

  verifyRefreshToken(token: string): TokenPayload {
    const secret =
      process.env.JWT_REFRESH_SECRET || config.jwtSecret + '-refresh';
    try {
      const payload = jwt.verify(token, secret) as TokenPayload;
      return payload;
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw new JwtError('Refresh token expired', 'TOKEN_EXPIRED');
      }
      throw new JwtError('Invalid refresh token', 'TOKEN_INVALID');
    }
  }

  generateRandomToken(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }
}

export const cryptoService = new CryptoService();
