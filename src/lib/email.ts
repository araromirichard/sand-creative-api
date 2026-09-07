import { Resend } from "resend";
import { env, mailConfigured } from "../env.js";

const resend = mailConfigured ? new Resend(env.RESEND_API_KEY) : null;

export interface SendMailOptions {
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: { filename: string; content: Buffer }[];
}

export async function sendMail(opts: SendMailOptions): Promise<{ id: string | null; skipped: boolean }> {
  if (!resend) {
    console.warn(`[email] RESEND_API_KEY not set — skipping "${opts.subject}" → ${String(opts.to)}`);
    return { id: null, skipped: true };
  }
  const { data, error } = await resend.emails.send({
    from: env.MAIL_FROM,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    replyTo: opts.replyTo,
    attachments: opts.attachments?.map((a) => ({ filename: a.filename, content: a.content })),
  });
  if (error) throw new Error(`Email send failed: ${error.message}`);
  return { id: data?.id ?? null, skipped: false };
}

/** Minimal, brand-consistent HTML wrapper for transactional mail. */
export function mailLayout(title: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f1ea;padding:32px 0;font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;color:#1a1917">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e0dbcf;border-radius:14px;overflow:hidden">
      <tr><td style="padding:26px 30px;border-bottom:1px solid #e0dbcf">
        <span style="font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:.06em">SAND</span>
        <span style="font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#6c665c;margin-left:8px">Creative Studios</span>
      </td></tr>
      <tr><td style="padding:30px">
        <h1 style="margin:0 0 16px;font-family:Georgia,serif;font-weight:400;font-size:24px">${title}</h1>
        ${bodyHtml}
      </td></tr>
      <tr><td style="padding:20px 30px;border-top:1px solid #e0dbcf;font-size:12px;color:#6c665c">
        Sand Creative Limited · ${env.COMPANY_ADDRESS}<br>${env.COMPANY_PHONE_1} · ${env.COMPANY_EMAIL}
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}
