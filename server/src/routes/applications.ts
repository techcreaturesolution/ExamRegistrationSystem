import { Router, type Request } from 'express';
import mongoose, { type Types } from 'mongoose';
import { z } from 'zod';
import { Application } from '../models/Application.js';
import { Exam, type ExamDoc } from '../models/Exam.js';
import { Payment } from '../models/Payment.js';
import { env } from '../config/env.js';
import { buildSnapshot, newApplicationNo, newConfirmationNo } from '../services/applications.js';
import { checkEligibility } from '../services/eligibility.js';
import { notify } from '../services/notify.js';
import { formGaps, formSchema, cleanForm, endOfDay, type FormInput } from '../services/appForm.js';
import { applyLateFee, assertPayable, checkoutSignatureValid, completePayment, createOrder, recheckPayment, redirectCheckout } from '../services/payments.js';
import { isPdfKind, pdfAvailable, pdfFileName, renderPdf } from '../services/pdf.js';
import { profileGaps } from '../services/profile.js';
import { centreChangeOpen, examCentres, noSeat, releaseSeat, reserveSeat, seatFields } from '../services/seats.js';
import { SeatLoad } from '../models/SeatLoad.js';
import { AnswerKey } from '../models/AnswerKey.js';
import { Objection } from '../models/Objection.js';
import { Result } from '../models/Result.js';
import { cutoffFor, objectionWindow, parseKey } from '../services/results.js';
import { HttpError } from '../utils/httpError.js';
import { loadProfile } from './profile.js';


// Questions as the candidate answered them, so later advertisement edits do not change printed answers.
const questionSnapshot = (exam: { questions?: { key: string; label: string; type: string }[] }) => (exam.questions || []).map((q) => ({ key: q.key, label: q.label, type: q.type }));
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
  const body = formSchema.extend({ examId: z.string().min(1) }).parse(req.body);
  const exam = await Exam.findById(body.examId);
  if (!exam || exam.status === 'draft') throw new HttpError(404, 'Advertisement not found');
  if (!exam.isOpen()) throw new HttpError(400, 'Online application is not open for this advertisement');
  const existing = await Application.findOne({ user: req.user._id, exam: exam._id });
  if (existing) throw new HttpError(409, 'You have already applied for this advertisement', { applicationId: String(existing._id) });
  const form = cleanForm(exam, body);
  const profile = await loadProfile(req.user._id);
  const eligibility = checkEligibility(exam, profile);
  if (!eligibility.eligible) throw new HttpError(422, 'You are not eligible for this advertisement', eligibility.reasons);
  const app = await Application.create({
    user: req.user._id,
    exam: exam._id,
    applicationNo: await newApplicationNo(exam),
    ...form,
    category: profile.personal?.category,
    feeAmount: eligibility.fee,
    eligibility,
  });
  res.status(201).json({ application: app });
});

r.get('/:id', async (req, res) => {
  const app = await ownApplication(req);
  // Printing the challan in the late-fee window fixes the late fee on the application, as the PDF challan does.
  if (req.query.challan && ['confirmed', 'verified'].includes(app.status)) await applyLateFee(app);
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
  const input = formSchema.parse(req.body);
  const form = cleanForm(app.exam, input);
  // Draft saves send only the answers that changed; an empty value clears one.
  if (input.answers) {
    const merged: Record<string, unknown> = { ...(app.answers || {}), ...form.answers };
    for (const [k, v] of Object.entries(input.answers)) if (v === '') delete merged[k];
    form.answers = merged as typeof form.answers;
  }
  app.set(form);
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
  // Re-check saved choices against the advertisement as it is now (options or questions may have changed).
  app.set(cleanForm(app.exam, { preferredCenter: app.preferredCenter || undefined, postCode: app.postCode || undefined, medium: app.medium || undefined, answers: (app.answers || {}) as FormInput['answers'] }));
  const formMissing = formGaps(app.exam, app);
  if (formMissing.length) throw new HttpError(400, formMissing[0], formMissing);
  app.set({
    status: 'confirmed',
    confirmationNo: await newConfirmationNo(),
    confirmedAt: new Date(),
    category: profile.personal?.category,
    eligibility,
    feeAmount: eligibility.fee,
    feeStatus: eligibility.fee > 0 ? 'pending' : 'not_required',
    challanNo: eligibility.fee > 0 ? `CH${app.applicationNo}` : undefined,
    snapshot: { ...buildSnapshot(req.user, profile), questions: questionSnapshot(app.exam) },
  });
  await app.save();
  await notify(req.user, {
    subject: `Application confirmed – ${app.exam.advtNo}`,
    text: `Dear ${req.user.name},\n\nYour application for ${app.exam.title} (Advt. ${app.exam.advtNo}) is confirmed.\nApplication No.: ${app.applicationNo}\nConfirmation No.: ${app.confirmationNo}\n${app.feeStatus === 'pending' ? `Fee due: Rs. ${app.feeAmount}. Pay online or with the challan at ${env.publicUrl}/applications/${app._id}\n` : ''}\n${env.orgName}`,
    sms: `Application ${app.applicationNo} for ${app.exam.advtNo} confirmed. Confirmation no. ${app.confirmationNo}. ${env.orgName}`,
  });
  res.json({ application: app });
});

