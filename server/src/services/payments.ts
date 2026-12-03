import type { Types } from 'mongoose';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AnswerKey } from '../models/AnswerKey.js';
import { Application, type ApplicationDoc } from '../models/Application.js';
import type { ExamDoc } from '../models/Exam.js';
import { Objection } from '../models/Objection.js';
import { Payment, type PaymentDoc } from '../models/Payment.js';
import { User, type UserDoc } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';
import { GATEWAYS, razorpay, safeEqual, type GatewayCode, type PayingApp, type ProviderCode, type RedirectForm } from './gateways.js';
import { notify } from './notify.js';

export const razorpayEnabled = () => razorpay.enabled();
/** Gateways with keys set; the simulated 'demo' gateway only when none is configured and demo mode is on. */
export function enabledGateways(): ProviderCode[] {
  const live = (Object.keys(GATEWAYS) as GatewayCode[]).filter((g) => GATEWAYS[g].enabled());
  return live.length ? live : env.demoMode ? ['demo'] : [];
}
/** First enabled gateway, or null = challan only. */
export const paymentProvider = () => enabledGateways()[0] || null;

const hmac = (secret: string, data: string): string => crypto.createHmac('sha256', secret).update(data).digest('hex');

export const checkoutSignatureValid = (orderId: string, paymentId: string, signature: string): boolean => Boolean(env.razorpay.keySecret) && safeEqual(hmac(env.razorpay.keySecret, `${orderId}|${paymentId}`), signature);
export const webhookSignatureValid = (rawBody: string, signature: string): boolean => Boolean(env.razorpay.webhookSecret) && safeEqual(hmac(env.razorpay.webhookSecret, rawBody), signature);

/** An application with its exam populated (or at least its fee dates). */
export type AppWithExam = Omit<ApplicationDoc, 'exam'> & { exam: Pick<ExamDoc, 'feeLastDate' | 'applyEnd'> & Partial<ExamDoc> };

export function assertPayable(app: AppWithExam) {
  if (app.status === 'draft') throw new HttpError(400, 'Confirm the application before paying the fee');
  if (app.status === 'rejected') throw new HttpError(400, 'Application is rejected');
  if (app.feeStatus !== 'pending') throw new HttpError(400, app.feeStatus === 'paid' ? 'Fee is already paid' : 'No fee is due on this application');
  if (app.status === 'withdrawn') throw new HttpError(400, 'Application is withdrawn');
  const late = lateWindow(app.exam);
  if (late === 'closed') throw new HttpError(400, 'Last date for fee payment is over');
}

const eod = (d: Date) => new Date(new Date(d).setUTCHours(23, 59, 59, 999));
/** 'normal' before the fee last date, 'late' while the late fee applies, 'closed' after. */
export function lateWindow(exam: Partial<ExamDoc> | undefined, now = new Date()): 'normal' | 'late' | 'closed' {
  const last = exam?.feeLastDate || exam?.applyEnd;
  if (!last || now <= eod(last)) return 'normal';
  if (exam?.lateFee && exam.lateFeeLastDate && now <= eod(exam.lateFeeLastDate)) return 'late';
  return 'closed';
}

/** Adds the late fee once, when a pending fee is paid or a challan printed in the late window. */
export async function applyLateFee(app: AppWithExam): Promise<void> {
  if (app.feeStatus !== 'pending' || app.lateFee || lateWindow(app.exam) !== 'late') return;
  const lateFee = Number(app.exam.lateFee || 0);
  await Application.updateOne({ _id: app._id, lateFee: { $in: [0, null] } }, { $inc: { feeAmount: lateFee }, $set: { lateFee } });
  app.set({ feeAmount: app.feeAmount + lateFee, lateFee });
}

/** Order for the application fee, or (with `objections`) for answer-key objection fees. */
export async function createOrder(app: ApplicationDoc | AppWithExam, requested?: string, forObjections?: { amount: number; ids: Types.ObjectId[] }): Promise<PaymentDoc> {
  const gateways = enabledGateways();
  if (!gateways.length) throw new HttpError(503, 'Online payment is not available. Pay with the printed challan.');
  const provider = (requested || gateways[0]) as ProviderCode;
  if (!gateways.includes(provider)) throw new HttpError(400, 'This payment method is not available');
  // One open order per application and gateway, so reopening checkout cannot double-charge.
  const amount = forObjections ? forObjections.amount : app.feeAmount;
  const purpose = forObjections ? 'objection' : 'fee';
  const ids = (forObjections?.ids || []).map(String).sort();
  const open = (await Payment.find({ application: app._id, provider, status: 'created', amount, purpose }).sort({ createdAt: -1 })).find((p) => !forObjections || (p.objections || []).map(String).sort().join() === ids.join());
  if (open) return open;
  let orderId: string;
  if (provider === 'razorpay') orderId = await razorpay.createOrder({ _id: app._id, applicationNo: app.applicationNo, confirmationNo: app.confirmationNo, feeAmount: amount });
  else if (provider === 'demo') orderId = `demo_order_${crypto.randomBytes(8).toString('hex')}`;
  else orderId = `ERS${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`.toUpperCase(); // PayU txnid / CCAvenue order_id (<= 25 chars)
  return Payment.create({ application: app._id, user: app.user, provider, orderId, amount, purpose, objections: forObjections?.ids });
}

/** Browser redirect form for PayU / CCAvenue. */
export function redirectCheckout(payment: PaymentDoc, app: PayingApp, user: UserDoc): RedirectForm | undefined {
  if (payment.provider === 'demo') return undefined;
  return GATEWAYS[payment.provider].checkout?.(payment, app, user);
}

