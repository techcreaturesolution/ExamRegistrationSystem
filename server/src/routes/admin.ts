/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Application } from '../models/Application.js';
import { APP_STATUS, CATEGORIES, EDU_LEVELS, EXAM_STATUS, FEE_STATUS, ROLES, QUESTION_TYPES } from '../models/constants.js';
import { Exam, type ExamDoc } from '../models/Exam.js';
import { Profile } from '../models/Profile.js';
import { User, type UserDoc } from '../models/User.js';
import feeRoutes from './adminFees.js';
import staffRoutes from './adminStaff.js';
import centreRoutes from './adminCentres.js';
import resultRoutes from './adminResults.js';
import { examCentres, noSeat, preferenceOrder, releaseSeat, reserveSeat, seatFields } from '../services/seats.js';
import { Center } from '../models/Center.js';
import { requirePerm } from '../middleware/auth.js';
import { audit, diff } from '../services/audit.js';
import { profileGaps } from '../services/profile.js';
import { toCsv } from '../utils/csv.js';
import { HttpError } from '../utils/httpError.js';

const r = Router();
const optDate = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.date().optional());
const money = z.coerce.number().min(0).default(0);
r.use(feeRoutes);
r.use(staffRoutes);
r.use(centreRoutes);
r.use(resultRoutes);
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const examSchema = z
  .object({
    advtNo: z.string().trim().min(1).max(40),
    title: z.string().trim().min(1).max(200),
    department: z.string().trim().min(1).max(160),
    postName: z.string().trim().min(1).max(160),
    description: z.string().trim().max(5000).optional().default(''),
    totalPosts: z.coerce.number().int().min(0).default(0),
    applyStart: z.coerce.date(),
    applyEnd: z.coerce.date(),
    feeLastDate: optDate,
    examDate: optDate,
    fee: z.object(Object.fromEntries(CATEGORIES.map((c) => [c, money]))).default({}),
    pwdFeeExempt: z.boolean().default(true),
    femaleFeeExempt: z.boolean().default(false),
    ageMin: z.coerce.number().int().min(0).max(100).default(18),
    ageMax: z.coerce.number().int().min(0).max(100).default(35),
    ageAsOn: optDate,
    ageRelaxation: z.object({ ...(Object.fromEntries(CATEGORIES.map((c) => [c, money])) as Record<(typeof CATEGORIES)[number], typeof money>), female: money, pwd: money, exServiceman: money, widow: money, govtEmployee: money }).prefault({}),
    minQualification: z.enum(EDU_LEVELS).default('SSC'),
    minPercentage: z.coerce.number().min(0).max(100).default(0),
    domicileRequired: z.boolean().default(false),
    examCenters: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
    notificationUrl: z.union([z.literal(''), z.string().url()]).optional().default(''),
    posts: z.array(z.object({ code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(160), vacancies: z.coerce.number().int().min(0).default(0) })).max(50).default([]),
    questions: z
      .array(z.object({ key: z.string().trim().regex(/^[a-z][a-z0-9_]{0,39}$/, 'Question key: lowercase letters, digits, _'), label: z.string().trim().min(1).max(300), type: z.enum(QUESTION_TYPES).default('text'), options: z.array(z.string().trim().min(1).max(100)).max(30).default([]), required: z.boolean().default(false) }))
      .max(30)
      .default([]),
    mediums: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    correctionEnd: optDate,
    lateFee: money,
    lateFeeLastDate: optDate,
    certificateValidFrom: optDate,
    consentRequired: z.boolean().default(false),
    consentEnd: optDate,
    centerChangeStart: optDate,
    centerChangeEnd: optDate,
    examTime: z.string().trim().max(40).optional().default(''),
    reportingTime: z.string().trim().max(40).optional().default(''),
    gateCloseTime: z.string().trim().max(40).optional().default(''),
  })
  .refine((e) => new Set(e.posts.map((p) => p.code)).size === e.posts.length, { path: ['posts'], message: 'Post codes must be unique' })
  .refine((e) => new Set(e.questions.map((q) => q.key)).size === e.questions.length, { path: ['questions'], message: 'Question keys must be unique' })
  .refine((e) => e.questions.every((q) => q.type !== 'select' || q.options.length >= 2), { path: ['questions'], message: 'A list question needs at least 2 options' })
  .refine((e) => !e.lateFeeLastDate || !e.lateFee || e.lateFeeLastDate >= (e.feeLastDate || e.applyEnd), { path: ['lateFeeLastDate'], message: 'Late-fee last date must be on or after the fee last date' })
  .refine((e) => !e.centerChangeStart === !e.centerChangeEnd && (!e.centerChangeEnd || e.centerChangeEnd >= e.centerChangeStart!), { path: ['centerChangeEnd'], message: 'Give both centre-change dates, end on or after start' })
  .refine((e) => e.applyEnd > e.applyStart, { path: ['applyEnd'], message: 'Last date must be after start date' })
  .refine((e) => e.ageMax >= e.ageMin, { path: ['ageMax'], message: 'Maximum age must be ≥ minimum age' });

