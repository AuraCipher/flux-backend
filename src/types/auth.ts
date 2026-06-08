export interface TokenPayload {
  userId: string;
}

export class JwtError extends Error {
  constructor(
    message: string,
    public code: 'TOKEN_EXPIRED' | 'TOKEN_INVALID' | 'TOKEN_MISSING',
  ) {
    super(message);
    this.name = 'JwtError';
  }
}
