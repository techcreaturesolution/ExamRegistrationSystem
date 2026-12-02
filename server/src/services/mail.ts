import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';

let transport: Transporter | undefined;

export function mailProvider(): 'brevo' | 'sendgrid' | 'smtp' | 'console' {
  const p = env.mail.provider;
  if (p === 'brevo' && env.mail.brevoApiKey) return 'brevo';
  if (p === 'sendgrid' && env.mail.sendgridApiKey) return 'sendgrid';
  if ((p === 'smtp' || !p) && env.smtp.host) return 'smtp';
  return 'console';
}
export const mailEnabled = () => mailProvider() !== 'console';

function parseFrom(from: string): { name?: string; email: string } {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1].replace(/^"|"$/g, ''), email: m[2] } : { email: from.trim() };
}

async function post(url: string, headers: Record<string, string>, body: unknown) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Mail provider error ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/** Sends through the configured provider; without one, logs the mail and returns { sent: false }. */
export async function sendMail({ to, subject, text }: { to: string; subject: string; text: string }): Promise<{ sent: boolean }> {
  const provider = mailProvider();
  const from = parseFrom(env.mail.from);
  if (provider === 'console') {
    // Bodies can carry OTPs and recovered numbers; production logs only that a mail was not sent.
    if (env.nodeEnv === 'production') console.warn(`[mail:console] no mail provider configured; mail "${subject}" not sent`);
    else if (env.nodeEnv !== 'test') console.log(`[mail:console] to=${to} subject="${subject}"\n${text}`);
    return { sent: false };
  }
  if (provider === 'smtp') {
    transport ||= nodemailer.createTransport({ host: env.smtp.host, port: env.smtp.port, secure: env.smtp.port === 465, auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined });
    await transport.sendMail({ from: env.mail.from, to, subject, text });
  } else if (provider === 'brevo') {
    await post('https://api.brevo.com/v3/smtp/email', { 'api-key': env.mail.brevoApiKey }, { sender: from, to: [{ email: to }], subject, textContent: text });
  } else {
    await post('https://api.sendgrid.com/v3/mail/send', { Authorization: `Bearer ${env.mail.sendgridApiKey}` }, { personalizations: [{ to: [{ email: to }] }], from, subject, content: [{ type: 'text/plain', value: text }] });
  }
  return { sent: true };
}
