import { describe, it, expect } from 'vitest';
import { frontendUrlProductionWarning } from '../../../src/services/email.service.js';

describe('frontendUrlProductionWarning', () => {
  it('warns when production uses localhost', () => {
    expect(frontendUrlProductionWarning('production', 'http://localhost:3000')).toMatch(
      /localhost in production/,
    );
  });

  it('warns when production uses an empty localhost-less loopback', () => {
    expect(frontendUrlProductionWarning('production', 'localhost')).toMatch(/localhost in production/);
  });

  it('warns when production uses 127.0.0.1', () => {
    expect(frontendUrlProductionWarning('production', 'http://127.0.0.1:9200')).toMatch(
      /localhost in production/,
    );
  });

  it('does not warn outside production', () => {
    expect(frontendUrlProductionWarning('development', 'http://localhost:3000')).toBeNull();
    expect(frontendUrlProductionWarning('test', 'http://localhost:3000')).toBeNull();
  });

  it('does not warn for production non-local hosts', () => {
    expect(frontendUrlProductionWarning('production', 'https://flux-app.vercel.app')).toBeNull();
    expect(frontendUrlProductionWarning('production', 'localhost2.app.example.com')).toBeNull();
  });
});