r.get('/stats', async (_req, res) => {
  const [candidates, exams, byStatus, byFee, perExam] = await Promise.all([
    User.countDocuments({ role: ROLES.CANDIDATE }),
    Exam.countDocuments(),
    Application.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Application.aggregate([{ $match: { status: { $ne: 'draft' } } }, { $group: { _id: '$feeStatus', n: { $sum: 1 }, amount: { $sum: '$feeAmount' } } }]),
    Application.aggregate([
      { $group: { _id: { exam: '$exam', status: '$status' }, n: { $sum: 1 } } },
      { $group: { _id: '$_id.exam', counts: { $push: { k: '$_id.status', v: '$n' } } } },
      { $lookup: { from: 'exams', localField: '_id', foreignField: '_id', as: 'exam' } },
      { $unwind: '$exam' },
      { $project: { _id: 0, examId: '$_id', advtNo: '$exam.advtNo', title: '$exam.title', status: '$exam.status', counts: { $arrayToObject: '$counts' } } },
      { $sort: { advtNo: 1 } },
    ]),
  ]);
  res.json({ candidates, exams, applications: Object.fromEntries(byStatus.map((x) => [x._id, x.n])), fees: Object.fromEntries(byFee.map((x) => [x._id, { count: x.n, amount: x.amount }])), perExam });
});

r.get('/exams', async (_req, res) => {
  const exams = await Exam.find().sort({ createdAt: -1 }).lean();
  const counts = await Application.aggregate([{ $group: { _id: '$exam', total: { $sum: 1 }, confirmed: { $sum: { $cond: [{ $ne: ['$status', 'draft'] }, 1, 0] } } } }]);
  const byExam = Object.fromEntries(counts.map((c) => [String(c._id), c]));
  res.json({ exams: exams.map((e) => ({ ...e, applications: byExam[String(e._id)] || { total: 0, confirmed: 0 } })) });
});

r.get('/exams/:id', async (req, res) => {
  const exam = await Exam.findById(req.params.id);
  if (!exam) throw new HttpError(404, 'Exam not found');
  res.json({ exam });
});

r.post('/exams', requirePerm('exams'), async (req, res) => {
  const body = examSchema.parse(req.body);
  if (await Exam.exists({ advtNo: body.advtNo })) throw new HttpError(409, 'Advertisement number already exists');
  const exam = await Exam.create(body);
  await audit(req, { action: 'exam.create', entity: 'exam', entityId: exam._id, summary: `${exam.advtNo} ${exam.title}` });
  res.status(201).json({ exam });
});

r.put('/exams/:id', requirePerm('exams'), async (req, res) => {
  const body = examSchema.parse(req.body);
  const exam = await Exam.findById(req.params.id);
  if (!exam) throw new HttpError(404, 'Exam not found');
  if (body.advtNo !== exam.advtNo && (await Application.exists({ exam: exam._id }))) throw new HttpError(400, 'Advertisement number cannot change after applications exist');
  if (body.advtNo !== exam.advtNo && (await Exam.exists({ advtNo: body.advtNo }))) throw new HttpError(409, 'Advertisement number already exists');
  const before = exam.toObject();
  exam.set(body);
  await exam.save();
  await audit(req, { action: 'exam.update', entity: 'exam', entityId: exam._id, summary: exam.advtNo, changes: diff(before, exam.toObject(), Object.keys(body)) });
  res.json({ exam });
});