// Correction window: a confirmed (not yet verified) application can be updated from the current profile.
r.post('/:id/correct', async (req, res) => {
  const app = await ownApplication(req);
  if (app.status !== 'confirmed') throw new HttpError(400, app.status === 'draft' ? 'Edit and confirm the draft instead' : 'This application can no longer be corrected');
  const until = endOfDay(app.exam.correctionEnd || app.exam.applyEnd);
  if (new Date() < app.exam.applyStart || (until && new Date() > until)) throw new HttpError(400, 'The correction window is closed');
  app.set(cleanForm(app.exam, formSchema.parse(req.body || {})));
  const profile = await loadProfile(req.user._id);
  const gaps = profileGaps(profile);
  if (gaps.length) throw new HttpError(422, 'Complete your profile before submitting the correction', gaps.map((g) => g.message));
  const eligibility = checkEligibility(app.exam, profile);
  if (!eligibility.eligible) throw new HttpError(422, 'After this correction you would not be eligible', eligibility.reasons);
  const formMissing = formGaps(app.exam, app);
  if (formMissing.length) throw new HttpError(400, formMissing[0], formMissing);
  const fee = eligibility.fee + (app.lateFee || 0);
  if (app.feeStatus === 'paid' && fee > app.feeAmount) throw new HttpError(400, `This correction raises the fee from Rs. ${app.feeAmount} to Rs. ${fee}; contact the helpdesk`);
  if (app.feeStatus !== 'paid') {
    app.set({ feeAmount: eligibility.fee > 0 ? fee : 0, feeStatus: eligibility.fee > 0 ? 'pending' : 'not_required', challanNo: eligibility.fee > 0 ? `CH${app.applicationNo}` : undefined });
    if (!eligibility.fee) app.lateFee = 0;
  }
  app.set({ eligibility, category: profile.personal?.category, snapshot: { ...buildSnapshot(req.user, profile), questions: questionSnapshot(app.exam) }, corrections: (app.corrections || 0) + 1, correctedAt: new Date() });
  await app.save();
  await notify(req.user, {
    subject: `Application corrected – ${app.exam.advtNo}`,
    text: `Dear ${req.user.name},\n\nYour application ${app.applicationNo} (Confirmation No. ${app.confirmationNo}) was corrected on ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}. Print the updated application form.\n\n${env.orgName}`,
    sms: `Application ${app.applicationNo} corrected. Print the updated form. ${env.orgName}`,
  });
  res.json({ application: app });
});

