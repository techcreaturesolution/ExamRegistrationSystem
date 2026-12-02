import { env } from '../config/env.js';

export function smsProvider(): 'msg91' | 'twilio' | 'console' {
  const s = env.sms;
  if (s.provider === 'msg91' && s.msg91AuthKey) return 'msg91';
  if (s.provider === 'twilio' && s.twilioSid && s.twilioToken && s.twilioFrom) return 'twilio';
  return 'console';
}
export const smsEnabled = () => smsProvider() !== 'console';

async function check(r: globalThis.Response) {
  if (!r.ok) throw new Error(`SMS provider error ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/**
 * Sends an SMS to a 10-digit Indian mobile. MSG91 needs DLT-approved flow templates: the OTP template gets
 * the variable `otp`, the notification template gets `message`. Without a provider the text is logged.
 */
export async function sendSms({ mobile, text, otp }: { mobile: string; text: string; otp?: string }): Promise<{ sent: boolean }> {
  const provider = smsProvider();
  if (provider === 'console') {
    if (env.nodeEnv === 'production') console.warn('[sms:console] no SMS provider configured; SMS not sent');
    else if (env.nodeEnv !== 'test') console.log(`[sms:console] to=${mobile} ${text}`);
    return { sent: false };
  }
  const to = `91${mobile}`;
  if (provider === 'msg91') {
    const templateId = otp ? env.sms.msg91OtpTemplateId : env.sms.msg91NotifyTemplateId;
    if (!templateId) return { sent: false };
    const r = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authkey: env.sms.msg91AuthKey },
      body: JSON.stringify({ template_id: templateId, short_url: '0', recipients: [otp ? { mobiles: to, otp } : { mobiles: to, message: text }] }),
    });
    await check(r);
  } else {
    const auth = Buffer.from(`${env.sms.twilioSid}:${env.sms.twilioToken}`).toString('base64');
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.sms.twilioSid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: `+${to}`, From: env.sms.twilioFrom, Body: text }),
    });
    await check(r);
  }
  return { sent: true };
}