r.patch('/exams/:id/status', requirePerm('exams'), async (req, res) => {
  const body = z.object({ status: z.enum(EXAM_STATUS).optional(), callLetterReleased: z.boolean().optional() }).parse(req.body);
  const exam = await Exam.findById(req.params.id);
  if (!exam) throw new HttpError(404, 'Exam not found');
  if (body.status === 'draft' && (await Application.exists({ exam: exam._id }))) throw new HttpError(400, 'Exam with applications cannot go back to draft');
  if (body.callLetterReleased && !(await Application.exists({ exam: exam._id, rollNo: { $type: 'string' } }))) throw new HttpError(400, 'Assign roll numbers before releasing call letters');
  const before = exam.toObject();
  exam.set(body);
  await exam.save();
  await audit(req, { action: 'exam.status', entity: 'exam', entityId: exam._id, summary: exam.advtNo, changes: diff(before, exam.toObject(), Object.keys(body)) });
  res.json({ exam });
});

r.delete('/exams/:id', requirePerm('exams'), async (req, res) => {
  const exam = await Exam.findById(req.params.id);
  if (!exam) throw new HttpError(404, 'Exam not found');
  if (await Application.exists({ exam: exam._id })) throw new HttpError(400, 'Exam has applications; close it instead');
  await exam.deleteOne();
  await audit(req, { action: 'exam.delete', entity: 'exam', entityId: exam._id, summary: `${exam.advtNo} ${exam.title}` });
  res.json({ ok: true });
});

// Roll numbers go to verified applications without one, in confirmation order. With a centre master, each gets a seat
// in the preferred city, overflowing to the same district and then other centres; applications with no seat left get no roll number.
r.post('/exams/:id/roll-numbers', requirePerm('exams'), async (req, res) => {
  const body = z.object({ prefix: z.string().trim().max(10).default(''), startFrom: z.coerce.number().int().min(1).default(100001), reportingTime: z.string().trim().max(40).optional().default('') }).parse(req.body);
  const exam = await Exam.findById(req.params.id);
  if (!exam) throw new HttpError(404, 'Exam not found');
  const holders = await Application.find({ exam: exam._id, rollNo: { $type: 'string' } }).select('rollNo').lean();
  const used = new Set(holders.map((a) => a.rollNo));
  const pending = await Application.find({ exam: exam._id, status: 'verified', rollNo: { $exists: false }, ...(exam.consentRequired ? { 'consent.given': true } : {}) }).sort({ confirmedAt: 1 });
  const centres = await examCentres(exam);
  // Centres exist for this exam but all are deactivated: hold roll numbers rather than fall back to city names.
  if (!centres.length && (await Center.exists(exam.examCenters.length ? { city: { $in: exam.examCenters } } : {}))) throw new HttpError(400, 'Every exam centre for this advertisement is deactivated; activate one before assigning roll numbers');
  let n = body.startFrom;
  let assigned = 0;
  let overflow = 0;
  let unallocated = 0;
  const isDup = (e: unknown) => (e as { code?: number }).code === 11000;
  for (const app of pending) {
    const seat = centres.length && !app.center ? await reserveSeat(exam._id, preferenceOrder(centres, app.preferredCenter)) : null;
    if (centres.length && !app.center && !seat) {
      unallocated += 1;
      continue;
    }
    if (seat) app.set(seatFields(seat.center, seat.seatNo, app.preferredCenter));
    else if (!centres.length) app.examCenter ||= app.preferredCenter || exam.examCenters[0] || '';
    if (body.reportingTime || exam.reportingTime) app.reportingTime = body.reportingTime || exam.reportingTime;
    // Only save if no overlapping batch has taken this application; retry on a roll number another batch just used.
    app.$where = { status: 'verified', rollNo: { $exists: false }, center: seat ? null : (app.center ?? null) };
    let saved = false;
    for (;;) {
      while (used.has(`${body.prefix}${n}`)) n += 1;
      app.rollNo = `${body.prefix}${n}`;
      used.add(app.rollNo);
      try {
        await app.save();
        saved = true;
        break;
      } catch (e) {
        if (isDup(e)) continue;
        if (!(e instanceof mongoose.Error.DocumentNotFoundError)) {
          if (seat) await releaseSeat(exam._id, seat.center._id);
          throw e;
        }
        used.delete(app.rollNo);
        break;
      }
    }
    if (!saved) {
      if (seat) await releaseSeat(exam._id, seat.center._id);
      continue;
    }
    if (app.centerOverflow) overflow += 1;
    assigned += 1;
    n += 1;
  }
  await audit(req, { action: 'exam.roll_numbers', entity: 'exam', entityId: exam._id, summary: `${assigned} roll numbers assigned for ${exam.advtNo}${unallocated ? `, ${unallocated} without a seat` : ''}`, changes: { prefix: body.prefix, startFrom: body.startFrom, overflow, unallocated } });
  res.json({ assigned, overflow, unallocated });
});

