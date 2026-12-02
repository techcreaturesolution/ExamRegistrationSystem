/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import { z } from 'zod';
import { Application } from '../models/Application.js';
import { CATEGORIES, CATEGORY_LABELS, EDU_LABELS, EDU_LEVELS } from '../models/constants.js';
import { Exam, type ExamDoc } from '../models/Exam.js';
import { User } from '../models/User.js';
import { publicRules } from '../services/files.js';
import { mailProvider } from '../services/mail.js';
import { GATEWAY_LABELS } from '../services/gateways.js';
import { enabledGateways, paymentProvider } from '../services/payments.js';
import { verifyCode } from '../services/pdf.js';
import { smsProvider } from '../services/sms.js';
import rateLimit from 'express-rate-limit';
import { assertCaptcha, issueCaptcha } from '../services/captcha.js';
import { notify } from '../services/notify.js';
import { HttpError } from '../utils/httpError.js';
import { env } from '../config/env.js';

const r = Router();

export const PUBLIC_EXAM_FIELDS = '-__v';

r.get('/meta', (_req, res) => res.json({ orgName: env.orgName, captchaEnabled: env.captcha.enabled, categories: CATEGORIES.map((c) => ({ code: c, label: CATEGORY_LABELS[c] })), eduLevels: EDU_LEVELS.map((l) => ({ code: l, label: EDU_LABELS[l] })), uploadRules: publicRules(), features: { otpChannels: env.otp.channels, payment: paymentProvider(), gateways: enabledGateways().map((code) => ({ code, label: GATEWAY_LABELS[code] })), sms: smsProvider(), mail: mailProvider() } }));

r.get('/exams', async (req, res) => {
  const filter: Record<string, any> = { status: { $in: ['published', 'closed'] } };
  const now = new Date();
  if (req.query.open === '1') Object.assign(filter, { status: 'published', applyStart: { $lte: now }, applyEnd: { $gte: now } });
  const exams = await Exam.find(filter).select(PUBLIC_EXAM_FIELDS).sort({ applyEnd: -1 }).lean();
  res.json({ exams: exams.map((e) => ({ ...e, isOpen: e.status === 'published' && now >= e.applyStart && now <= e.applyEnd })) });
});

r.get('/exams/:id', async (req, res) => {
  const exam = await Exam.findOne({ _id: req.params.id, status: { $in: ['published', 'closed'] } }).select(PUBLIC_EXAM_FIELDS);
  if (!exam) throw new HttpError(404, 'Advertisement not found');
  res.json({ exam: { ...exam.toObject(), isOpen: exam.isOpen() } });
});

// Public status check like OJAS "Print / status": application or confirmation number + date of birth.
const lookupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.nodeEnv === 'test' ? 10000 : 30, standardHeaders: true, legacyHeaders: false });

const captchaLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.nodeEnv === 'test' ? 10000 : 200, standardHeaders: true, legacyHeaders: false });

