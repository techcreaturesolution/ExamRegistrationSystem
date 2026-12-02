import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { env } from '../config/env.js';
import { Captcha } from '../models/Captcha.js';
import { HttpError } from '../utils/httpError.js';

// No 0/O, 1/I/L: easy to misread.
const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const hash = (s: string) => crypto.createHmac('sha256', env.jwtSecret).update(s.trim().toUpperCase()).digest('hex');
// Glyphs are drawn as paths, so the answer is not readable from the SVG source.
const svgCaptcha = createRequire(import.meta.url)('svg-captcha') as (text: string, options?: import('svg-captcha').ConfigObject) => string;

/** Issues a 6-character image CAPTCHA valid for 10 minutes. `text` is returned for tests only; routes must not send it. */
export async function issueCaptcha() {
  const text = Array.from({ length: 6 }, () => CHARS[crypto.randomInt(0, CHARS.length)]).join('');
  const c = await Captcha.create({ answerHash: hash(text), expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
  const svg = svgCaptcha(text, { width: 150, height: 50, fontSize: 46, noise: 3, background: '#f1f5f9' });
  return { id: String(c._id), svg, text };
}

/** Single-use check; throws 400 when wrong, expired or missing. No-op when CAPTCHA is disabled. */
export async function assertCaptcha(body: { captchaId?: unknown; captcha?: unknown } | undefined): Promise<void> {
  if (!env.captcha.enabled) return;
  const id = String(body?.captchaId ?? '');
  const answer = String(body?.captcha ?? '');
  const c = /^[0-9a-f]{24}$/.test(id) ? await Captcha.findOneAndDelete({ _id: id }) : null;
  if (!c || c.expiresAt < new Date() || c.answerHash !== hash(answer)) throw new HttpError(400, 'The security code is wrong or expired. Enter the new code shown.', { captcha: true });
}