function appFilter(q: Record<string, any>) {
  const filter: Record<string, any> = {};
  if (q.exam) filter.exam = q.exam;
  if (q.status && APP_STATUS.includes(q.status)) filter.status = q.status;
  else filter.status = { $ne: 'draft' };
  if (q.status === 'all') delete filter.status;
  if (q.feeStatus && FEE_STATUS.includes(q.feeStatus)) filter.feeStatus = q.feeStatus;
  if (q.category && CATEGORIES.includes(q.category)) filter.category = q.category;
  if (q.q) {
    const re = new RegExp(escapeRe(String(q.q).trim()), 'i');
    filter.$or = [{ applicationNo: re }, { confirmationNo: re }, { rollNo: re }, { 'snapshot.user.name': re }, { 'snapshot.user.mobile': re }, { 'snapshot.user.registrationNo': re }];
  }
  return filter;
}

r.get('/applications', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const filter = appFilter(req.query);
  const [total, rows] = await Promise.all([
    Application.countDocuments(filter),
    Application.find(filter)
      .select('applicationNo confirmationNo status feeStatus feeAmount category preferredCenter rollNo examCenter confirmedAt createdAt user exam snapshot.user snapshot.personal.gender snapshot.personal.dob')
      .populate<{ exam: ExamDoc }>('exam', 'advtNo title')
      .populate<{ user: UserDoc }>('user', 'name registrationNo mobile email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  res.json({ total, page, limit, applications: rows });
});

r.get('/applications.csv', async (req, res) => {
  const rows = await Application.find(appFilter(req.query)).populate<{ exam: ExamDoc }>('exam', 'advtNo title').sort({ applicationNo: 1 }).lean();
  const headers = ['Advt No', 'Application No', 'Confirmation No', 'OTR No', 'Name', 'Father/Husband', 'Gender', 'DOB', 'Category', 'PwD', 'Ex-Serviceman', 'Mobile', 'Email', 'District', 'Highest Qualification', 'Percentage', 'Preferred Centre', 'Status', 'Fee', 'Fee Status', 'Roll No', 'Exam Centre', 'Confirmed At'];
  const csv = toCsv(
    headers,
    rows.map((a) => {
      const s = a.snapshot || {};
      const p = s.personal || {};
      const top = (s.education || []).at(-1) || {};
      return [a.exam?.advtNo, a.applicationNo, a.confirmationNo, s.user?.registrationNo, s.user?.name, p.fatherName, p.gender, p.dob ? new Date(p.dob) : '', a.category, p.isPwD ? 'Yes' : 'No', p.isExServiceman ? 'Yes' : 'No', s.user?.mobile, s.user?.email, s.address?.correspondence?.district, top.level, top.percentage ?? top.cgpa ?? top.grade, a.preferredCenter, a.status, a.feeAmount, a.feeStatus, a.rollNo, a.examCenter, a.confirmedAt ? new Date(a.confirmedAt) : ''];
    }),
  );
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="applications.csv"' }).send(`\uFEFF${csv}`);
});

r.get('/applications/:id', async (req, res) => {
  const app = await Application.findById(req.params.id).populate<{ exam: ExamDoc }>('exam').populate<{ user: UserDoc }>('user', 'name registrationNo mobile email dob').populate('verifiedBy', 'name');
  if (!app) throw new HttpError(404, 'Application not found');
  res.json({ application: app });
});

// save() with $where throws DocumentNotFoundError when another request changed the application first.
const changed = (e: unknown): never => {
  if (e instanceof mongoose.Error.DocumentNotFoundError) throw new HttpError(409, 'This application changed in another window. Reload and try again.');
  throw e;
};

// Saves only if status and fee are as read, so a review and a fee change racing each other can't both win.
const saveIfUnchanged = (app: { $where?: Record<string, unknown>; save: () => Promise<unknown> }, before: { status?: unknown; feeStatus?: unknown }) => {
  app.$where = { status: before.status, feeStatus: before.feeStatus };
  return app.save().catch(changed);
};

r.patch('/applications/:id/review', requirePerm('verify'), async (req, res) => {
  const body = z.object({ decision: z.enum(['verified', 'rejected', 'confirmed']), remarks: z.string().trim().max(500).optional().default(''), corrections: z.number().int().min(0).optional() }).parse(req.body);
  const app = await Application.findById(req.params.id);
  if (!app) throw new HttpError(404, 'Application not found');
  if (app.status === 'draft') throw new HttpError(400, 'Candidate has not confirmed this application');
  if (app.status === 'withdrawn') throw new HttpError(400, 'The candidate has withdrawn this application');
  if (body.corrections !== undefined && body.corrections !== (app.corrections || 0)) throw new HttpError(409, 'The candidate corrected this application after you opened it. Reload and review it again.');
  if (body.decision === 'verified' && app.feeStatus === 'pending') throw new HttpError(400, 'Fee is not paid yet');
  if (body.decision === 'rejected' && !body.remarks) throw new HttpError(400, 'Give a reason for rejection');
  const before = app.toObject();
  app.status = body.decision;
  app.remarks = body.remarks;
  app.verifiedAt = new Date();
  app.verifiedBy = req.user._id;
  const seat = body.decision !== 'verified' ? app.center : undefined;
  if (body.decision !== 'verified') app.set({ rollNo: undefined, ...(seat ? noSeat : {}) });
  app.$where = { status: before.status, feeStatus: before.feeStatus, center: before.center ?? null };
  await app.save().catch(changed);
  if (seat) await releaseSeat(app.exam as never, seat);
  await audit(req, { action: 'application.review', entity: 'application', entityId: app._id, summary: `${app.applicationNo} ${body.decision}`, changes: diff(before, app.toObject(), ['status', 'remarks', 'rollNo']) });
  res.json({ application: app });
});

r.patch('/applications/:id/fee', requirePerm('fees'), async (req, res) => {
  const body = z.object({ paid: z.boolean(), paymentRef: z.string().trim().max(80).optional().default(''), paidAt: optDate }).parse(req.body);
  const app = await Application.findById(req.params.id);
  if (!app) throw new HttpError(404, 'Application not found');
  if (app.status === 'draft' || app.feeStatus === 'not_required') throw new HttpError(400, 'No fee is due on this application');
  if (body.paid && !body.paymentRef) throw new HttpError(400, 'Enter the bank / challan reference');
  if (!body.paid && app.status === 'verified') throw new HttpError(400, 'Un-verify the application before reverting the fee');
  if (app.feeStatus === 'paid' && app.paymentMode === 'online') throw new HttpError(400, 'Fee was paid online; refund it from the payment gateway dashboard instead');
  const before = app.toObject();
  app.feeStatus = body.paid ? 'paid' : 'pending';
  app.paymentRef = body.paid ? body.paymentRef : undefined;
  app.paymentMode = body.paid ? 'challan' : undefined;
  app.paidAt = body.paid ? body.paidAt || new Date() : undefined;
  await saveIfUnchanged(app, before);
  await audit(req, { action: body.paid ? 'fee.mark_paid' : 'fee.revert', entity: 'application', entityId: app._id, summary: app.applicationNo, changes: diff(before, app.toObject(), ['feeStatus', 'paymentRef', 'paymentMode', 'paidAt']) });
  res.json({ application: app });
});

r.patch('/applications/:id/center', requirePerm('exams'), async (req, res) => {
  const body = z.object({ centerId: z.string().optional(), examCenter: z.string().trim().max(120).optional().default(''), examCenterAddress: z.string().trim().max(300).optional().default(''), reportingTime: z.string().trim().max(40).optional().default('') }).parse(req.body);
  const app = await Application.findById(req.params.id);
  if (!app) throw new HttpError(404, 'Application not found');
  if (app.status === 'withdrawn') throw new HttpError(400, 'The candidate has withdrawn this application');
  const before = app.toObject();
  const old = app.center;
  if (body.centerId) {
    const centre = await Center.findOne({ _id: body.centerId, active: true });
    if (!centre) throw new HttpError(400, 'Choose an active centre');
    if (String(old) !== String(centre._id)) {
      const seat = await reserveSeat(app.exam as never, [centre]);
      if (!seat) throw new HttpError(409, `${centre.name} is full`);
      app.set(seatFields(centre, seat.seatNo, app.preferredCenter));
    }
  } else {
    app.set({ ...noSeat, examCenter: body.examCenter, examCenterAddress: body.examCenterAddress });
  }
  if (body.reportingTime) app.reportingTime = body.reportingTime;
  app.$where = { status: before.status, center: old ?? null };
  try {
    await app.save();
  } catch (e) {
    if (app.center && String(old) !== String(app.center)) await releaseSeat(app.exam as never, app.center);
    changed(e);
  }
  if (old && String(old) !== String(app.center)) await releaseSeat(app.exam as never, old);
  await audit(req, { action: 'application.center', entity: 'application', entityId: app._id, summary: app.applicationNo, changes: diff(before, app.toObject(), ['examCenter', 'examCenterAddress', 'seatNo', 'reportingTime']) });
  res.json({ application: app });
});

r.get('/candidates', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const filter: Record<string, any> = { role: ROLES.CANDIDATE };
  if (req.query.q) {
    const re = new RegExp(escapeRe(String(req.query.q).trim()), 'i');
    filter.$or = [{ name: re }, { email: re }, { mobile: re }, { registrationNo: re }];
  }
  const [total, users] = await Promise.all([User.countDocuments(filter), User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)]);
  const profiles = await Profile.find({ user: { $in: users.map((u) => u._id) } });
  const byUser = Object.fromEntries(profiles.map((p) => [String(p.user), p]));
  res.json({ total, page, limit, candidates: users.map((u) => ({ ...u.toSafe(), profileComplete: byUser[String(u._id)] ? profileGaps(byUser[String(u._id)]).length === 0 : false })) });
});

r.get('/candidates/:id', async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, role: ROLES.CANDIDATE });
  if (!user) throw new HttpError(404, 'Candidate not found');
  const profile = await Profile.findOne({ user: user._id });
  const applications = await Application.find({ user: user._id }).select('-snapshot').populate<{ exam: ExamDoc }>('exam', 'advtNo title');
  res.json({ user: user.toSafe(), profile, gaps: profile ? profileGaps(profile) : [], applications });
});

r.patch('/candidates/:id/status', requirePerm('candidates'), async (req, res) => {
  const { status } = z.object({ status: z.enum(['active', 'disabled']) }).parse(req.body);
  const user = await User.findOneAndUpdate({ _id: req.params.id, role: ROLES.CANDIDATE }, { status }, { returnDocument: 'after' });
  if (!user) throw new HttpError(404, 'Candidate not found');
  await audit(req, { action: `candidate.${status === 'active' ? 'enable' : 'disable'}`, entity: 'user', entityId: user._id, summary: user.registrationNo || user.email });
  res.json({ user: user.toSafe() });
});

export default r;
