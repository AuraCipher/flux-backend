export interface TemplateOptions {
  frontendUrl: string;
}

export function verificationEmailHtml(
  token: string,
  options: TemplateOptions,
): string {
  const verificationUrl = `${options.frontendUrl}/verify-email?token=${encodeURIComponent(token)}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
</head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;">
    <tr>
      <td align="center" style="padding:40px 20px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:40px 40px 20px;text-align:center;background:linear-gradient(135deg,#14b8a6,#0d9488);">
              <h1 style="color:#ffffff;font-size:28px;margin:0;font-weight:700;">Flux</h1>
              <p style="color:rgba(255,255,255,0.9);font-size:16px;margin:8px 0 0;">Verify your email address</p>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:16px;color:#334155;line-height:1.6;margin:0 0 20px;">Thanks for signing up! Click the button below to verify your email address and start using Flux.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:20px 0;">
                    <a href="${verificationUrl}" style="display:inline-block;padding:14px 36px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Verify Email</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px;color:#94a3b8;margin:20px 0 0;text-align:center;">This link expires in <strong>24 hours</strong>.</p>
              <p style="font-size:14px;color:#94a3b8;margin:8px 0 0;text-align:center;">If you didn't create an account, you can safely ignore this email.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px;border-top:1px solid #e2e8f0;">
              <p style="font-size:12px;color:#94a3b8;margin:0;text-align:center;">Flux &mdash; Real conversations, real people.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function passwordResetEmailHtml(
  token: string,
  options: TemplateOptions,
): string {
  const resetUrl = `${options.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
</head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;">
    <tr>
      <td align="center" style="padding:40px 20px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:40px 40px 20px;text-align:center;background:linear-gradient(135deg,#f59e0b,#d97706);">
              <h1 style="color:#ffffff;font-size:28px;margin:0;font-weight:700;">Flux</h1>
              <p style="color:rgba(255,255,255,0.9);font-size:16px;margin:8px 0 0;">Password Reset Request</p>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:16px;color:#334155;line-height:1.6;margin:0 0 20px;">We received a request to reset your Flux password. Click the button below to create a new password.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:20px 0;">
                    <a href="${resetUrl}" style="display:inline-block;padding:14px 36px;background-color:#f59e0b;color:#ffffff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Reset Password</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px;color:#94a3b8;margin:20px 0 0;text-align:center;">This link expires in <strong>1 hour</strong>.</p>
              <p style="font-size:14px;color:#dc2626;margin:8px 0 0;text-align:center;">If you didn't request this, please ignore this email and secure your account.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px;border-top:1px solid #e2e8f0;">
              <p style="font-size:12px;color:#94a3b8;margin:0;text-align:center;">Flux &mdash; Real conversations, real people.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function welcomeEmailHtml(
  username: string,
  options: TemplateOptions,
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
</head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;">
    <tr>
      <td align="center" style="padding:40px 20px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:40px 40px 20px;text-align:center;background:linear-gradient(135deg,#14b8a6,#0d9488);">
              <h1 style="color:#ffffff;font-size:28px;margin:0;font-weight:700;">Welcome, @${username}!</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:16px;color:#334155;line-height:1.6;margin:0 0 20px;">Your Flux account is ready. Start messaging your friends, create groups, and make real connections.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:20px 0;">
                    <a href="${options.frontendUrl}" style="display:inline-block;padding:14px 36px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">Open Flux</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px;color:#94a3b8;margin:20px 0 0;text-align:center;">Need help? Reply to this email or check our FAQ.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px;border-top:1px solid #e2e8f0;">
              <p style="font-size:12px;color:#94a3b8;margin:0;text-align:center;">Flux &mdash; Real conversations, real people.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