r.post('/:id/withdraw', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body || {});
  const app = await ownApplication(req);
  if (!['confirmed', 'verified'].includes(app.status)) throw new HttpError(400, 'Only confirmed applications can be withdrawn');
  if (app.exam.callLetterReleased) throw new HttpError(400, 'Call letters are released; candidature can no longer be withdrawn');
  if (app.exam.examDate && new Date() > app.exam.examDate) throw new HttpError(400, 'The exam date is over');
  const seat = app.center;
  const prior = app.status;
  app.set({ status: 'withdrawn', withdrawnAt: new Date(), withdrawReason: reason, rollNo: undefined, ...noSeat });
  // Only if no admin moved the seat or changed the status meanwhile, so the right seat is released exactly once.
  app.$where = { status: prior, center: seat ?? null };
  await app.save().catch((e) => {
    throw e instanceof mongoose.Error.DocumentNotFoundError ? new HttpError(409, 'Your application changed in another window. Reload and try again.') : e;
  });
  await releaseSeat(app.exam._id, seat);
  await Payment.updateMany({ application: app._id, status: 'created' }, { $set: { status: 'failed', error: 'Application withdrawn' } });
  await notify(req.user, {
    subject: `Candidature withdrawn – ${app.exam.advtNo}`,
    text: `Dear ${req.user.name},\n\nYour application ${app.applicationNo} for ${app.exam.title} is withdrawn. ${app.feeStatus === 'paid' ? 'Fees paid are not refunded on withdrawal unless the advertisement says so.' : ''}\n\n${env.orgName}`,
    sms: `Application ${app.applicationNo} withdrawn. ${env.orgName}`,
  });
  res.json({ application: app });
});

// Exam consent: the candidate confirms they will appear (and may change the exam medium) before consentEnd.
r.post('/:id/consent', async (req, res) => {
  const body = z.object({ given: z.boolean(), medium: z.string().trim().max(40).optional() }).parse(req.body || {});
  const app = await ownApplication(req);
  if (!app.exam.consentRequired) throw new HttpError(400, 'This exam does not ask for consent');
  if (!['confirmed', 'verified'].includes(app.status)) throw new HttpError(400, 'Only confirmed applications can give consent');
  if (app.feeStatus === 'pending') throw new HttpError(400, 'Pay the fee before giving consent');
  const until = endOfDay(app.exam.consentEnd);
  if (until && new Date() > until) throw new HttpError(400, 'The last date for exam consent is over');
  if (app.rollNo) throw new HttpError(400, 'Roll number is already assigned; consent can no longer change');
  if (body.medium !== undefined) app.set(cleanForm(app.exam, { medium: body.medium }));
  app.consent = { given: body.given, at: new Date() };
  await app.save();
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
  await applyLateFee(app);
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
  const forObjections = payment.purpose === 'objection';
  const settle = async (paymentId: string) => {
    const done = await completePayment(payment, paymentId);
    if (forObjections) return res.json({ application: done, objections: await Objection.find({ application: app._id }).sort({ questionNo: 1 }) });
    if (done?.feeStatus === 'pending') throw new HttpError(409, 'This payment was for an earlier fee amount, so the fee is still due. The accounts section will refund or adjust it; contact the helpdesk.');
    res.json({ application: done });
  };
  if (payment.status === 'paid') return settle(payment.paymentId!);
  if (forObjections) {
    if (!objectionWindow(app.exam)) throw new HttpError(400, 'The objection window is closed');
  } else assertPayable(app);
  if (payment.provider === 'razorpay') {
    if (!body.paymentId || !checkoutSignatureValid(payment.orderId, body.paymentId, body.signature ?? '')) {
      payment.set({ status: 'failed', error: 'Signature verification failed' });
      await payment.save();
      throw new HttpError(400, 'Payment verification failed');
    }
    return settle(body.paymentId);
  }
  if (!env.demoMode) throw new HttpError(400, 'Demo payments are disabled');
  await settle(`DEMO${Date.now().toString(36).toUpperCase()}`);
});

// Centre-change window: cities the candidate may move to, with seats left once seats are allocated.
r.get('/:id/center-options', async (req, res) => {
  const app = await ownApplication(req);
  const centres = await examCentres(app.exam);
  const loads = await SeatLoad.find({ exam: app.exam._id }).lean();
  const used = Object.fromEntries(loads.map((l) => [String(l.center), l.used]));
  const options = app.exam.examCenters.map((city) => {
    const inCity = centres.filter((c) => c.city === city);
    return { city, seatsLeft: inCity.length ? inCity.reduce((s, c) => s + Math.max(0, c.capacity - (used[String(c._id)] || 0)), 0) : null };
  });
  res.json({ open: centreChangeOpen(app.exam) && ['confirmed', 'verified'].includes(app.status) && !app.exam.callLetterReleased, start: app.exam.centerChangeStart, end: app.exam.centerChangeEnd, options });
});

