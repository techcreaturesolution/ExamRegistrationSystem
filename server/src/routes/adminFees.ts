/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Application } from '../models/Application.js';
import { Exam, type ExamDoc } from '../models/Exam.js';
import { Payment } from '../models/Payment.js';
import { recheckPayment, refundPayment } from '../services/payments.js';
import { isPdfKind, pdfAvailable, pdfFileName, renderPdf } from '../services/pdf.js';
import { parseCsv, toCsv } from '../utils/csv.js';
import { HttpError } from '../utils/httpError.js';
import { requirePerm } from '../middleware/auth.js';
import { audit } from '../services/audit.js';

/* Admin: payments, refunds, bank challan import, fee reports, PDFs. Mounted inside /admin. */

interface ImportRow {
  line: number;
  challanNo: string;
  amount: string;
  bankRef: string;
  result?: string;
  applicationNo?: string;
}
const r = Router();
const MAX_BULK = 2000;

r.get('/applications/:id/payments', async (req, res) => {
  res.json({ payments: await Payment.find({ application: req.params.id }).select('-__v').sort({ createdAt: -1 }) });
});

r.post('/payments/:id/recheck', requirePerm('fees'), async (req, res) => {
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new HttpError(404, 'Payment not found');
  const before = payment.status;
  const after = await recheckPayment(payment);
  await audit(req, { action: 'payment.recheck', entity: 'payment', entityId: payment._id, summary: `${before} → ${after.status}` });
  res.json({ payment: after });
});

r.post('/payments/:id/refund', requirePerm('fees'), async (req, res) => {
  const body = z.object({ reason: z.string().trim().min(3, 'Give a reason for the refund').max(300) }).parse(req.body);
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new HttpError(404, 'Payment not found');
  const refunded = await refundPayment(payment, { reason: body.reason, by: req.user._id });
  await audit(req, { action: 'payment.refund', entity: 'payment', entityId: payment._id, summary: `₹${payment.amount} refunded: ${body.reason}` });
  res.json({ payment: refunded });
});

r.get('/applications/:id/pdf/:kind', async (req, res) => {
  const app = await Application.findById(req.params.id).populate<{ exam: ExamDoc }>('exam');
  if (!app) throw new HttpError(404, 'Application not found');
  const kind = String(req.params.kind);
  if (!isPdfKind(kind)) throw new HttpError(400, 'Unknown document');
  // Admins may print a call letter before release (to check it); other rules still apply.
  const why = pdfAvailable(kind, kind === 'call-letter' || kind === 'hall-ticket' ? { ...app.toObject(), exam: { ...app.exam.toObject(), callLetterReleased: true } } : app);
  if (why) throw new HttpError(400, why);
  const payment = kind === 'receipt' && app.paymentMode === 'online' ? await Payment.findOne({ application: app._id, paymentId: app.paymentRef, status: 'paid' }) : null;
  res.type('application/pdf').attachment(pdfFileName(kind, app)).send(await renderPdf(kind, app, { payment }));
});

r.get('/exams/:id/call-letters.pdf', async (req, res) => {
  const exam = await Exam.findById(req.params.id);
  if (!exam) throw new HttpError(404, 'Advertisement not found');
  const filter: Record<string, any> = { exam: exam._id, status: 'verified', rollNo: { $type: 'string' } };
  if (req.query.centre && mongoose.isValidObjectId(req.query.centre)) filter.center = String(req.query.centre);
  else if (req.query.center) filter.examCenter = String(req.query.center);
  const apps = await Application.find(filter).sort({ rollNo: 1 }).limit(MAX_BULK + 1);
  if (!apps.length) throw new HttpError(400, 'No verified applications with roll numbers');
  if (apps.length > MAX_BULK) throw new HttpError(400, `More than ${MAX_BULK} call letters; filter by centre`);
  const pdf = await renderPdf('call-letter', apps.map((a) => ({ ...a.toObject(), exam: exam.toObject() })));
  res.type('application/pdf').attachment(`call-letters-${exam.advtNo.replace(/[^A-Za-z0-9]/g, '')}${req.query.center ? `-${String(req.query.center).replace(/[^A-Za-z0-9]/g, '')}` : ''}.pdf`).send(pdf);
});

/* Bank challan file: CSV with a header row containing challan no., amount, bank ref. and paid date columns. */
const COLS = {
  challanNo: ['challanno', 'challan', 'challannumber'],
  amount: ['amount', 'amt', 'feeamount'],
  bankRef: ['bankref', 'reference', 'refno', 'transactionid', 'journalno', 'utr'],
  paidDate: ['paiddate', 'date', 'paymentdate', 'txndate'],
};
const norm = (h: string): string => h.toLowerCase().replace(/[^a-z]/g, '');
const parseDate = (v: string): Date | null => {
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v.trim());
  const d = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

