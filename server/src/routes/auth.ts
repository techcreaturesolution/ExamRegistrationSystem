import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { ROLES } from '../models/constants.js';
import { nextSeq } from '../models/Counter.js';
import { Profile } from '../models/Profile.js';
import { User } from '../models/User.js';
import { mailEnabled } from '../services/mail.js';
import { notify } from '../services/notify.js';
import { assertCaptcha } from '../services/captcha.js';
import { checkOtp, consumeOtps, issueOtp, verifyOtp } from '../services/otp.js';
import { smsEnabled } from '../services/sms.js';
import { HttpError } from '../utils/httpError.js';

const r = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.nodeEnv === 'test' ? 10000 : 30, standardHeaders: true, legacyHeaders: false });

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a digit');
const mobile = z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');
const dob = z.coerce.date().refine((d) => d < new Date() && d.getUTCFullYear() > 1940, 'Enter a valid date of birth');

const email = z.string().trim().toLowerCase().email();
const otpCode = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit OTP');
const contactSchema = z.object({ email, mobile });

async function assertContactFree({ email: e, mobile: m }: { email: string; mobile: string }) {
  if (await User.exists({ email: e })) throw new HttpError(409, 'An account with this email already exists');
  if (await User.exists({ mobile: m, role: ROLES.CANDIDATE })) throw new HttpError(409, 'An account with this mobile number already exists');
}

const otpTarget = { sms: (b: { mobile: string }) => b.mobile, email: (b: { email: string }) => b.email };

// Step 1 of OTR: send OTPs to the mobile (SMS) and email being registered.
r.post('/register/send-otp', authLimiter, async (req, res) => {
  const body = contactSchema.parse(req.body);
  await assertContactFree(body);
  await assertCaptcha(req.body);
  const otp: Awaited<ReturnType<typeof issueOtp>>[] = [];
  for (const channel of env.otp.channels) otp.push(await issueOtp({ purpose: 'register', channel, target: otpTarget[channel](body) }));
  res.json({ otp });
});

const registerSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  middleName: z.string().trim().max(60).optional().default(''),
  surname: z.string().trim().min(1).max(60),
  email,
  mobile,
  dob,
  password,
  mobileOtp: otpCode.optional(),
  emailOtp: otpCode.optional(),
});

export async function newRegistrationNo() {
  return `OTR${new Date().getFullYear()}${String(await nextSeq('otr')).padStart(6, '0')}`;
}

r.post('/register', authLimiter, async (req, res) => {
  const body = registerSchema.parse(req.body);
  await assertContactFree(body);
  // With OTP on, the CAPTCHA was checked when the OTPs were sent.
  if (!env.otp.channels.length) await assertCaptcha(req.body);
  const codes: Record<'sms' | 'email', string | undefined> = { sms: body.mobileOtp, email: body.emailOtp };
  for (const channel of env.otp.channels) {
    if (!codes[channel]) throw new HttpError(400, `Enter the OTP sent to your ${channel === 'sms' ? 'mobile' : 'email'}`);
  }
  const otps: Awaited<ReturnType<typeof checkOtp>>[] = [];
  for (const channel of env.otp.channels) otps.push(await checkOtp({ purpose: 'register', channel, target: otpTarget[channel](body), code: codes[channel] }));
  await consumeOtps(otps);
  const now = new Date();
  const user = new User({
    role: ROLES.CANDIDATE,
    registrationNo: await newRegistrationNo(),
    name: [body.firstName, body.middleName, body.surname].filter(Boolean).join(' '),
    email: body.email,
    mobile: body.mobile,
    dob: body.dob,
    mobileVerifiedAt: env.otp.channels.includes('sms') ? now : undefined,
    emailVerifiedAt: env.otp.channels.includes('email') ? now : undefined,
  });
  await user.setPassword(body.password);
  await user.save();
  await Profile.create({ user: user._id, personal: { firstName: body.firstName, middleName: body.middleName, surname: body.surname, dob: body.dob } });
  await notify(user, {
    subject: 'One Time Registration successful',
    text: `Dear ${user.name},\n\nYour One Time Registration (OTR) number is ${user.registrationNo}.\nUse it (or your email / mobile) with your password to sign in at ${env.publicUrl}.\n\n${env.orgName}`,
    sms: `Your OTR no. is ${user.registrationNo}. Use it to sign in at ${env.publicUrl}. ${env.orgName}`,
  });
  res.status(201).json({ token: signToken(user), user: user.toSafe() });
});

