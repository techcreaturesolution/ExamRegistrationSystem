import { Router } from 'express';
import { z } from 'zod';
import { Application } from '../models/Application.js';
import { CATEGORIES, CATEGORY_LABELS, EDU_LABELS, EDU_LEVELS } from '../models/constants.js';
import { Exam } from '../models/Exam.js';
import { User } from '../models/User.js';
import { publicRules } from '../services/files.js';
import { mailProvider } from '../services/mail.js';
import { paymentProvider } from '../services/payments.js';
import { smsProvider } from '../services/sms.js';
import { HttpError } from '../utils/httpError.js';
import { env } from '../config/env.js';

const r = Router();

export const PUBLIC_EXAM_FIELDS = '-__v';

r.get('/meta', (_req, res) => res.json({ orgName: env.orgName, categories: CATEGORIES.map((c) => ({ code: c, label: CATEGORY_LABELS[c] })), eduLevels: EDU_LEVELS.map((l) => ({ code: l, label: EDU_LABELS[l] })), uploadRules: publicRules(), features: { otpChannels: env.otp.channels, payment: paymentProvider(), sms: smsProvider(), mail: mailProvider() } }));

r.get('/exams', async (req, res) => {
  const filter = { status: { $in: ['published', 'closed'] } };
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
r.post('/status', async (req, res) => {
  const body = z.object({ number: z.string().trim().min(4).max(40), dob: z.coerce.date() }).parse(req.body);
  const n = body.number.toUpperCase();
  const app = await Application.findOne({ $or: [{ applicationNo: n }, { confirmationNo: n }] }).populate('exam', 'advtNo title postName examDate callLetterReleased');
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

export default r;