export async function failPayment(payment: PaymentDoc, paymentId?: string | null, error?: string): Promise<void> {
  if (payment.status !== 'created') return;
  payment.set({ status: 'failed', paymentId: paymentId || payment.paymentId, error: error || 'Payment failed' });
  await payment.save();
}

/** Asks the gateway for the latest status of an open (or failed) order and applies it. */
export async function recheckPayment(payment: PaymentDoc): Promise<PaymentDoc> {
  if (!['created', 'failed'].includes(payment.status) || payment.provider === 'demo') return payment;
  const gw = GATEWAYS[payment.provider];
  if (!gw.enabled()) throw new HttpError(503, `${payment.provider} keys are not configured`);
  const s = await gw.status(payment);
  if (s.status === 'paid') await completePayment(payment, s.paymentId!);
  else if (s.status === 'failed') await failPayment(payment, s.paymentId, s.error);
  payment.set({ lastCheckedAt: new Date() });
  await payment.save();
  return payment;
}

/** Records a full refund: payment -> refunded, application fee -> due again (if it was paid by this payment). */
export async function markRefunded(payment: PaymentDoc, { refundId, reason, by }: { refundId?: string; reason?: string; by?: unknown } = {}): Promise<void> {
  if (payment.purpose === 'objection') await Objection.updateMany({ _id: { $in: payment.objections }, feeStatus: 'paid', paymentRef: payment.paymentId }, { feeStatus: 'refunded' });
  else await Application.updateOne(
    { _id: payment.application, feeStatus: 'paid', paymentMode: 'online', paymentRef: payment.paymentId, status: { $ne: 'verified' } },
    { feeStatus: 'pending', $unset: { paymentMode: 1, paymentRef: 1, paidAt: 1 } },
  );
  payment.set({ status: 'refunded', refundId: refundId || payment.refundId, refundReason: reason || payment.refundReason, refundedAt: payment.refundedAt || new Date(), refundedBy: (by || payment.refundedBy) as PaymentDoc['refundedBy'] });
  await payment.save();
}

/** Admin-initiated full refund through the gateway. */
export async function refundPayment(payment: PaymentDoc, { reason, by }: { reason?: string; by?: unknown }): Promise<PaymentDoc> {
  if (payment.status !== 'paid') throw new HttpError(400, 'Only paid payments can be refunded');
  const app = await Application.findById(payment.application);
  if (app?.status === 'verified' && app.paymentRef === payment.paymentId) throw new HttpError(400, 'Un-verify the application before refunding its fee');
  let refundId = `demo_rfnd_${crypto.randomBytes(6).toString('hex')}`;
  if (payment.provider !== 'demo') {
    const gw = GATEWAYS[payment.provider];
    if (!gw.enabled()) throw new HttpError(503, `${payment.provider} keys are not configured`);
    refundId = await gw.refund(payment);
  } else if (!env.demoMode) throw new HttpError(400, 'Demo payments are disabled');
  await markRefunded(payment, { refundId, reason, by });
  return payment;
}

/** Marks the payment and its application paid; safe to call twice (checkout callback + webhook). */
export async function completePayment(payment: PaymentDoc, paymentId: string) {
  if (payment.status === 'refunded') return Application.findById(payment.application).populate<{ exam: ExamDoc }>('exam');
  if (payment.status !== 'paid') {
    payment.set({ status: 'paid', paymentId, paidAt: new Date() });
    await payment.save();
  }
  if (payment.purpose === 'objection') {
    // Paid after the final key: these objections can no longer be decided, so flag the money for a refund instead.
    const exam = (await Objection.findOne({ _id: { $in: payment.objections } }).select('exam').lean())?.exam;
    if (exam && (await AnswerKey.exists({ exam, stage: 'final', publishedAt: { $exists: true } }))) {
      if (!payment.error) {
        payment.error = 'Objection fee received after the final answer key was published; to be refunded by the accounts section';
        await payment.save();
      }
      return Application.findById(payment.application).populate<{ exam: ExamDoc }>('exam');
    }
    await Objection.updateMany({ _id: { $in: payment.objections }, feeStatus: 'pending' }, { feeStatus: 'paid', paymentRef: payment.paymentId, paidAt: payment.paidAt });
    return Application.findById(payment.application).populate<{ exam: ExamDoc }>('exam');
  }
  const app = await Application.findOneAndUpdate(
    // An order made before a correction or late fee changed the fee does not settle the new amount.
    { _id: payment.application, feeStatus: 'pending', feeAmount: payment.amount },
    { feeStatus: 'paid', paymentMode: 'online', paymentRef: payment.paymentId, paidAt: payment.paidAt },
    { returnDocument: 'after' },
  ).populate<{ exam: Pick<ExamDoc, 'advtNo' | 'title'> | null }>('exam', 'advtNo title');
  if (!app && (await Application.exists({ _id: payment.application, feeStatus: 'pending' }))) {
    payment.error = 'Paid amount differs from the current fee; to be refunded or adjusted by the accounts section';
    await payment.save();
  }
  if (app) {
    const user = await User.findById(app.user);
    if (user)
      await notify(user, {
        subject: `Fee received – ${app.exam?.advtNo}`,
        text: `Dear ${user.name},\n\nWe have received your fee of Rs. ${app.feeAmount} for ${app.exam?.title} (Advt. ${app.exam?.advtNo}).\nConfirmation No.: ${app.confirmationNo}\nPayment ref.: ${payment.paymentId}\n\n${env.orgName}`,
        sms: `Fee Rs.${app.feeAmount} received for confirmation no. ${app.confirmationNo}. Ref ${payment.paymentId}. ${env.orgName}`,
      });
  }
  return Application.findById(payment.application).populate<{ exam: ExamDoc }>('exam');
}
