/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Application } from '../models/Application.js';
import { Center } from '../models/Center.js';
import { Exam } from '../models/Exam.js';
import { SeatLoad } from '../models/SeatLoad.js';
import { requirePerm } from '../middleware/auth.js';
import { audit, diff } from '../services/audit.js';
import { renderAttendance } from '../services/pdf.js';
import { examCentres } from '../services/seats.js';
import { toCsv } from '../utils/csv.js';
import { HttpError } from '../utils/httpError.js';

/* Admin: exam centre master, seat usage per advertisement and exam-day handoff files. Mounted inside /admin. */
const r = Router();
const MAX_SHEET = 1000;

const centreSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,12}$/, 'Code: 2-12 letters, digits or -'),
  name: z.string().trim().min(2).max(160),
  address: z.string().trim().max(300).optional().default(''),
  city: z.string().trim().min(2).max(80),
  district: z.string().trim().min(2).max(80),
  capacity: z.coerce.number().int().min(0).max(100000),
  order: z.coerce.number().int().min(0).max(10000).optional().default(0),
  active: z.boolean().optional().default(true),
});

const maxUsed = async (center: mongoose.Types.ObjectId): Promise<number> => (await SeatLoad.findOne({ center }).sort({ used: -1 }).lean())?.used || 0;

r.get('/centres', async (_req, res) => {
  res.json({ centres: await Center.find().sort({ district: 1, city: 1, order: 1, code: 1 }).lean() });
});

r.post('/centres', requirePerm('exams'), async (req, res) => {
  const body = centreSchema.parse(req.body);
  if (await Center.exists({ code: body.code })) throw new HttpError(409, 'A centre with this code exists');
  const centre = await Center.create(body);
  await audit(req, { action: 'centre.create', entity: 'centre', entityId: centre._id, summary: `${centre.code} ${centre.name}, ${centre.city} (${centre.capacity} seats)` });
  res.status(201).json({ centre });
});

r.patch('/centres/:id', requirePerm('exams'), async (req, res) => {
  // partial() still fills defaults for omitted fields; keep only the fields that were sent.
  const parsed = centreSchema.partial().parse(req.body);
  const body = Object.fromEntries(Object.entries(parsed).filter(([k]) => Object.hasOwn(req.body || {}, k))) as typeof parsed;
  const centre = await Center.findById(req.params.id);
  if (!centre) throw new HttpError(404, 'Centre not found');
  if (body.code && body.code !== centre.code && (await Center.exists({ code: body.code }))) throw new HttpError(409, 'A centre with this code exists');
  const used = await maxUsed(centre._id);
  if (body.capacity !== undefined && body.capacity < used) throw new HttpError(400, `${used} seats are already allocated here; capacity cannot go below that`);
  const before = centre.toObject();
  centre.set(body);
  await centre.save();
  // A roll-number batch may have taken seats while this was saved; undo the whole edit if it cut below the seats now in use.
  if (body.capacity !== undefined && body.capacity < (await maxUsed(centre._id))) {
    centre.set(Object.fromEntries(Object.keys(body).map((k) => [k, before[k as keyof typeof before]])));
    await centre.save();
    throw new HttpError(409, 'Seats were allocated here while you saved; capacity cannot go below them. Reload and try again.');
  }
  await audit(req, { action: 'centre.update', entity: 'centre', entityId: centre._id, summary: centre.code, changes: diff(before, centre.toObject(), Object.keys(body)) });
  res.json({ centre });
});

r.delete('/centres/:id', requirePerm('exams'), async (req, res) => {
  const centre = await Center.findById(req.params.id);
  if (!centre) throw new HttpError(404, 'Centre not found');
  if (await Application.exists({ center: centre._id })) throw new HttpError(400, 'Candidates are allocated here; deactivate the centre instead');
  await SeatLoad.deleteMany({ center: centre._id });
  await centre.deleteOne();
  await audit(req, { action: 'centre.delete', entity: 'centre', entityId: centre._id, summary: `${centre.code} ${centre.name}` });
  res.json({ ok: true });
});

async function loadExam(id: string) {
  const exam = await Exam.findById(id);
  if (!exam) throw new HttpError(404, 'Advertisement not found');
  return exam;
}

