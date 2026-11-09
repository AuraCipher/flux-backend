import type { TemplateOptions } from './types.js';
import {
  transactionalEmailHtml,
  ctaButton,
  infoBox,
  sectionEyebrow,
  sectionHeadline,
  emailTokens,
} from './shell.js';

export function passwordResetEmailHtml(
  token: string,
  options: TemplateOptions,
): string {
  const resetUrl = `${options.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;

  const content = `
            <tr>
              <td class="mobile-padding" style="padding:28px 30px 8px; background:${emailTokens.contentBg};">
                ${sectionEyebrow('Password reset')}
                ${sectionHeadline('New password,<br>coming up.')}
                <p style="margin:0 0 22px; font-size:15px; line-height:24px; color:${emailTokens.body};">
                  We received a request to reset the password for your Flux account. Tap the button below to choose a new one.
                </p>

                ${ctaButton(resetUrl, 'Reset Password')}
              </td>
            </tr>

            <tr>
              <td class="mobile-padding" style="padding:16px 30px 8px; background:${emailTokens.contentBg};">
                <p style="margin:0; font-size:13px; line-height:20px; color:${emailTokens.muted};">
                  This link expires in <strong style="color:${emailTokens.ink};">15 minutes</strong> and works only once.
                </p>
              </td>
            </tr>

            <tr>
              <td class="mobile-padding" style="padding:14px 30px 26px; background:${emailTokens.contentBg};">
                ${infoBox(`If you didn't request this, you can safely ignore this email — your current password stays unchanged.`)}
              </td>
            </tr>`;

  return transactionalEmailHtml(
    { title: 'Reset your Flux password', headerLabel: 'password reset', content },
    options,
  );
}