r.post('/:id/center', async (req, res) => {
  const { city } = z.object({ city: z.string().trim().min(1).max(80) }).parse(req.body || {});
  const app = await ownApplication(req);
  if (!['confirmed', 'verified'].includes(app.status)) throw new HttpError(400, 'Only confirmed applications can change centre');
  if (app.exam.callLetterReleased) throw new HttpError(400, 'Hall tickets are released; the centre can no longer change');
  if (!centreChangeOpen(app.exam)) throw new HttpError(400, 'The centre-change window is not open');
  if (!app.exam.examCenters.includes(city)) throw new HttpError(400, 'Choose an exam centre from the list');
  if (city === app.preferredCenter && (!app.center || !app.centerOverflow)) throw new HttpError(400, 'This is already your centre');
  const old = app.center;
  if (old) {
    const seat = await reserveSeat(app.exam._id, (await examCentres(app.exam)).filter((c) => c.city === city));
    if (!seat) throw new HttpError(409, `No seats left at ${city}. Choose another centre.`);
    const moved = await Application.updateOne({ _id: app._id, center: old }, { $set: { ...seatFields(seat.center, seat.seatNo, city), preferredCenter: city }, $inc: { centerChanges: 1 } });
    if (!moved.modifiedCount) {
      await releaseSeat(app.exam._id, seat.center._id);
      throw new HttpError(409, 'Your centre changed in another window. Reload and try again.');
    }
    await releaseSeat(app.exam._id, old);
  } else {
    // Without a centre master the default venue is the city itself, so move it; keep a venue staff set by hand.
    await Application.updateOne({ _id: app._id }, { $set: { preferredCenter: city, ...(app.rollNo && app.examCenter === app.preferredCenter ? { examCenter: city } : {}) }, $inc: { centerChanges: 1 } });
  }
  const updated = await Application.findById(app._id).populate<{ exam: ExamDoc }>('exam');
  await notify(req.user, { subject: `Exam centre changed – ${app.exam.advtNo}`, text: `Dear ${req.user.name},\n\nYour exam centre for application ${app.applicationNo} is now ${updated!.examCenter || city}.\n\n${env.orgName}`, sms: `Exam centre for ${app.applicationNo} changed to ${updated!.examCenter || city}. ${env.orgName}` });
  res.json({ application: updated });
});

/** The candidate's published result with the cut-off that applied, or null. */
export async function resultCard(app: { _id: Types.ObjectId; exam: Pick<ExamDoc, 'resultPublished' | 'cutoffs'> }) {
  if (!app.exam?.resultPublished) return null;
  const r = await Result.findOne({ application: app._id }).select('-responses').lean();
  return r ? { ...r, cutoff: cutoffFor(app.exam, r.category) } : null;
}

// Answer keys, objection window, own objections and (once published) the result.
r.get('/:id/results-info', async (req, res) => {
  const app = await ownApplication(req);
  const keys = await AnswerKey.find({ exam: app.exam._id, publishedAt: { $exists: true } }).select('stage publishedAt answers').lean();
  const e = app.exam;
  res.json({
    keys: Object.fromEntries(keys.map((k) => [k.stage, { publishedAt: k.publishedAt, questions: k.answers.length }])),
    objection: { open: objectionWindow(e) && Boolean(app.rollNo) && keys.some((k) => k.stage === 'provisional') && !keys.some((k) => k.stage === 'final'), start: e.objectionStart, end: e.objectionEnd, fee: e.objectionFee || 0 },
    objections: await Objection.find({ application: app._id }).sort({ questionNo: 1 }),
    result: await resultCard(app),
  });
});

async function objectionGuard(app: Awaited<ReturnType<typeof ownApplication>>) {
  if (app.status !== 'verified' || !app.rollNo) throw new HttpError(400, 'Only candidates with a roll number can raise objections');
  if (!objectionWindow(app.exam)) throw new HttpError(400, 'The objection window is closed');
  const prov = await AnswerKey.findOne({ exam: app.exam._id, stage: 'provisional', publishedAt: { $exists: true } });
  if (!prov) throw new HttpError(400, 'The provisional answer key is not published');
  if (await AnswerKey.exists({ exam: app.exam._id, stage: 'final', publishedAt: { $exists: true } })) throw new HttpError(400, 'The final answer key is already published');
  return prov;
}

