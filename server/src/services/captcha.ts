import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { Captcha } from '../models/Captcha.js';
import { HttpError } from '../utils/httpError.js';

// No 0/O, 1/I/L: easy to misread.
const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const hash = (s: string) => crypto.createHmac('sha256', env.jwtSecret).update(s.trim().toUpperCase()).digest('hex');
const rnd = (min: number, max: number) => min + crypto.randomInt(0, max - min + 1);

function svg(text: string): string {
  const w = 150;
  const h = 50;
  const lines = Array.from({ length: 5 }, () => `<line x1="${rnd(0, w)}" y1="${rnd(0, h)}" x2="${rnd(0, w)}" y2="${rnd(0, h)}" stroke="#94a3b8" stroke-width="1.5"/>`).join('');
  const chars = [...text].map((c, i) => `<text x="${14 + i * 24}" y="${rnd(32, 40)}" font-size="${rnd(24, 30)}" font-family="monospace" font-weight="bold" fill="#1e3a8a" transform="rotate(${rnd(-20, 20)} ${20 + i * 24} 30)">${c}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#f1f5f9"/>${lines}${chars}</svg>`;
}

/** Issues a 6-character image CAPTCHA valid for 10 minutes. `text` is returned for tests only; routes must not send it. */
export async function issueCaptcha() {
  const text = Array.from({ length: 6 }, () => CHARS[crypto.randomInt(0, CHARS.length)]).join('');
  const c = await Captcha.create({ answerHash: hash(text), expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
  return { id: String(c._id), svg: svg(text), text };
}

/** Single-use check; throws 400 when wrong, expired or missing. No-op when CAPTCHA is disabled. */
export async function assertCaptcha(body: { captchaId?: unknown; captcha?: unknown } | undefined): Promise<void> {
  if (!env.captcha.enabled) return;
  const id = String(body?.captchaId ?? '');
  const answer = String(body?.captcha ?? '');
  const c = /^[0-9a-f]{24}$/.test(id) ? await Captcha.findOneAndDelete({ _id: id }) : null;
  if (!c || c.expiresAt < new Date() || c.answerHash !== hash(answer)) throw new HttpError(400, 'The security code is wrong or expired. Enter the new code shown.', { captcha: true });
}
