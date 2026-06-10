import type { TemplateOptions } from './types.js';

export function verificationEmailHtml(
  token: string,
  options: TemplateOptions,
): string {
  const baseUrl = options.verificationUrl || options.frontendUrl;
  const verificationUrl = `${baseUrl}/verify?token=${encodeURIComponent(token)}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="x-apple-disable-message-reformatting">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>Verify your Flux email</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <style>
    table { border-collapse: collapse; }
    .outer-table { width: 100%; max-width: 600px; }
  </style>
  <![endif]-->
  <style type="text/css">
    @media only screen and (max-width: 600px) {
      .email-container { width: 100% !important; max-width: 100% !important; }
      .email-padding { padding: 24px 16px !important; }
      .email-body-padding { padding: 24px 20px !important; }
      .email-footer-padding { padding: 16px 20px !important; }
      .email-button { display: block !important; width: 100% !important; padding: 16px 0 !important; text-align: center !important; font-size: 18px !important; }
      .email-header-title { font-size: 24px !important; }
      .email-body-text { font-size: 16px !important; }
      .email-footer-text { font-size: 11px !important; }
    }
    @media only screen and (max-width: 400px) {
      .email-padding { padding: 16px 12px !important; }
      .email-body-padding { padding: 20px 16px !important; }
      .email-header-title { font-size: 22px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;">
    <tr>
      <td align="center" style="padding:40px 16px;">
        <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" align="center"><tr><td><![endif]-->
        <table role="presentation" class="email-container" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">
          <tr>
            <td class="email-padding" style="padding:40px 40px 20px;text-align:center;background:linear-gradient(135deg,#14b8a6,#0d9488);">
              <h1 class="email-header-title" style="color:#ffffff;font-size:28px;margin:0;font-weight:700;letter-spacing:-0.5px;">Flux</h1>
              <p style="color:rgba(255,255,255,0.9);font-size:16px;margin:8px 0 0;line-height:1.4;">Verify your email address</p>
            </td>
          </tr>
          <tr>
            <td class="email-body-padding" style="padding:40px;">
              <p class="email-body-text" style="font-size:16px;color:#334155;line-height:1.6;margin:0 0 20px;">Thanks for signing up! Click the button below to verify your email address and start using Flux.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:20px 0;">
                    <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${verificationUrl}" style="height:48px;v-text-anchor:middle;width:200px;" arcsize="16%" stroke="f" fillcolor="#14b8a6"><w:anchorlock/><center><![endif]-->
                    <a href="${verificationUrl}" class="email-button" style="display:inline-block;padding:14px 36px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;mso-hide:all;">Verify Email</a>
                    <!--[if mso]></center></v:roundrect><![endif]-->
                  </td>
                </tr>
              </table>
              <p style="font-size:14px;color:#94a3b8;margin:20px 0 0;text-align:center;">This link expires in <strong>24 hours</strong>.</p>
              <p style="font-size:14px;color:#94a3b8;margin:8px 0 0;text-align:center;">If you didn't create an account, you can safely ignore this email.</p>
            </td>
          </tr>
          <tr>
            <td class="email-footer-padding" style="padding:20px 40px;border-top:1px solid #e2e8f0;">
              <p class="email-footer-text" style="font-size:12px;color:#94a3b8;margin:0;text-align:center;">Flux &mdash; Real conversations, real people.</p>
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
