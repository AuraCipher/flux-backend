# Security Audit Checklist — Flux Backend

## OWASP Top 10 (2021) Coverage

| # | Category | Status | Mitigation |
|---|----------|--------|------------|
| A01 | Broken Access Control | ✅ Covered | JWT auth on all protected endpoints, session revocation on password change, `authenticate` middleware on profile/change-password routes |
| A02 | Cryptographic Failures | ✅ Covered | bcrypt (12 rounds) for passwords, SHA-256 for reset tokens, JWT with HS256, httpOnly cookies for refresh tokens |
| A03 | Injection | ✅ Covered | Zod validation on all inputs, parameterized queries via Drizzle ORM, CSP headers prevent script injection |
| A04 | Insecure Design | ✅ Covered | Rate limiting (global + per-endpoint), proper error messages (no enumeration), audit logging |
| A05 | Security Misconfiguration | ✅ Covered | helmet with strict CSP/HSTS/XFO, `hidePoweredBy`, CORS origin whitelist, error sanitizer strips stacks in prod |
| A06 | Vulnerable Components | ⚠️ Partial | Dependencies monitored via npm audit. Manual review needed before production deployment. |
| A07 | Identification/Auth Failures | ✅ Covered | Login rate limiting, token rotation on refresh, session revocation, breach detection on reset-password |
| A08 | Data Integrity Failures | ✅ Covered | JWT signature verification on every request, refresh tokens cannot be forged |
| A09 | Security Logging Failures | ✅ Covered | Audit logging for auth events (LOGIN_SUCCESS, LOGIN_FAILURE, PASSWORD_CHANGE, etc.), structured Pino logs |
| A10 | SSRF | ⚠️ Partial | No outbound fetch to user-supplied URLs in current codebase. Image URLs stored as data only. |

---

## Endpoint Security Coverage

| Endpoint | Auth | Rate Limit | Validation | Audit |
|----------|------|------------|------------|-------|
| `POST /auth/signup` | None | Global (100/min) | Zod | ✅ SIGNUP |
| `POST /auth/verify-email` | None | Global (100/min) | Zod | ✅ EMAIL_VERIFICATION |
| `POST /auth/resend-verification` | None | Global (100/min) | Zod | ✅ EMAIL_VERIFICATION |
| `POST /auth/login` | None | Login (10/min) + Global | Zod | ✅ LOGIN_SUCCESS/FAILURE |
| `POST /auth/refresh` | Cookie | Global (100/min) | Cookie | ✅ TOKEN_REFRESH |
| `POST /auth/logout` | Cookie | Global (100/min) | Cookie | ✅ LOGOUT |
| `POST /auth/forgot-password` | None | Email (3/15min) + IP (10/15min) + Global | Zod | ✅ FORGOT_PASSWORD |
| `POST /auth/reset-password` | None | Global (100/min) | Zod | ✅ RESET_PASSWORD |
| `GET /auth/reset-password/validate` | None | Global (100/min) | Query Zod | — |
| `GET /auth/profile` | JWT Bearer | Global (100/min) | — | — |
| `PUT /auth/profile` | JWT Bearer | Global (100/min) | Zod | ✅ PROFILE_UPDATE |
| `GET /auth/profile/username-history` | JWT Bearer | Global (100/min) | — | — |
| `POST /auth/change-password` | JWT Bearer | Global (100/min) | Zod | ✅ PASSWORD_CHANGE |
| `DELETE /auth/profile` | JWT Bearer | Global (100/min) | Zod | ✅ ACCOUNT_DELETE |
| `POST /auth/recover` | None | Global (100/min) | Zod | ✅ ACCOUNT_RECOVER |

---

## Response Header Checklist

| Header | Value | Present |
|--------|-------|---------|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; ...` | ✅ |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains; preload` (prod only) | ✅ |
| `X-Content-Type-Options` | `nosniff` | ✅ |
| `X-Frame-Options` | `DENY` | ✅ |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | ✅ |
| `X-Powered-By` | Absent | ✅ |

---

## Pre-Production Checklist

- [ ] Run `npm audit` and resolve all critical/high vulnerabilities
- [ ] Verify CSP doesn't block legitimate Flutter web assets (`style-src 'unsafe-inline'`, `connect-src 'self'`)
- [ ] Set `JWT_SECRET` to 64+ char random value
- [ ] Set `JWT_REFRESH_SECRET` to 64+ char random value (different from JWT_SECRET)
- [ ] Configure `CORS_ORIGINS` with comma-separated production frontend URL(s)
- [ ] Set `RATE_LIMIT_MAX` as appropriate for expected traffic
- [ ] Set `NODE_ENV=production` to enable HSTS and error sanitization
- [ ] Verify error responses don't include `stack` in production
- [ ] Test rate limiting with a load test (see integration tests)
- [ ] Verify all 15 endpoints return expected security headers
