import helmet from 'helmet';
import { securityConfig } from '../../config/security.js';
import { config } from '../../config/index.js';

export function createSecurityHeaders() {
  const directives: Record<string, (string | boolean)[]> = {
    ...securityConfig.cspDirectives,
  };

  if (config.nodeEnv === 'production') {
    directives['report-uri'] = ['/csp-report'];
  }

  return helmet({
    contentSecurityPolicy: {
      directives,
    },

    strictTransportSecurity:
      config.nodeEnv === 'production'
        ? {
            maxAge: securityConfig.hstsMaxAge,
            includeSubDomains: securityConfig.hstsIncludeSubDomains,
            preload: securityConfig.hstsPreload,
          }
        : false,

    contentTypeOptions: { nosniff: true },
    frameguard: { action: 'deny' },
    hidePoweredBy: true,
    xssFilter: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
}
