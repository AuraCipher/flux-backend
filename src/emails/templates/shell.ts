import type { TemplateOptions } from './types.js';

/**
 * Shared design tokens for every transactional Flux email.
 * Change a token here and all templates follow — consistency by construction.
 *
 * Design language: flat, full-bleed white — no card, no gutters. Structure
 * comes from hairline rules and the shared header/footer chrome.
 */
export const emailTokens = {
  pageBg: '#ffffff',
  contentBg: '#ffffff',
  ink: '#111827',
  body: '#475467',
  muted: '#7b8797',
  faint: '#8a93a3',
  headerKicker: '#6b7280',
  ctaBg: '#101828',
  infoBg: '#f7f9fb',
  infoBorder: '#edf2f6',
  sectionBorder: '#eef2f6',
  footerBg: '#f8fafc',
  footerText: '#7a8799',
  link: '#4c8dff',
} as const;

export interface ShellContent {
  /** Document <title>. */
  title: string;
  /** Uppercase label at the right of the header row (e.g. "welcome", "verify"). */
  headerLabel: string;
  /** Body rows — everything between the header and the footer. */
  content: string;
  /** Optional raw CSS appended after the base rules. */
  extraStyles?: string;
  /** Optional raw CSS appended inside the shared mobile media query. */
  extraMediaStyles?: string;
}

/**
 * Dark primary CTA button — identical in every email.
 * Renders a full-width-on-mobile table wrapping an inline-block anchor.
 */
export function ctaButton(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="button-wrap">
                        <tr>
                          <td class="cta" bgcolor="${emailTokens.ctaBg}" style="background:${emailTokens.ctaBg}; border-radius:12px;">
                            <a href="${href}" style="display:inline-block; padding:13px 22px; font-size:13px; line-height:18px; font-weight:700; color:#ffffff; letter-spacing:0.2px; border-radius:12px;">
                              ${label}
                            </a>
                          </td>
                        </tr>
                      </table>`;
}

/** Soft info panel for secondary notes (expiry, safety hints). */
export function infoBox(html: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${emailTokens.infoBg}; border:1px solid ${emailTokens.infoBorder}; border-radius:16px;">
                  <tr>
                    <td style="padding:16px 20px; font-size:13px; line-height:22px; color:${emailTokens.body};">
                      ${html}
                    </td>
                  </tr>
                </table>`;
}

/** Section headline used by the transactional templates. */
export function sectionHeadline(text: string): string {
  return `<div style="font-size:30px; line-height:36px; letter-spacing:-1px; font-weight:800; color:${emailTokens.ink}; margin:0 0 14px;">
            ${text}
          </div>`;
}

/** Eyebrow kicker above the headline. */
export function sectionEyebrow(text: string): string {
  return `<div style="font-size:11px; line-height:16px; letter-spacing:2.2px; text-transform:uppercase; color:${emailTokens.muted}; font-weight:700; margin-bottom:12px;">
            ${text}
          </div>`;
}

/**
 * Shared document shell: doctype, head, styles, fluid white layout, header
 * row and footer row. Templates pass only their content — chrome stays
 * identical. No card: the email runs edge-to-edge on white, capped at 640px
 * of readable measure, with hairline rules instead of borders and shadows.
 */
export function transactionalEmailHtml(
  content: ShellContent,
  options: TemplateOptions,
): string {
  const appUrl = options.frontendUrl;
  const year = new Date().getFullYear();
  const t = emailTokens;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="x-apple-disable-message-reformatting">
    <title>${content.title}</title>
    <style>
      body, table, td, p, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
      body {
        margin: 0 !important;
        padding: 0 !important;
        background: ${t.pageBg};
        font-family: Arial, Helvetica, sans-serif;
        color: ${t.ink};
      }
      table {
        border-collapse: collapse;
      }
      img {
        border: 0;
        outline: none;
        text-decoration: none;
        display: block;
        max-width: 100%;
      }
      a {
        text-decoration: none;
      }
      ${content.extraStyles ?? ''}
      @media only screen and (max-width: 640px) {
        .container {
          width: 100% !important;
        }
        .mobile-padding {
          padding-left: 24px !important;
          padding-right: 24px !important;
        }
        .stack {
          display: block !important;
          width: 100% !important;
        }
        .button-wrap {
          display: block !important;
          width: 100% !important;
        }
        .cta {
          display: block !important;
          width: 100% !important;
          text-align: center !important;
        }
        ${content.extraMediaStyles ?? ''}
      }
    </style>
  </head>
  <body style="margin:0; padding:0; background:${t.pageBg}; font-family:Arial, Helvetica, sans-serif; color:${t.ink}; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${t.pageBg}; width:100%;">
      <tr>
        <td align="center">
          <!--[if mso]><table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
          <table role="presentation" class="container" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:640px; background:${t.contentBg};">
            <tr>
              <td class="mobile-padding" style="padding:20px 30px 16px; background:${t.contentBg}; border-bottom:1px solid ${t.sectionBorder};">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="font-size:12px; line-height:18px; letter-spacing:2px; font-weight:700; color:${t.headerKicker}; text-transform:uppercase;">
                      Flux
                    </td>
                    <td align="right" style="font-size:11px; line-height:16px; color:${t.faint}; font-weight:700; letter-spacing:1px; text-transform:uppercase;">
                      ${content.headerLabel}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            ${content.content}

            <tr>
              <td class="mobile-padding" style="padding:18px 30px 24px; background:${t.footerBg}; border-top:1px solid ${t.infoBorder};">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="middle" style="font-size:11px; line-height:18px; letter-spacing:1.8px; text-transform:uppercase; color:${t.ink}; font-weight:700;">
                      Flux
                    </td>
                    <td align="right" valign="middle" style="font-size:10px; line-height:16px; color:${t.footerText};">
                      © ${year} Flux<br>
                      <a href="${appUrl}" style="color:${t.link}; text-decoration:none;">Preferences</a>
                      &nbsp;&nbsp;·&nbsp;&nbsp;
                      <a href="${appUrl}" style="color:${t.link}; text-decoration:none;">Support</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
