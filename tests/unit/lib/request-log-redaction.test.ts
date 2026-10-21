import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import supertest from 'supertest';
import pino from 'pino';
import type { Express } from 'express';
import { sql } from 'drizzle-orm';

import { createApp } from '../../../src/index.js';
import {
  REDACTED,
  pinoRedactOptions,
  sanitizeRequestUrl,
  safeReqSerializer,
  safeResSerializer,
} from '../../../src/lib/logger.js';
import { db } from '../../../src/db/index.js';
import { users } from '../../../src/db/schema/index.js';
import { cryptoService } from '../../../src/services/crypto.service.js';

// Synthetic secrets only. None of these values may ever appear in log output.
const SYN_RESET_TOKEN = 'a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4';
const SYN_VERIFY_TOKEN = 'syn-verify-token-77zqx';
const SYN_ACCESS_JWT = 'Bearer syn-access-jwt-43xqz';
const SYN_COOKIE = 'refreshToken=syn-refresh-cookie-91mwd';
const SYN_PASSWORD = 'syn-password-58vkn';
const TEST_PASSWORD = 'Passw0rd!LogRedact';

interface LogLine {
  msg?: string;
  responseTime?: number;
  req?: Record<string, unknown>;
  res?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Creates a real Express app whose pino-http request logger writes into an
 * in-memory capture buffer, so every emitted log line can be inspected for
 * sensitive values.
 */
function createCapturedApp(): { app: Express; lines: LogLine[] } {
  const lines: LogLine[] = [];
  const destination = {
    write(str: string): void {
      lines.push(JSON.parse(str) as LogLine);
    },
  };
  const captureLogger = pino(
    { level: 'info', redact: pinoRedactOptions },
    destination as pino.DestinationStream,
  );
  return { app: createApp(captureLogger), lines };
}

function assertCapturedLine(lines: LogLine[], pathPart: string): LogLine {
  const entry = lines[lines.length - 1];
  if (!entry) throw new Error('no log line was captured');
  expect(String(entry.req?.url ?? '')).toContain(pathPart);
  // pino-http emits exactly one line per HTTP request.
  expect(lines.length).toBe(1);
  return entry;
}

function assertNoSecretsInLine(line: LogLine, secrets: string[]): void {
  const serialized = JSON.stringify(line);
  for (const secret of secrets) {
    expect(serialized).not.toContain(secret);
  }
}

describe('sanitizeRequestUrl', () => {
  it('returns URLs without a query string untouched', () => {
    expect(sanitizeRequestUrl('/auth/login')).toBe('/auth/login');
    expect(sanitizeRequestUrl(undefined)).toBeUndefined();
  });

  it('redacts the token value but preserves route and ordinary params', () => {
    const out = sanitizeRequestUrl(
      '/auth/reset-password/validate?token=syn-reset-token-a1&page=20',
    )!;
    expect(out.startsWith('/auth/reset-password/validate')).toBe(true);
    expect(out).toContain('page=20');
    const parsed = new URLSearchParams(out.split('?')[1]);
    expect(parsed.get('token')).toBe(REDACTED);
    expect(parsed.get('page')).toBe('20');
    expect(out).not.toContain('syn-reset-token-a1');
  });

  it('matches case variations of sensitive parameter names', () => {
    const out = sanitizeRequestUrl('/probe?Token=syn-tok-A1&normal=1')!;
    const parsed = new URLSearchParams(out.split('?')[1]);
    expect(parsed.get('Token')).toBe(REDACTED);
    expect(parsed.get('normal')).toBe('1');
    expect(out).not.toContain('syn-tok-A1');
  });

  it('matches separator variants like refresh_token / refresh-token', () => {
    const out = sanitizeRequestUrl(
      '/probe?refresh_token=syn-rt-B2&refresh-token=syn-rt-C3&ok=1',
    )!;
    const parsed = new URLSearchParams(out.split('?')[1]);
    expect(parsed.get('refresh_token')).toBe(REDACTED);
    expect(parsed.get('refresh-token')).toBe(REDACTED);
    expect(parsed.get('ok')).toBe('1');
    expect(out).not.toContain('syn-rt-B2');
    expect(out).not.toContain('syn-rt-C3');
  });

  it('redacts URL-encoded sensitive values and keeps duplicate keys', () => {
    const out = sanitizeRequestUrl(
      '/probe?token=a%20sec%2Fret&token=syn-dup-D4&keep=x',
    )!;
    const parts = out.split('?')[1].split('&');
    const tokenParts = parts.filter((p) => p.startsWith('token='));
    expect(tokenParts).toHaveLength(2);
    for (const part of tokenParts) {
      expect(new URLSearchParams(part).get('token')).toBe(REDACTED);
    }
    expect(out).toContain('keep=x');
    expect(out).not.toContain('sec');
    expect(out).not.toContain('syn-dup-D4');
  });

  it('covers common credential parameter names', () => {
    const out = sanitizeRequestUrl(
      '/probe?password=syn-pw-E5&apikey=syn-key-F6&secret=syn-sec-G7&safe=1',
    )!;
    const parsed = new URLSearchParams(out.split('?')[1]);
    expect(parsed.get('password')).toBe(REDACTED);
    expect(parsed.get('apikey')).toBe(REDACTED);
    expect(parsed.get('secret')).toBe(REDACTED);
    expect(parsed.get('safe')).toBe('1');
    expect(out).not.toContain('syn-pw-E5');
    expect(out).not.toContain('syn-key-F6');
    expect(out).not.toContain('syn-sec-G7');
  });
});

describe('safeReqSerializer', () => {
  it('redacts sensitive headers and query values, keeps diagnostics', () => {
    const out = safeReqSerializer({
      id: '15',
      method: 'GET',
      url: '/auth/reset-password/validate?token=syn-req-H8&page=4',
      query: { token: 'syn-req-H8', page: '4' },
      params: {},
      headers: {
        authorization: SYN_ACCESS_JWT,
        cookie: SYN_COOKIE,
        'user-agent': 'ua',
      },
      remoteAddress: '127.0.0.1',
      remotePort: 54321,
    } as never);
    expect(out.id).toBe('15');
    expect(out.method).toBe('GET');
    expect(out.url).not.toContain('syn-req-H8');
    expect(out.url).toContain('page=4');
    expect(out.query?.token).toBe(REDACTED);
    expect(out.query?.page).toBe('4');
    expect(out.headers?.authorization).toBe(REDACTED);
    expect(out.headers?.cookie).toBe(REDACTED);
    expect(out.headers?.['user-agent']).toBe('ua');
    expect(out.remoteAddress).toBe('127.0.0.1');
    expect(out.remotePort).toBe(54321);
    expect(JSON.stringify(out)).not.toContain('syn-req-H8');
  });

  it('handles absent query, params and headers', () => {
    const out = safeReqSerializer({ id: '1', method: 'GET', url: '/health' } as never);
    expect(out.url).toBe('/health');
    expect(out.query).toBeUndefined();
    expect(out.headers).toBeUndefined();
  });
});

describe('safeResSerializer', () => {
  it('redacts set-cookie but keeps status and other headers', () => {
    const out = safeResSerializer({
      statusCode: 200,
      headers: {
        'content-type': 'application/json',
        'set-cookie': ['refreshToken=syn-resp-J9'],
      },
    } as never);
    expect(out.statusCode).toBe(200);
    expect(out.headers?.['content-type']).toBe('application/json');
    expect(out.headers?.['set-cookie']).toBe(REDACTED);
    expect(JSON.stringify(out)).not.toContain('syn-resp-J9');
  });

  it('passes through a res without headers', () => {
    const out = safeResSerializer({ statusCode: 404 } as never);
    expect(out.statusCode).toBe(404);
    expect(out.headers).toBeUndefined();
  });
});

describe('pino redact layer — accidental whole-object logging', () => {
  it('never exposes passwords, tokens or auth headers from request objects', () => {
    const lines: LogLine[] = [];
    const destination = {
      write(str: string): void {
        lines.push(JSON.parse(str) as LogLine);
      },
    };
    const capture = pino(
      { level: 'error', redact: pinoRedactOptions },
      destination as pino.DestinationStream,
    );

    capture.error(
      {
        req: {
          url: '/auth/login',
          body: { password: SYN_PASSWORD, token: SYN_VERIFY_TOKEN },
          headers: { authorization: SYN_ACCESS_JWT },
        },
      },
      'whole-object',
    );

    expect(lines).toHaveLength(1);
    const entry = lines[0];
    const req = entry.req as Record<string, Record<string, unknown>>;
    expect(req.body.password).toBe(REDACTED);
    expect(req.body.token).toBe(REDACTED);
    expect(req.headers.authorization).toBe(REDACTED);
    assertNoSecretsInLine(entry, [SYN_PASSWORD, SYN_VERIFY_TOKEN, SYN_ACCESS_JWT]);
  });
});

describe('request logging redaction — end to end', () => {
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await cryptoService.hashPassword(TEST_PASSWORD);
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE users, sessions, email_verifications, password_resets CASCADE`,
    );
  });

  it('does not expose a raw reset token from a real validate request', async () => {
    const { app, lines } = createCapturedApp();
    const res = await supertest(app)
      .get('/auth/reset-password/validate')
      .query({ token: SYN_RESET_TOKEN, page: '20' })
      .set('Authorization', SYN_ACCESS_JWT)
      .set('Cookie', SYN_COOKIE);

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);

    const entry = assertCapturedLine(lines, '/auth/reset-password/validate');
    const req = entry.req as Record<string, unknown>;
    const reqUrl = String(req.url);
    const reqHeaders = req.headers as Record<string, unknown>;
    const reqQuery = req.query as Record<string, unknown>;

    expect(req.method).toBe('GET');
    expect(reqUrl).not.toContain(SYN_RESET_TOKEN);
    expect(reqUrl).toContain('page=20');
    expect(reqQuery.token).toBe(REDACTED);
    expect(reqQuery.page).toBe('20');
    // Sensitive authentication headers are never logged with real values.
    expect(reqHeaders.authorization).toBe(REDACTED);
    expect(reqHeaders.cookie).toBe(REDACTED);
    // Useful diagnostics survive: method, route, status, duration, request id.
    expect(entry.res?.statusCode).toBe(200);
    expect(typeof entry.responseTime).toBe('number');
    expect(req.id).toBeDefined();
    expect(entry.msg).toBe('request completed');

    assertNoSecretsInLine(entry, [
      SYN_RESET_TOKEN,
      SYN_ACCESS_JWT,
      SYN_COOKIE,
    ]);
  });

  it('does not expose a verification token or password from the body', async () => {
    const { app, lines } = createCapturedApp();
    const res = await supertest(app).post('/auth/verify-email').send({
      token: SYN_VERIFY_TOKEN,
      password: SYN_PASSWORD,
    });

    expect(res.status).toBe(400);

    const entry = assertCapturedLine(lines, '/auth/verify-email');
    expect(entry.req).not.toHaveProperty('body');
    expect(entry.res?.statusCode).toBe(400);

    assertNoSecretsInLine(entry, [SYN_VERIFY_TOKEN, SYN_PASSWORD]);
  });

  it('does not expose the refreshToken set-cookie from a login response', async () => {
    const { app, lines } = createCapturedApp();
    await db.insert(users).values({
      email: 'logredact@flux.test',
      username: 'logredactu1',
      passwordHash,
      isVerified: true,
    });

    const res = await supertest(app)
      .post('/auth/login')
      .send({ login: 'logredact@flux.test', password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    const setCookie = res.headers['set-cookie'] as string[];
    const cookieValue = setCookie[0].split(';')[0].split('=')[1];
    expect(cookieValue).toBeTruthy();

    const entry = assertCapturedLine(lines, '/auth/login');
    const resHeaders = entry.res?.headers as Record<string, unknown>;
    expect(resHeaders['set-cookie']).toBe(REDACTED);

    assertNoSecretsInLine(entry, [
      cookieValue,
      TEST_PASSWORD,
      SYN_PASSWORD,
    ]);
  });

  it('keeps ordinary query parameters on a plain request', async () => {
    const { app, lines } = createCapturedApp();
    const res = await supertest(app).get('/__redaction_probe').query({
      foo: 'bar',
      baz: '7',
      page: '1',
    });

    expect(res.status).toBe(404);

    const entry = assertCapturedLine(lines, '/__redaction_probe');
    const reqQuery = entry.req?.query as Record<string, unknown>;
    expect(reqQuery.foo).toBe('bar');
    expect(reqQuery.baz).toBe('7');
    expect(reqQuery.page).toBe('1');
    expect(String(entry.req?.url)).toContain('foo=bar');
    expect(entry.res?.statusCode).toBe(404);
  });
});
