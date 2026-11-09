import pino from 'pino';
import pinoHttp, { HttpLogger, type Options } from 'pino-http';
import type { SerializedRequest, SerializedResponse } from 'pino-std-serializers';
import env from '../config/env.js';

export type Logger = pino.Logger;

export const REDACTED = '[REDACTED]';

// Path-scoped redaction applied by pino itself. This covers fields that reach
// the logger outside the HTTP serializers (e.g. whole Express objects logged
// by some future call site). Hyphenated keys must use bracket notation.
const redactPaths: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["proxy-authorization"]',
  'req.headers["set-cookie"]',
  'req.headers["x-api-key"]',
  'req.headers["x-auth-token"]',
  'req.headers["x-access-token"]',
  'req.headers["x-refresh-token"]',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  'req.query.token',
  'req.query["access_token"]',
  'req.query["refresh_token"]',
  'req.body.password',
  'req.body.currentPassword',
  'req.body.newPassword',
  'req.body.token',
  'req.body.refreshToken',
];

export const pinoRedactOptions = {
  paths: redactPaths,
  censor: REDACTED,
};

/**
 * Header names that must never be logged with their real value. Matching is
 * case-insensitive and separator-insensitive via normalizeName, so
 * "X-API-Key", "X_Api_Key" and "xapikey" all match. Backend headers in use
 * are the standard `authorization`/`cookie`; all others are the commonly
 * used secret-header names, protected proactively.
 *
 * Entries must be stored in their normalized form.
 */
const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'cookie',
  'proxyauthorization',
  'setcookie',
  'xapikey',
  'xauthtoken',
  'xaccesstoken',
  'xrefreshtoken',
  'xcsrftoken',
]);

/** Query/header names that must never be logged with their real value.
 * Query keys are matched case-insensitively and with separator characters
 * stripped, so "access-token", "access_token" and "accessToken" all match.
 */

const SENSITIVE_QUERY_KEYS = new Set([
  'authorization',
  'apikey',
  'credential',
  'credentials',
  'passwd',
  'password',
  'pwd',
  'secret',
  'sessionid',
]);

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function isSensitiveParamName(name: string): boolean {
  const normalized = normalizeName(name);
  return normalized.endsWith('token') || SENSITIVE_QUERY_KEYS.has(normalized);
}

/**
 * Rewrites a request URL, replacing the value of every sensitive query
 * parameter with REDACTED while keeping the route, non-sensitive parameters,
 * duplicate keys and original key casing intact. Handles URL-encoded values,
 * because URLSearchParams decodes before we inspect and re-encodes after.
 * URLs without a query string are returned untouched.
 */
export function sanitizeRequestUrl(url?: string): string | undefined {
  if (typeof url !== 'string') return url;
  const queryIndex = url.indexOf('?');
  if (queryIndex === -1) return url;

  const base = url.slice(0, queryIndex);
  const parsed = new URLSearchParams(url.slice(queryIndex + 1));
  const sanitized = new URLSearchParams();
  let redactedAny = false;

  for (const [key, value] of parsed) {
    if (isSensitiveParamName(key)) {
      sanitized.append(key, REDACTED);
      redactedAny = true;
    } else {
      sanitized.append(key, value);
    }
  }

  if (!redactedAny) return url;
  const search = sanitized.toString();
  return search ? `${base}?${search}` : base;
}

function redactQueryValue(
  query: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> | undefined {
  if (!query) return query;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(query)) {
    out[key] = isSensitiveParamName(key) ? REDACTED : query[key];
  }
  return out;
}

function redactHeaderValues(
  headers: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> | undefined {
  if (!headers) return headers;
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(headers)) {
    out[name] = SENSITIVE_HEADER_KEYS.has(normalizeName(name))
      ? REDACTED
      : headers[name];
  }
  return out;
}

export interface SanitizedRequestRecord {
  id?: string;
  method?: string;
  url?: string;
  query?: Record<string, unknown>;
  params?: Record<string, string>;
  headers?: Record<string, unknown>;
  remoteAddress?: string;
  remotePort?: number;
}

export interface SanitizedResponseRecord {
  statusCode?: number | null;
  headers?: Record<string, unknown>;
}

export function safeReqSerializer(
  req: SerializedRequest,
): Partial<SanitizedRequestRecord> {
  return {
    id: req.id,
    method: req.method,
    url: sanitizeRequestUrl(req.url),
    query: redactQueryValue(req.query),
    params: req.params,
    headers: redactHeaderValues(req.headers),
    remoteAddress: req.remoteAddress,
    remotePort: req.remotePort,
  };
}

export function safeResSerializer(
  res: SerializedResponse,
): Partial<SanitizedResponseRecord> {
  return {
    statusCode: res.statusCode,
    headers: redactHeaderValues(res.headers),
  };
}

export function createHttpLoggerMiddleware(
  logInstance: pino.Logger = logger,
): HttpLogger {
  return pinoHttp({
    logger: logInstance,
    serializers: { req: safeReqSerializer, res: safeResSerializer },
    // Runtime API (pino-http/logger.js reads opts.serializers) but the
    // bundled pino-http 11.x type defs lose inherited LoggerOptions members,
    // so we must assert around the static type here.
  } as Options);
}

export const logger = pino({
  level: env.LOG_LEVEL,
  transport:
    env.NODE_ENV !== 'production'
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
  redact: pinoRedactOptions,
});
