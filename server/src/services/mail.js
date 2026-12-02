import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transport;
export const mailEnabled = () => Boolean(env.smtp.host);

/** Sends via SMTP when SMTP_HOST is set; otherwise logs the mail (dev fallback) and returns { sent: false }. */
export async function sendMail({ to, subject, text }) {
  if (!mailEnabled()) {
    if (env.nodeEnv !== 'test') console.log(`[mail:dev] to=${to} subject="${subject}"\n${text}`);
    return { sent: false };
  }
  transport ||= nodemailer.createTransport({ host: env.smtp.host, port: env.smtp.port, secure: env.smtp.port === 465, auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined });
  await transport.sendMail({ from: env.smtp.from, to, subject, text });
  return { sent: true };
}
