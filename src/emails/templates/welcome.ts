import type { TemplateOptions } from './types.js';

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
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="x-apple-disable-message-reformatting">
    <title>Welcome to Flux</title>
    <style>
      body, table, td, p, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
      body {
        margin: 0 !important;
        padding: 0 !important;
        background: #f4f7fb;
        font-family: Arial, Helvetica, sans-serif;
        color: #111827;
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
        .hero-copy,
        .hero-art {
          display: block !important;
          width: 100% !important;
        }
        .headline {
          font-size: 36px !important;
          line-height: 42px !important;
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
        .feature-cell {
          display: block !important;
          width: 100% !important;
          border-right: 0 !important;
          border-bottom: 1px solid #e7edf5 !important;
        }
        .feature-cell:last-child {
          border-bottom: 0 !important;
        }
      }
    </style>
  </head>
  <body>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f5f7; width:100%;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <!--[if mso]><table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
          <table role="presentation" class="container" width="640" cellpadding="0" cellspacing="0" border="0" style="width:640px; max-width:640px; background:#ffffff; border:1px solid #eceff3; border-radius:26px; overflow:hidden; box-shadow:0 12px 24px rgba(15,23,42,0.04);">
            <tr>
              <td style="padding:20px 30px 10px; background:#ffffff;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="font-size:12px; line-height:18px; letter-spacing:2px; font-weight:700; color:#6b7280; text-transform:uppercase;">
                      Flux
                    </td>
                    <td align="right" style="font-size:11px; line-height:16px; color:#8a93a3; font-weight:700; letter-spacing:1px; text-transform:uppercase;">
                      welcome
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td class="mobile-padding" style="padding:20px 30px 12px; background:#ffffff;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td class="hero-copy stack" valign="middle" style="width:52%; padding-right:16px;">
                      <div style="font-size:11px; line-height:16px; letter-spacing:2.2px; text-transform:uppercase; color:#7b8797; font-weight:700; margin-bottom:12px;">
                        New account
                      </div>
                      <div class="headline" style="font-size:38px; line-height:44px; letter-spacing:-1.4px; font-weight:800; color:#111827; margin:0 0 16px;">
                        Your space<br>is ready.
                      </div>
                      <p style="margin:0 0 18px; font-size:15px; line-height:24px; color:#475467;">
                        Hi <strong style="color:#111827;">@${username}</strong>, your Flux account is live. Start your next conversation and enjoy a calmer space to stay close.
                      </p>

                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="button-wrap" style="margin-bottom:4px;">
                        <tr>
                          <td class="cta" bgcolor="#101828" style="background:#101828; border-radius:12px;">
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
              <td class="mobile-padding" style="padding:10px 30px 18px; background:#ffffff;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #eef2f6; border-bottom:1px solid #eef2f6; background:#fafbfc;">
                  <tr>
                    <td class="feature-cell" width="33.33%" valign="top" style="width:33.33%; padding:18px 14px 16px; border-right:1px solid #eef2f6;">
                      <div style="font-size:10px; line-height:15px; letter-spacing:1.8px; color:#8ea1ba; text-transform:uppercase; font-weight:700; margin-bottom:8px;">Chat</div>
                      <div style="font-size:13px; line-height:20px; color:#111827; font-weight:700;">Simple &amp; focused</div>
                    </td>
                    <td class="feature-cell" width="33.33%" valign="top" style="width:33.33%; padding:18px 14px 16px; border-right:1px solid #eef2f6;">
                      <div style="font-size:10px; line-height:15px; letter-spacing:1.8px; color:#8ea1ba; text-transform:uppercase; font-weight:700; margin-bottom:8px;">People</div>
                      <div style="font-size:13px; line-height:20px; color:#111827; font-weight:700;">Always close</div>
                    </td>
                    <td class="feature-cell" width="33.33%" valign="top" style="width:33.33%; padding:18px 14px 16px;">
                      <div style="font-size:10px; line-height:15px; letter-spacing:1.8px; color:#8ea1ba; text-transform:uppercase; font-weight:700; margin-bottom:8px;">AI</div>
                      <div style="font-size:13px; line-height:20px; color:#111827; font-weight:700;">By your side</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td class="mobile-padding" style="padding:0 30px 22px; background:#ffffff;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f7f9fb; border:1px solid #edf2f6; border-radius:16px;">
                  <tr>
                    <td style="padding:18px 20px; font-size:13px; line-height:22px; color:#475467;">
                      Welcome to the Flux family.<br>
                      <span style="font-weight:700; color:#101828;">— The Flux Team</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:18px 30px 24px; background:#f8fafc; border-top:1px solid #edf2f6;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="middle" style="font-size:11px; line-height:18px; letter-spacing:1.8px; text-transform:uppercase; color:#101828; font-weight:700;">
                      Flux
                    </td>
                    <td align="right" valign="middle" style="font-size:10px; line-height:16px; color:#7a8799;">
                      © ${year} Flux<br>
                      <a href="${appUrl}" style="color:#4c8dff; text-decoration:none;">Preferences</a>
                      &nbsp;&nbsp;·&nbsp;&nbsp;
                      <a href="${appUrl}" style="color:#4c8dff; text-decoration:none;">Support</a>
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
