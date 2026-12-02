import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { Otp } from '../models/Otp.js';
import { HttpError } from '../utils/httpError.js';
import { mailEnabled, sendMail } from './mail.js';
import { sendSms, smsEnabled } from './sms.js';

const hash = (o, code) => crypto.createHmac('sha256', env.jwtSecret).update(`${o.purpose}:${o.channel}:${o.target}:${code}`).digest('hex');
const providerReady = (channel) => (channel === 'sms' ? smsEnabled() : mailEnabled());
const PURPOSE_TEXT = { register: 'One Time Registration', reset: 'password reset' };

export function maskTarget(channel, target) {
  if (channel === 'sms') return `XXXXXX${target.slice(-4)}`;
  const [u, d] = target.split('@');
  return `${u.slice(0, 2)}${'*'.repeat(Math.max(1, u.length - 2))}@${d}`;
}

/**
 * Creates (or replaces) an OTP for `target` and delivers it to `sendTo` (default: target).
 * Returns { channel, sentTo, devCode? }; devCode only in demo mode without a provider.
 */
export async function issueOtp({ purpose, channel, target, sendTo = target }) {
  const ready = providerReady(channel);
  if (!ready && !env.demoMode) throw new HttpError(503, `${channel === 'sms' ? 'SMS' : 'Email'} OTP service is not configured`);
  const existing = await Otp.findOne({ purpose, channel, target });
  const wait = existing ? env.otp.resendSeconds * 1000 - (Date.now() - existing.updatedAt.getTime()) : 0;
  if (wait > 0) throw new HttpError(429, `Please wait ${Math.ceil(wait / 1000)} seconds before requesting a new OTP`);
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const doc = { purpose, channel, target };
  await Otp.findOneAndUpdate(doc, { ...doc, codeHash: hash(doc, code), attempts: 0, expiresAt: new Date(Date.now() + env.otp.ttlMinutes * 60 * 1000) }, { upsert: true, returnDocument: 'after' });
  const text = `${code} is your OTP for ${PURPOSE_TEXT[purpose]} at ${env.orgName}. Valid for ${env.otp.ttlMinutes} minutes. Do not share it.`;
  if (channel === 'sms') await sendSms({ mobile: sendTo, text, otp: code });
  else await sendMail({ to: sendTo, subject: `OTP for ${PURPOSE_TEXT[purpose]}`, text });
  return { channel, sentTo: maskTarget(channel, sendTo), ...(ready ? {} : { devCode: code }) };
}

/**
 * Checks an OTP (latest one when channel is omitted) and returns its record; throws a 400 with a clear message otherwise.
 * Every check counts as an attempt (atomically, so parallel guesses cannot exceed the limit). Consume with `consumeOtps`.
 */
export async function checkOtp({ purpose, channel, target, code }) {
  const label = channel === 'sms' ? 'Mobile' : channel === 'email' ? 'Email' : 'The';
  const latest = await Otp.findOne({ purpose, target, ...(channel ? { channel } : {}) }).sort({ updatedAt: -1 });
  if (!latest || latest.expiresAt < new Date()) throw new HttpError(400, `${label} OTP has expired or was not requested. Request a new OTP.`);
  const o = await Otp.findOneAndUpdate({ _id: latest._id, attempts: { $lt: env.otp.maxAttempts } }, { $inc: { attempts: 1 } }, { returnDocument: 'after', timestamps: false });
  if (!o) throw new HttpError(400, `Too many wrong attempts for ${channel ? `the ${label.toLowerCase()}` : 'this'} OTP. Request a new OTP.`);
  const ok = typeof code === 'string' && crypto.timingSafeEqual(Buffer.from(hash(o, code.trim())), Buffer.from(o.codeHash));
  if (!ok) throw new HttpError(400, `${label} OTP is incorrect`);
  return o;
}

export async function consumeOtps(otps) {
  const { deletedCount } = await Otp.deleteMany({ _id: { $in: otps.map((o) => o._id) } });
  if (deletedCount !== otps.length) throw new HttpError(400, 'OTP was already used. Request a new OTP.');
}

export async function verifyOtp(args) {
  await consumeOtps([await checkOtp(args)]);
}
