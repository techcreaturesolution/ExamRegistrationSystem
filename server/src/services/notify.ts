import { sendMail } from './mail.js';
import { sendSms } from './sms.js';

/** Best-effort email + SMS to a candidate; delivery errors are logged, never thrown. */
export async function notify(user: { email?: string | null; mobile?: string | null }, { subject, text, sms }: { subject: string; text: string; sms?: string }) {
  const jobs: Promise<unknown>[] = [];
  if (user.email) jobs.push(sendMail({ to: user.email, subject, text }));
  if (user.mobile && sms) jobs.push(sendSms({ mobile: user.mobile, text: sms }));
  const results = await Promise.allSettled(jobs);
  for (const r of results) if (r.status === 'rejected') console.error('[notify]', (r.reason as Error)?.message || r.reason);
}