r.post('/fees/import', requirePerm('fees'), async (req, res) => {
  const body = z.object({ csv: z.string().min(1).max(5_000_000), dryRun: z.boolean().optional().default(false) }).parse(req.body);
  const [head, ...rows] = parseCsv(body.csv);
  if (!head) throw new HttpError(400, 'File is empty');
  const idx = Object.fromEntries(Object.entries(COLS).map(([k, names]) => [k, head.findIndex((h) => names.includes(norm(h)))]));
  const missing = Object.keys(idx).filter((k) => idx[k] < 0);
  if (missing.length) throw new HttpError(400, `Missing column(s): ${missing.join(', ')}. Expected header: challanNo,amount,bankRef,paidDate`);
  if (rows.length > 20000) throw new HttpError(400, 'At most 20000 rows per file');
  const results: ImportRow[] = [];
  const seen = new Set<string>();
  for (const [i, row] of rows.entries()) {
    const v = (k: string): string => String(row[idx[k]] ?? '').trim();
    const out: ImportRow = { line: i + 2, challanNo: v('challanNo').toUpperCase(), amount: v('amount'), bankRef: v('bankRef') };
    const paidAt = parseDate(v('paidDate'));
    const amount = Number(out.amount.replace(/[, ]/g, ''));
    if (!out.challanNo || !out.bankRef || !paidAt || !Number.isFinite(amount)) out.result = 'invalid_row';
    else if (seen.has(out.challanNo)) out.result = 'duplicate_in_file';
    else {
      seen.add(out.challanNo);
      const app = await Application.findOne({ challanNo: out.challanNo });
      if (!app) out.result = 'not_found';
      else if (app.feeStatus === 'paid') out.result = 'already_paid';
      else if (app.status === 'draft' || app.status === 'rejected' || app.feeStatus !== 'pending') out.result = 'not_payable';
      else if (amount !== app.feeAmount) out.result = 'amount_mismatch';
      else {
        out.result = 'paid';
        out.applicationNo = app.applicationNo;
        if (!body.dryRun) {
          const u = await Application.updateOne({ _id: app._id, feeStatus: 'pending' }, { feeStatus: 'paid', paymentMode: 'challan', paymentRef: out.bankRef.slice(0, 80), paidAt });
          if (!u.modifiedCount) out.result = 'already_paid';
        }
      }
    }
    results.push(out);
  }
  const summary: Record<string, number> = {};
  for (const x of results) summary[x.result!] = (summary[x.result!] || 0) + 1;
  if (!body.dryRun) await audit(req, { action: 'fee.import', entity: 'fees', summary: `Bank file: ${results.length} rows, ${summary.paid || 0} marked paid`, changes: summary });
  res.json({ dryRun: body.dryRun, total: results.length, summary, results });
});

function reportFilter(q: Record<string, unknown>) {
  const f: Record<string, any> = { status: { $ne: 'draft' } };
  if (q.exam && mongoose.isValidObjectId(q.exam)) f.exam = new mongoose.Types.ObjectId(String(q.exam));
  const paid: Record<string, Date> = {};
  if (q.from) paid.$gte = new Date(`${q.from}T00:00:00+05:30`);
  if (q.to) paid.$lte = new Date(`${q.to}T23:59:59.999+05:30`);
  return { f, paid: Object.keys(paid).length ? paid : null };
}

