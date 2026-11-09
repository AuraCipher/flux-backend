import type { TemplateOptions } from './types.js';
import {
  transactionalEmailHtml,
  ctaButton,
  infoBox,
  sectionEyebrow,
  sectionHeadline,
  emailTokens,
} from './shell.js';

export function verificationEmailHtml(
  token: string,
  options: TemplateOptions,
): string {
  const baseUrl = options.verificationUrl || options.frontendUrl;
  const verificationUrl = `${baseUrl}/verify?token=${encodeURIComponent(token)}`;

  const content = `
            <tr>
              <td class="mobile-padding" style="padding:28px 30px 8px; background:${emailTokens.contentBg};">
                ${sectionEyebrow('Email verification')}
                ${sectionHeadline("Confirm it's you.")}
                <p style="margin:0 0 22px; font-size:15px; line-height:24px; color:${emailTokens.body};">
                  Thanks for signing up for Flux. Tap the button below to verify your email address and activate your account.
                </p>

                ${ctaButton(verificationUrl, 'Verify Email')}
              </td>
            </tr>

            <tr>
              <td class="mobile-padding" style="padding:16px 30px 8px; background:${emailTokens.contentBg};">
                <p style="margin:0; font-size:13px; line-height:20px; color:${emailTokens.muted};">
                  This link expires in <strong style="color:${emailTokens.ink};">24 hours</strong> and works only once.
                </p>
              </td>
            </tr>

            <tr>
              <td class="mobile-padding" style="padding:14px 30px 26px; background:${emailTokens.contentBg};">
                ${infoBox(`If you didn't create an account, you can safely ignore this email — no changes have been made.`)}
              </td>
            </tr>`;

  return transactionalEmailHtml(
    { title: 'Verify your Flux email', headerLabel: 'verify', content },
    options,
  );
}
