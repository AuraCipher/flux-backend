export interface TemplateOptions {
  frontendUrl: string;
  verificationUrl?: string;
  /** Base URL of the hosted web app — used for images in emails (WEB_URL, falls back to frontendUrl). */
  webUrl?: string;
}