r.get('/captcha', captchaLimiter, async (_req, res) => {
  const { id, svg } = await issueCaptcha();
  res.set('Cache-Control', 'no-store').json({ id, image: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` });
});

const mask = (v?: string | null) => (!v ? '' : v.includes('@') ? `${v[0]}***${v.slice(v.lastIndexOf('@'))}` : v.replace(/^(.*)(\d{3})$/, (_m, a: string, b: string) => '*'.repeat(a.length) + b));
const sameDay = (a?: Date | null, b?: Date) => Boolean(a && b && a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10));

// Lost registration (OTR), confirmation or roll number: sent to the registered mobile and email.
r.post('/recover', lookupLimiter, async (req, res) => {
  const body = z
    .object({ type: z.enum(['registration', 'confirmation', 'roll']), contact: z.string().trim().toLowerCase().min(5).max(80), dob: z.coerce.date(), advtNo: z.string().trim().max(40).optional().default('') })
    .refine((b) => b.type === 'registration' || b.advtNo, { path: ['advtNo'], message: 'Enter the advertisement number' })
    .parse(req.body);
  await assertCaptcha(req.body);
  const user = await User.findOne({ role: 'candidate', ...(body.contact.includes('@') ? { email: body.contact } : { mobile: body.contact.replace(/\D/g, '').slice(-10) }) });
  if (!user || !sameDay(user.dob, body.dob)) throw new HttpError(404, 'No registration found for these details');
  let value = user.registrationNo || '';
  let label = 'OTR (registration) number';
  if (body.type !== 'registration') {
    const exam = await Exam.findOne({ advtNo: new RegExp(`^${body.advtNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    const app = exam && (await Application.findOne({ user: user._id, exam: exam._id }));
    if (!exam || !app) throw new HttpError(404, 'No application found for this advertisement');
    if (body.type === 'confirmation') {
      if (!app.confirmationNo) throw new HttpError(400, 'This application is not confirmed yet');
      value = `${app.confirmationNo} (Application No. ${app.applicationNo})`;
      label = `confirmation number for ${exam.advtNo}`;
    } else {
      if (!app.rollNo || !exam.callLetterReleased) throw new HttpError(400, 'Roll numbers are not released for this advertisement yet');
      value = app.rollNo;
      label = `roll number for ${exam.advtNo}`;
    }
  }
  await notify(user, { subject: `Your ${label}`, text: `Dear ${user.name},\n\nYour ${label} is ${value}.\n\n${env.orgName}`, sms: `Your ${label} is ${value}. ${env.orgName}` });
  res.json({ ok: true, sentTo: [mask(user.mobile), mask(user.email)].filter(Boolean), demoValue: env.demoMode ? value : undefined });
});

r.post('/status', async (req, res) => {
  const body = z.object({ number: z.string().trim().min(4).max(40), dob: z.coerce.date() }).parse(req.body);
  await assertCaptcha(req.body);
  const n = body.number.toUpperCase();
  const app = await Application.findOne({ $or: [{ applicationNo: n }, { confirmationNo: n }] }).populate<{ exam: ExamDoc }>('exam', 'advtNo title postName examDate callLetterReleased');
  const user = app && (await User.findById(app.user));
  const dobMatch = user?.dob && user.dob.toISOString().slice(0, 10) === body.dob.toISOString().slice(0, 10);
  if (!app || !dobMatch) throw new HttpError(404, 'No application found for this number and date of birth');
  res.json({
    application: {
      applicationNo: app.applicationNo,
      confirmationNo: app.confirmationNo,
      status: app.status,
      feeStatus: app.feeStatus,
      feeAmount: app.feeAmount,
      remarks: app.status === 'rejected' ? app.remarks : undefined,
      rollNo: app.exam?.callLetterReleased ? app.rollNo : undefined,
      candidateName: user.name,
      registrationNo: user.registrationNo,
      exam: app.exam,
    },
  });
});

// QR check printed on every PDF: shows what the board has on record, so a tampered print can be spotted.
r.get('/verify/:code', async (req, res) => {
  const code = String(req.params.code).toUpperCase();
  const appNo = code.replace(/-[0-9A-F]{10}$/, '');
  const app = await Application.findOne({ applicationNo: appNo }).populate<{ exam: ExamDoc }>('exam', 'advtNo title postName examDate callLetterReleased');
  if (!app || verifyCode(app).toUpperCase() !== code || app.status === 'draft') throw new HttpError(404, 'This document could not be verified. It may be forged or altered.');
  const p = app.snapshot?.personal || {};
  res.json({
    valid: true,
    document: {
      applicationNo: app.applicationNo,
      confirmationNo: app.confirmationNo,
      candidateName: [p.surname, p.firstName, p.middleName].filter(Boolean).join(' '),
      dob: p.dob,
      category: app.category,
      status: app.status,
      feeStatus: app.feeStatus,
      feeAmount: app.feeAmount,
      paymentRef: app.feeStatus === 'paid' ? app.paymentRef : undefined,
      rollNo: app.exam?.callLetterReleased ? app.rollNo : undefined,
      examCenter: app.exam?.callLetterReleased ? app.examCenter : undefined,
      exam: { advtNo: app.exam?.advtNo, title: app.exam?.title, postName: app.exam?.postName, examDate: app.exam?.examDate },
    },
  });
});

export default r;
