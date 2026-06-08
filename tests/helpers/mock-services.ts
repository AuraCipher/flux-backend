import { vi } from 'vitest';

export function createMockEmailService() {
  return {
    sendVerificationEmail: vi.fn().mockResolvedValue({ success: true }),
    sendPasswordResetEmail: vi.fn().mockResolvedValue({ success: true }),
  };
}

export function createMockCryptoService() {
  return {
    hash: vi.fn().mockResolvedValue('$2b$10$mocked_hash'),
    compare: vi.fn().mockResolvedValue(true),
    generateToken: vi.fn().mockReturnValue('mock-token-abc123'),
  };
}
