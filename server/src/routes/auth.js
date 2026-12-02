import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { ROLES } from '../models/constants.js';
import { nextSeq } from '../models/Counter.js';
import { Profile } from '../models/Profile.js';
import { User } from '../models/User.js';
import { mailEnabled, sendMail } from '../services/mail.js';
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

const registerSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  middleName: z.string().trim().max(60).optional().default(''),
  surname: z.string().trim().min(1).max(60),
  email: z.string().trim().toLowerCase().email(),
  mobile,
  dob,
  password,
});

export async function newRegistrationNo() {
  return `OTR${new Date().getFullYear()}${String(await nextSeq('otr')).padStart(6, '0')}`;
}

r.post('/register', authLimiter, async (req, res) => {
  const body = registerSchema.parse(req.body);
  if (await User.exists({ email: body.email })) throw new HttpError(409, 'An account with this email already exists');
  if (await User.exists({ mobile: body.mobile, role: ROLES.CANDIDATE })) throw new HttpError(409, 'An account with this mobile number already exists');
  const user = new User({
    role: ROLES.CANDIDATE,
    registrationNo: await newRegistrationNo(),
    name: [body.firstName, body.middleName, body.surname].filter(Boolean).join(' '),
    email: body.email,
    mobile: body.mobile,
    dob: body.dob,
  });
  await user.setPassword(body.password);
  await user.save();
  await Profile.create({ user: user._id, personal: { firstName: body.firstName, middleName: body.middleName, surname: body.surname, dob: body.dob } });
  await sendMail({
    to: user.email,
    subject: 'One Time Registration successful',
    text: `Dear ${user.name},\n\nYour One Time Registration (OTR) number is ${user.registrationNo}.\nUse it (or your email / mobile) with your password to sign in at ${env.publicUrl}.\n\n${env.orgName}`,
  }).catch(() => {});
  res.status(201).json({ token: signToken(user), user: user.toSafe() });
});

r.post('/login', authLimiter, async (req, res) => {
  const { login, password: pw } = z.object({ login: z.string().trim().min(1), password: z.string().min(1) }).parse(req.body);
  const key = login.toLowerCase();
  const user = await User.findOne({ $or: [{ email: key }, { registrationNo: login.toUpperCase() }, { mobile: login }] });
  if (!user || !(await user.checkPassword(pw))) throw new HttpError(401, 'Invalid login or password');
  if (user.status !== 'active') throw new HttpError(403, 'Account is disabled');
  user.lastLoginAt = new Date();
  await user.save();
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

const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

// Reset needs email + date of birth to match; the token goes by email (SMTP) or the server log in dev.
r.post('/forgot-password', authLimiter, async (req, res) => {
  const body = z.object({ email: z.string().trim().toLowerCase().email(), dob }).parse(req.body);
  const user = await User.findOne({ email: body.email });
  const sameDay = (a, b) => a && b && new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);
  if (user && (user.role !== ROLES.CANDIDATE || sameDay(user.dob, body.dob))) {
    const token = crypto.randomBytes(24).toString('hex');
    user.resetTokenHash = hashToken(token);
    user.resetTokenExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    await sendMail({ to: user.email, subject: 'Password reset', text: `Reset your password within 30 minutes:\n${env.publicUrl}/reset-password?token=${token}\n\n${env.orgName}` });
    if (env.nodeEnv !== 'production' && !mailEnabled()) return res.json({ ok: true, devResetToken: token });
  }
  res.json({ ok: true });
});

r.post('/reset-password', authLimiter, async (req, res) => {
  const body = z.object({ token: z.string().min(10), newPassword: password }).parse(req.body);
  const user = await User.findOne({ resetTokenHash: hashToken(body.token), resetTokenExpires: { $gt: new Date() } });
  if (!user) throw new HttpError(400, 'Reset link is invalid or expired');
  await user.setPassword(body.newPassword);
  user.passwordChangedAt = new Date();
  user.resetTokenHash = undefined;
  user.resetTokenExpires = undefined;
  await user.save();
  res.json({ ok: true });
});

export default r;