r.post('/login', authLimiter, async (req, res) => {
  const { login, password: pw } = z.object({ login: z.string().trim().min(1), password: z.string().min(1) }).parse(req.body);
  await assertCaptcha(req.body);
  const user = await findByLogin(login);
  // Each check reserves an attempt atomically first, so parallel guesses can't exceed the limit.
  const slot = user && (await User.findOneAndUpdate({ _id: user._id, failedLogins: { $lt: env.login.maxFailures }, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: new Date() } }] }, { $inc: { failedLogins: 1 } }, { returnDocument: 'after', timestamps: false }));
  if (user && !slot) {
    const until = (await User.findById(user._id).select('lockedUntil'))?.lockedUntil;
    const mins = Math.max(1, Math.ceil(((until?.getTime() ?? Date.now() + env.login.lockMinutes * 60000) - Date.now()) / 60000));
    throw new HttpError(423, `Too many wrong passwords. Try again in ${mins} minute${mins === 1 ? '' : 's'} or reset your password.`);
  }
  if (!user || !slot || !(await user.checkPassword(pw))) {
    if (slot && slot.failedLogins >= env.login.maxFailures) await User.updateOne({ _id: slot._id }, { failedLogins: 0, lockedUntil: new Date(Date.now() + env.login.lockMinutes * 60000) }, { timestamps: false });
    throw new HttpError(401, 'Invalid login or password');
  }
  if (user.status !== 'active') throw new HttpError(403, 'Account is disabled');
  // The in-memory doc predates the slot reservation, so reset the counter directly.
  await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0, lastLoginAt: new Date() }, $unset: { lockedUntil: 1 } }, { timestamps: false });
  res.json({ token: signToken(user), user: user.toSafe() });
});

r.get('/me', requireAuth, (req, res) => res.json({ user: req.user.toSafe() }));

r.post('/change-password', requireAuth, async (req, res) => {
  const body = z.object({ currentPassword: z.string().min(1), newPassword: password }).parse(req.body);
  if (!(await req.user.checkPassword(body.currentPassword))) throw new HttpError(400, 'Current password is incorrect');
  await req.user.setPassword(body.newPassword);
  req.user.passwordChangedAt = new Date();
  await req.user.save();
  res.json({ ok: true, token: signToken(req.user) });
});

const findByLogin = (login: string) => User.findOne({ $or: [{ email: login.toLowerCase() }, { registrationNo: login.toUpperCase() }, { mobile: login }] });
const sameDay = (a: Date | string | null | undefined, b: Date | string | null | undefined) => a && b && new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);

// Forgot password: OTR no. / email / mobile + date of birth (candidates) → OTP to the registered mobile (or email).
r.post('/forgot-password', authLimiter, async (req, res) => {
  const body = z.object({ login: z.string().trim().min(3).max(80), dob: dob.optional() }).parse(req.body);
  await assertCaptcha(req.body);
  const user = await findByLogin(body.login);
  if (!user || user.status !== 'active' || (user.role === ROLES.CANDIDATE && !sameDay(user.dob, body.dob))) throw new HttpError(404, 'No account matches these details');
  const useSms = user.mobile && (smsEnabled() || !mailEnabled());
  const otp = await issueOtp({ purpose: 'reset', channel: useSms ? 'sms' : 'email', target: String(user._id), sendTo: (useSms ? user.mobile : user.email) || undefined });
  res.json({ ok: true, otp });
});

r.post('/reset-password', authLimiter, async (req, res) => {
  const body = z.object({ login: z.string().trim().min(3).max(80), otp: otpCode, newPassword: password }).parse(req.body);
  const user = await findByLogin(body.login);
  if (!user) throw new HttpError(400, 'OTP is invalid or expired');
  await verifyOtp({ purpose: 'reset', target: String(user._id), code: body.otp });
  await user.setPassword(body.newPassword);
  user.passwordChangedAt = new Date();
  user.failedLogins = 0;
  user.lockedUntil = undefined;
  await user.save();
  res.json({ ok: true });
});

export default r;