r.get('/reports/fees', requirePerm('fees'), async (req, res) => {
  const { f, paid } = reportFilter(req.query as Record<string, unknown>);
  const paidMatch = { ...f, feeStatus: 'paid', ...(paid ? { paidAt: paid } : {}) };
  // Collected amounts honour the paid-date range; outstanding is always the current position.
  const paidCond = { $and: [{ $eq: ['$feeStatus', 'paid'] }, ...(paid?.$gte ? [{ $gte: ['$paidAt', paid.$gte] }] : []), ...(paid?.$lte ? [{ $lte: ['$paidAt', paid.$lte] }] : [])] };
  const payMatch = f.exam ? { application: { $in: await Application.find({ exam: f.exam }).distinct('_id') } } : {};
  const [byStatus, byMode, byCategory, byDay, byExam, gateway, onlineNoPayment, extraPaid] = await Promise.all([
    Application.aggregate([{ $match: f }, { $group: { _id: '$feeStatus', count: { $sum: 1 }, amount: { $sum: '$feeAmount' } } }]),
    Application.aggregate([{ $match: paidMatch }, { $group: { _id: '$paymentMode', count: { $sum: 1 }, amount: { $sum: '$feeAmount' } } }]),
    Application.aggregate([{ $match: paidMatch }, { $group: { _id: '$category', count: { $sum: 1 }, amount: { $sum: '$feeAmount' } } }, { $sort: { _id: 1 } }]),
    Application.aggregate([
      { $match: paidMatch },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: 'Asia/Kolkata' } }, count: { $sum: 1 }, amount: { $sum: '$feeAmount' } } },
      { $sort: { _id: -1 } },
      { $limit: 60 },
    ]),
    Application.aggregate([
      { $match: f },
      { $group: { _id: '$exam', paid: { $sum: { $cond: [paidCond, '$feeAmount', 0] } }, pending: { $sum: { $cond: [{ $eq: ['$feeStatus', 'pending'] }, '$feeAmount', 0] } }, count: { $sum: 1 } } },
      { $lookup: { from: 'exams', localField: '_id', foreignField: '_id', as: 'exam' } },
      { $unwind: '$exam' },
      { $project: { _id: 0, examId: '$_id', advtNo: '$exam.advtNo', title: '$exam.title', paid: 1, pending: 1, count: 1 } },
      { $sort: { advtNo: 1 } },
    ]),
    Payment.aggregate([{ $match: payMatch }, { $group: { _id: { provider: '$provider', status: '$status' }, count: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
    // Reconciliation: online-paid applications without a matching paid gateway transaction.
    Application.aggregate([
      { $match: { ...f, feeStatus: 'paid', paymentMode: 'online' } },
      { $lookup: { from: 'payments', let: { a: '$_id', ref: '$paymentRef' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$application', '$$a'] }, { $eq: ['$paymentId', '$$ref'] }, { $eq: ['$status', 'paid'] }] } } }], as: 'p' } },
      { $match: { p: { $size: 0 } } },
      { $project: { applicationNo: 1, paymentRef: 1, feeAmount: 1 } },
      { $limit: 200 },
    ]),
    // Reconciliation: gateway payments captured but not the one recorded on the application (duplicate / orphan) -> refund candidates.
    Payment.aggregate([
      { $match: { ...payMatch, status: 'paid', purpose: { $ne: 'objection' } } },
      { $lookup: { from: 'applications', localField: 'application', foreignField: '_id', as: 'app' } },
      { $unwind: '$app' },
      { $match: { $expr: { $or: [{ $ne: ['$app.feeStatus', 'paid'] }, { $ne: ['$app.paymentRef', '$paymentId'] }] } } },
      { $project: { orderId: 1, paymentId: 1, provider: 1, amount: 1, paidAt: 1, applicationId: '$app._id', applicationNo: '$app.applicationNo', appFeeStatus: '$app.feeStatus' } },
      { $limit: 200 },
    ]),
  ]);
  const map = (xs: any[]) => Object.fromEntries(xs.map((x: any) => [x._id ?? 'unknown', { count: x.count, amount: x.amount }]));
  res.json({
    byStatus: { ...map(byStatus), paid: { count: byMode.reduce((n, x) => n + x.count, 0), amount: byMode.reduce((n, x) => n + x.amount, 0) } },
    byMode: map(byMode),
    byCategory: map(byCategory),
    byDay: byDay.map((x) => ({ date: x._id, count: x.count, amount: x.amount })),
    byExam,
    gateway: gateway.map((x) => ({ provider: x._id.provider, status: x._id.status, count: x.count, amount: x.amount })),
    reconciliation: { onlineWithoutPayment: onlineNoPayment, unmatchedPayments: extraPaid },
  });
});

r.get('/reports/fees.csv', requirePerm('fees'), async (req, res) => {
  const { f, paid } = reportFilter(req.query as Record<string, unknown>);
  const apps = await Application.find({ ...f, feeStatus: 'paid', ...(paid ? { paidAt: paid } : {}) }).populate<{ exam: ExamDoc }>('exam', 'advtNo').sort({ paidAt: 1 }).limit(100000).lean();
  const csv = toCsv(
    ['Advt No', 'Application No', 'Confirmation No', 'Challan No', 'Category', 'Amount', 'Mode', 'Reference', 'Paid On'],
    apps.map((a) => [a.exam?.advtNo, a.applicationNo, a.confirmationNo, a.challanNo, a.category, a.feeAmount, a.paymentMode, a.paymentRef, a.paidAt]),
  );
  res.type('text/csv').attachment('fee-collection.csv').send(csv);
});

export default r;