r.get('/exams/:id/seating', async (req, res) => {
  const exam = await loadExam(String(req.params.id));
  const serving = await examCentres(exam);
  const [loads, perCentre, demand, awaiting] = await Promise.all([
    SeatLoad.find({ exam: exam._id }).lean(),
    Application.aggregate([{ $match: { exam: exam._id, center: { $exists: true } } }, { $group: { _id: '$center', allocated: { $sum: 1 }, overflow: { $sum: { $cond: ['$centerOverflow', 1, 0] } } } }]),
    Application.aggregate([{ $match: { exam: exam._id, status: { $in: ['confirmed', 'verified'] } } }, { $group: { _id: '$preferredCenter', n: { $sum: 1 } } }]),
    Application.countDocuments({ exam: exam._id, status: 'verified', rollNo: { $exists: false }, ...(exam.consentRequired ? { 'consent.given': true } : {}) }),
  ]);
  const ids = new Set([...serving.map((c) => String(c._id)), ...perCentre.map((p) => String(p._id))]);
  const centres = await Center.find({ _id: { $in: [...ids] } }).sort({ district: 1, city: 1, order: 1, code: 1 }).lean();
  const used = Object.fromEntries(loads.map((l) => [String(l.center), l.used]));
  const stats = Object.fromEntries(perCentre.map((p) => [String(p._id), p]));
  res.json({
    exam: { _id: exam._id, advtNo: exam.advtNo, title: exam.title, examCenters: exam.examCenters, callLetterReleased: exam.callLetterReleased, centerChangeStart: exam.centerChangeStart, centerChangeEnd: exam.centerChangeEnd },
    centres: centres.map((c) => ({ ...c, used: used[String(c._id)] || 0, allocated: stats[String(c._id)]?.allocated || 0, overflow: stats[String(c._id)]?.overflow || 0, serving: serving.some((s) => String(s._id) === String(c._id)) })),
    demand: exam.examCenters.map((city) => ({ city, preferred: demand.find((d) => d._id === city)?.n || 0, seats: serving.filter((c) => c.city === city).reduce((s, c) => s + c.capacity, 0) })),
    awaiting,
  });
});

async function centreApps(examId: mongoose.Types.ObjectId, centreId: unknown) {
  if (!centreId || !mongoose.isValidObjectId(centreId)) throw new HttpError(400, 'Choose a centre');
  const centre = await Center.findById(centreId);
  if (!centre) throw new HttpError(404, 'Centre not found');
  const apps = await Application.find({ exam: examId, center: centre._id, rollNo: { $type: 'string' } }).sort({ seatNo: 1, rollNo: 1 }).limit(MAX_SHEET + 1);
  if (!apps.length) throw new HttpError(400, 'No candidates with roll numbers at this centre');
  if (apps.length > MAX_SHEET) throw new HttpError(400, `More than ${MAX_SHEET} candidates at one centre`);
  return { centre, apps };
}

r.get('/exams/:id/seating.csv', async (req, res) => {
  const exam = await loadExam(String(req.params.id));
  const { centre, apps } = await centreApps(exam._id, req.query.centre);
  const rows = apps.map((a: any) => {
    const p = a.snapshot?.personal || {};
    return [centre.code, a.seatNo, a.rollNo, a.applicationNo, [p.surname, p.firstName, p.middleName].filter(Boolean).join(' '), p.gender, p.dob ? new Date(p.dob) : '', a.category, p.isPwD ? 'Yes' : 'No', a.medium || '', a.preferredCenter, a.centerOverflow ? 'Yes' : 'No'];
  });
  res.type('text/csv').attachment(`seating-${exam.advtNo.replace(/[^A-Za-z0-9]/g, '')}-${centre.code}.csv`).send(toCsv(['Centre', 'Seat', 'Roll No', 'Application No', 'Name', 'Gender', 'DOB', 'Category', 'PwD', 'Medium', 'Preferred city', 'Overflow'], rows));
});

r.get('/exams/:id/attendance.pdf', async (req, res) => {
  const exam = await loadExam(String(req.params.id));
  const { centre, apps } = await centreApps(exam._id, req.query.centre);
  const pdf = await renderAttendance(exam.toObject(), centre.toObject(), apps.map((a) => a.toObject()));
  res.type('application/pdf').attachment(`attendance-${exam.advtNo.replace(/[^A-Za-z0-9]/g, '')}-${centre.code}.pdf`).send(pdf);
});

export default r;
