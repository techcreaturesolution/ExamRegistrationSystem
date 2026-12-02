import { Router, type Request } from 'express';
import { z } from 'zod';
import { Application } from '../models/Application.js';
import { Exam, type ExamDoc } from '../models/Exam.js';
import { Payment } from '../models/Payment.js';
import { env } from '../config/env.js';
import { buildSnapshot, newApplicationNo, newConfirmationNo } from '../services/applications.js';
import { checkEligibility } from '../services/eligibility.js';
import { notify } from '../services/notify.js';
import { assertPayable, checkoutSignatureValid, completePayment, createOrder, recheckPayment, redirectCheckout } from '../services/payments.js';
import { isPdfKind, pdfAvailable, pdfFileName, renderPdf } from '../services/pdf.js';
import { profileGaps } from '../services/profile.js';
import { HttpError } from '../utils/httpError.js';
import { loadProfile } from './profile.js';

const r = Router();

async function ownApplication(req: Request) {
  const app = await Application.findOne({ _id: req.params.id, user: req.user._id }).populate<{ exam: ExamDoc }>('exam');
  if (!app) throw new HttpError(404, 'Application not found');
  return app;
}

r.get('/', async (req, res) => {
  const apps = await Application.find({ user: req.user._id }).select('-snapshot').populate<{ exam: ExamDoc }>('exam', 'advtNo title postName department applyEnd examDate status callLetterReleased').sort({ createdAt: -1 });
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
    category: profile.personal?.category,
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
    category: profile.personal?.category,
    eligibility,
    feeAmount: eligibility.fee,
    feeStatus: eligibility.fee > 0 ? 'pending' : 'not_required',
    challanNo: eligibility.fee > 0 ? `CH${app.applicationNo}` : undefined,
    snapshot: buildSnapshot(req.user, profile),
  });
  await app.save();
  await notify(req.user, {
    subject: `Application confirmed – ${app.exam.advtNo}`,
    text: `Dear ${req.user.name},\n\nYour application for ${app.exam.title} (Advt. ${app.exam.advtNo}) is confirmed.\nApplication No.: ${app.applicationNo}\nConfirmation No.: ${app.confirmationNo}\n${app.feeStatus === 'pending' ? `Fee due: Rs. ${app.feeAmount}. Pay online or with the challan at ${env.publicUrl}/applications/${app._id}\n` : ''}\n${env.orgName}`,
    sms: `Application ${app.applicationNo} for ${app.exam.advtNo} confirmed. Confirmation no. ${app.confirmationNo}. ${env.orgName}`,
  });
  res.json({ application: app });
});

r.get('/:id/payments', async (req, res) => {
  const app = await ownApplication(req);
  res.json({ payments: await Payment.find({ application: app._id }).select('-__v').sort({ createdAt: -1 }) });
});

r.post('/:id/payment/order', async (req, res) => {
  const body = z.object({ provider: z.enum(['razorpay', 'payu', 'ccavenue', 'demo']).optional() }).parse(req.body || {});
  const app = await ownApplication(req);
  assertPayable(app);
  const payment = await createOrder(app, body.provider);
  res.status(201).json({
    provider: payment.provider,
    keyId: payment.provider === 'razorpay' ? env.razorpay.keyId : undefined,
    orderId: payment.orderId,
    amount: Math.round(payment.amount * 100),
    currency: payment.currency,
    name: env.orgName,
    description: `Fee – ${app.exam.advtNo} (${app.applicationNo})`,
    prefill: { name: req.user.name, email: req.user.email, contact: req.user.mobile },
    redirect: redirectCheckout(payment, app, req.user),
  });
});

r.post('/:id/payment/:orderId/recheck', async (req, res) => {
  const app = await ownApplication(req);
  const payment = await Payment.findOne({ orderId: req.params.orderId, application: app._id });
  if (!payment) throw new HttpError(404, 'Payment order not found');
  await recheckPayment(payment);
  res.json({ payment, application: await Application.findById(app._id).populate<{ exam: ExamDoc }>('exam') });
});

r.post('/:id/payment/verify', async (req, res) => {
  const app = await ownApplication(req);
  const body = z.object({ orderId: z.string().min(1), paymentId: z.string().trim().max(80).optional(), signature: z.string().max(200).optional() }).parse(req.body);
  const payment = await Payment.findOne({ orderId: body.orderId, application: app._id });
  if (!payment) throw new HttpError(404, 'Payment order not found');
  if (payment.status === 'paid') return res.json({ application: await completePayment(payment, payment.paymentId!) });
  assertPayable(app);
  if (payment.provider === 'razorpay') {
    if (!body.paymentId || !checkoutSignatureValid(payment.orderId, body.paymentId, body.signature ?? '')) {
      payment.set({ status: 'failed', error: 'Signature verification failed' });
      await payment.save();
      throw new HttpError(400, 'Payment verification failed');
    }
    return res.json({ application: await completePayment(payment, body.paymentId) });
  }
  if (!env.demoMode) throw new HttpError(400, 'Demo payments are disabled');
  res.json({ application: await completePayment(payment, `DEMO${Date.now().toString(36).toUpperCase()}`) });
});

r.get('/:id/call-letter', async (req, res) => {
  const app = await ownApplication(req);
  if (app.status !== 'verified' || !app.rollNo || !app.exam.callLetterReleased) throw new HttpError(400, 'Call letter is not available yet');
  res.json({ application: app });
});

r.get('/:id/pdf/:kind', async (req, res) => {
  const app = await ownApplication(req);
  const kind = String(req.params.kind);
  if (!isPdfKind(kind)) throw new HttpError(400, 'Unknown document');
  const why = pdfAvailable(kind, app);
  if (why) throw new HttpError(400, why);
  const payment = kind === 'receipt' && app.paymentMode === 'online' ? await Payment.findOne({ application: app._id, paymentId: app.paymentRef, status: 'paid' }) : null;
  const pdf = await renderPdf(kind, app, { payment });
  res.type('application/pdf').attachment(pdfFileName(kind, app)).send(pdf);
});

export default r;
