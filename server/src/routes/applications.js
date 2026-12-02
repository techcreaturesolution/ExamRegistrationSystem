import { Router } from 'express';
import { z } from 'zod';
import { Application } from '../models/Application.js';
import { Exam } from '../models/Exam.js';
import { buildSnapshot, newApplicationNo, newConfirmationNo } from '../services/applications.js';
import { checkEligibility } from '../services/eligibility.js';
import { profileGaps } from '../services/profile.js';
import { HttpError } from '../utils/httpError.js';
import { loadProfile } from './profile.js';

const r = Router();

async function ownApplication(req) {
  const app = await Application.findOne({ _id: req.params.id, user: req.user._id }).populate('exam');
  if (!app) throw new HttpError(404, 'Application not found');
  return app;
}

r.get('/', async (req, res) => {
  const apps = await Application.find({ user: req.user._id }).select('-snapshot').populate('exam', 'advtNo title postName department applyEnd examDate status callLetterReleased').sort({ createdAt: -1 });
  res.json({ applications: apps });
});

r.post('/', async (req, res) => {
  const body = z.object({ examId: z.string().min(1), preferredCenter: z.string().trim().max(80).optional().default('') }).parse(req.body);
  const exam = await Exam.findById(body.examId);
  if (!exam || exam.status === 'draft') throw new HttpError(404, 'Advertisement not found');
  if (!exam.isOpen()) throw new HttpError(400, 'Online application is not open for this advertisement');
  const existing = await Application.findOne({ user: req.user._id, exam: exam._id });
  if (existing) throw new HttpError(409, 'You have already applied for this advertisement', { applicationId: String(existing._id) });
  if (body.preferredCenter && exam.examCenters.length && !exam.examCenters.includes(body.preferredCenter)) throw new HttpError(400, 'Choose an exam centre from the list');
  const profile = await loadProfile(req.user._id);
  const eligibility = checkEligibility(exam, profile);
  if (!eligibility.eligible) throw new HttpError(422, 'You are not eligible for this advertisement', eligibility.reasons);
  const app = await Application.create({
    user: req.user._id,
    exam: exam._id,
    applicationNo: await newApplicationNo(exam),
    preferredCenter: body.preferredCenter,
    category: profile.personal.category,
    feeAmount: eligibility.fee,
    eligibility,
  });
  res.status(201).json({ application: app });
});

r.get('/:id', async (req, res) => {
  const app = await ownApplication(req);
  let live;
  if (app.status === 'draft') {
    const profile = await loadProfile(req.user._id);
    live = { eligibility: checkEligibility(app.exam, profile), gaps: profileGaps(profile) };
  }
  res.json({ application: app, live });
});

r.patch('/:id', async (req, res) => {
  const app = await ownApplication(req);
  if (app.status !== 'draft') throw new HttpError(400, 'Confirmed applications cannot be edited');
  const { preferredCenter } = z.object({ preferredCenter: z.string().trim().max(80) }).parse(req.body);
  if (preferredCenter && app.exam.examCenters.length && !app.exam.examCenters.includes(preferredCenter)) throw new HttpError(400, 'Choose an exam centre from the list');
  app.preferredCenter = preferredCenter;
  await app.save();
  res.json({ application: app });
});

r.delete('/:id', async (req, res) => {
  const app = await ownApplication(req);
  if (app.status !== 'draft') throw new HttpError(400, 'Only unconfirmed applications can be deleted');
  await app.deleteOne();
  res.json({ ok: true });
});

r.post('/:id/confirm', async (req, res) => {
  const app = await ownApplication(req);
  if (app.status !== 'draft') throw new HttpError(400, 'Application is already confirmed');
  if (!app.exam.isOpen()) throw new HttpError(400, 'Last date for online application is over');
  const profile = await loadProfile(req.user._id);
  const gaps = profileGaps(profile);
  if (gaps.length) throw new HttpError(422, 'Complete your profile before confirming', gaps.map((g) => g.message));
  const eligibility = checkEligibility(app.exam, profile);
  if (!eligibility.eligible) throw new HttpError(422, 'You are not eligible for this advertisement', eligibility.reasons);
  if (app.exam.examCenters.length && !app.preferredCenter) throw new HttpError(400, 'Select a preferred exam centre');
  app.set({
    status: 'confirmed',
    confirmationNo: await newConfirmationNo(),
    confirmedAt: new Date(),
    category: profile.personal.category,
    eligibility,
    feeAmount: eligibility.fee,
    feeStatus: eligibility.fee > 0 ? 'pending' : 'not_required',
    challanNo: eligibility.fee > 0 ? `CH${app.applicationNo}` : undefined,
    snapshot: buildSnapshot(req.user, profile),
  });
  await app.save();
  res.json({ application: app });
});

r.get('/:id/call-letter', async (req, res) => {
  const app = await ownApplication(req);
  if (app.status !== 'verified' || !app.rollNo || !app.exam.callLetterReleased) throw new HttpError(400, 'Call letter is not available yet');
  res.json({ application: app });
});

export default r;
