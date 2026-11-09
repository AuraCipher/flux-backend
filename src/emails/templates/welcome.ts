import type { TemplateOptions } from './types.js';
import { transactionalEmailHtml, infoBox, emailTokens } from './shell.js';

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

export function welcomeEmailHtml(
  username: string,
  options: TemplateOptions,
): string {
  const appUrl = options.frontendUrl;
  // Base URL for images hosted on the web app (WEB_URL, falls back to FRONTEND_URL)
  const webUrl = options.webUrl || options.frontendUrl;
  const heroImage = joinUrl(webUrl, '/flux-app-tilt.png');

  const content = `
            <tr>
              <td class="mobile-padding" style="padding:20px 30px 12px; background:${emailTokens.cardBg};">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td class="hero-copy stack" valign="middle" style="width:52%; padding-right:16px;">
                      <div style="font-size:11px; line-height:16px; letter-spacing:2.2px; text-transform:uppercase; color:${emailTokens.muted}; font-weight:700; margin-bottom:12px;">
                        New account
                      </div>
                      <div class="headline" style="font-size:38px; line-height:44px; letter-spacing:-1.4px; font-weight:800; color:${emailTokens.ink}; margin:0 0 16px;">
                        Your space<br>is ready.
                      </div>
                      <p style="margin:0 0 18px; font-size:15px; line-height:24px; color:${emailTokens.body};">
                        Hi <strong style="color:${emailTokens.ink};">@${username}</strong>, your Flux account is live. Start your next conversation and enjoy a calmer space to stay close.
                      </p>

                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="button-wrap" style="margin-bottom:4px;">
                        <tr>
                          <td class="cta" bgcolor="${emailTokens.ctaBg}" style="background:${emailTokens.ctaBg}; border-radius:12px;">
                            <a href="${appUrl}" style="display:inline-block; padding:13px 22px; font-size:13px; line-height:18px; font-weight:700; color:#ffffff; letter-spacing:0.2px; border-radius:12px;">
                              Open Flux
                            </a>
                          </td>
                        </tr>
                      </table>
                    </td>

                    <td class="hero-art stack" valign="middle" style="width:48%;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:transparent;">
                        <tr>
                          <td align="center" style="padding:0;">
                            <div style="display:inline-block; width:100%; max-width:270px; background:#050b12; border:1px solid rgba(255,255,255,0.06); border-radius:22px; box-shadow:0 18px 28px rgba(15,23,42,0.10); overflow:hidden; transform:rotate(-5deg); -webkit-transform:rotate(-5deg);">
                              <div style="height:220px; overflow:hidden; background:#050b12;">
                                <img src="${heroImage}" alt="Flux dark chat interface" width="270" style="display:block; width:270px; max-width:100%; height:auto; margin:0 auto; object-fit:cover; object-position:center 0; transform:scale(1.16) translateY(-7%); -webkit-transform:scale(1.16) translateY(-7%);">
                              </div>
                            </div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td class="mobile-padding" style="padding:10px 30px 18px; background:${emailTokens.cardBg};">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${emailTokens.sectionBorder}; border-bottom:1px solid ${emailTokens.sectionBorder}; background:#fafbfc;">
                  <tr>
                    <td class="feature-cell" width="33.33%" valign="top" style="width:33.33%; padding:18px 14px 16px; border-right:1px solid ${emailTokens.sectionBorder};">
                      <div style="font-size:10px; line-height:15px; letter-spacing:1.8px; color:#8ea1ba; text-transform:uppercase; font-weight:700; margin-bottom:8px;">Chat</div>
                      <div style="font-size:13px; line-height:20px; color:${emailTokens.ink}; font-weight:700;">Simple &amp; focused</div>
                    </td>
                    <td class="feature-cell" width="33.33%" valign="top" style="width:33.33%; padding:18px 14px 16px; border-right:1px solid ${emailTokens.sectionBorder};">
                      <div style="font-size:10px; line-height:15px; letter-spacing:1.8px; color:#8ea1ba; text-transform:uppercase; font-weight:700; margin-bottom:8px;">People</div>
                      <div style="font-size:13px; line-height:20px; color:${emailTokens.ink}; font-weight:700;">Always close</div>
                    </td>
                    <td class="feature-cell" width="33.33%" valign="top" style="width:33.33%; padding:18px 14px 16px;">
                      <div style="font-size:10px; line-height:15px; letter-spacing:1.8px; color:#8ea1ba; text-transform:uppercase; font-weight:700; margin-bottom:8px;">AI</div>
                      <div style="font-size:13px; line-height:20px; color:${emailTokens.ink}; font-weight:700;">By your side</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td class="mobile-padding" style="padding:0 30px 22px; background:${emailTokens.cardBg};">
                ${infoBox(
                  `Welcome to the Flux family.<br>\n                      <span style="font-weight:700; color:${emailTokens.ctaBg};">— The Flux Team</span>`,
                )}
              </td>
            </tr>`;

  const extraMediaStyles = `
        .hero-copy,
        .hero-art {
          display: block !important;
          width: 100% !important;
        }
        .headline {
          font-size: 36px !important;
          line-height: 42px !important;
        }
        .feature-cell {
          display: block !important;
          width: 100% !important;
          border-right: 0 !important;
          border-bottom: 1px solid ${emailTokens.sectionBorder} !important;
        }
        .feature-cell:last-child {
          border-bottom: 0 !important;
        }
  `;

  return transactionalEmailHtml(
    {
      title: 'Welcome to Flux',
      headerLabel: 'welcome',
      content,
      extraMediaStyles,
    },
    options,
  );
}