r.post('/:id/objections', async (req, res) => {
  const app = await ownApplication(req);
  const prov = await objectionGuard(app);
  const body = z.object({ items: z.array(z.object({ questionNo: z.coerce.number().int().min(1), claimed: z.string().trim().min(1).max(20), reason: z.string().trim().min(10).max(1000) })).min(1).max(25) }).parse(req.body);
  const nos = body.items.map((i) => i.questionNo);
  if (new Set(nos).size !== nos.length) throw new HttpError(400, 'Each question can be objected to only once');
  for (const i of body.items) {
    if (i.questionNo > prov.answers.length) throw new HttpError(400, `There is no question ${i.questionNo}`);
    const [claimed] = parseKey(i.claimed, 1);
    if (claimed === prov.answers[i.questionNo - 1]) throw new HttpError(400, `Question ${i.questionNo}: your answer is the same as the key`);
    i.claimed = claimed;
  }
  const dup = await Objection.find({ application: app._id, questionNo: { $in: nos } }).select('questionNo').lean();
  if (dup.length) throw new HttpError(409, `You have already objected to question ${dup.map((d) => d.questionNo).join(', ')}`);
  const fee = app.exam.objectionFee || 0;
  const created = await Objection.insertMany(
    body.items.map((i) => ({ exam: app.exam._id, application: app._id, user: req.user._id, questionNo: i.questionNo, keyAnswer: prov.answers[i.questionNo - 1], claimed: i.claimed, reason: i.reason, fee, feeStatus: fee ? 'pending' : 'not_required' })),
  );
  res.status(201).json({ objections: created, due: fee * created.length });
});

r.delete('/:id/objections/:oid', async (req, res) => {
  const app = await ownApplication(req);
  const out = await Objection.deleteOne({ _id: req.params.oid, application: app._id, feeStatus: 'pending' });
  if (!out.deletedCount) throw new HttpError(400, 'Only unpaid objections can be removed');
  res.json({ ok: true });
});

r.post('/:id/objections/pay', async (req, res) => {
  const body = z.object({ provider: z.enum(['razorpay', 'payu', 'ccavenue', 'demo']).optional() }).parse(req.body || {});
  const app = await ownApplication(req);
  await objectionGuard(app);
  const unpaid = await Objection.find({ application: app._id, feeStatus: 'pending' });
  if (!unpaid.length) throw new HttpError(400, 'No objection fee is due');
  const amount = unpaid.reduce((s, o) => s + o.fee, 0);
  const payment = await createOrder(app, body.provider, { amount, ids: unpaid.map((o) => o._id) });
  res.status(201).json({
    provider: payment.provider,
    keyId: payment.provider === 'razorpay' ? env.razorpay.keyId : undefined,
    orderId: payment.orderId,
    amount: Math.round(payment.amount * 100),
    currency: payment.currency,
    name: env.orgName,
    description: `Answer-key objection fee – ${app.exam.advtNo} (${unpaid.length} question${unpaid.length === 1 ? '' : 's'})`,
    prefill: { name: req.user.name, email: req.user.email, contact: req.user.mobile },
    redirect: redirectCheckout(payment, { _id: app._id, applicationNo: app.applicationNo, confirmationNo: app.confirmationNo, feeAmount: amount }, req.user),
  });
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
  const result = kind === 'result' ? await resultCard(app) : undefined;
  const target = result ? { ...app.toObject(), result } : app;
  const why = pdfAvailable(kind, target);
  if (why) throw new HttpError(400, why);
  if (kind === 'challan') await applyLateFee(app);
  const payment = kind === 'receipt' && app.paymentMode === 'online' ? await Payment.findOne({ application: app._id, paymentId: app.paymentRef, status: 'paid' }) : null;
  const pdf = await renderPdf(kind, target, { payment });
  res.type('application/pdf').attachment(pdfFileName(kind, app)).send(pdf);
});

export default r;
