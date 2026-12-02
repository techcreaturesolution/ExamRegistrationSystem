import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { Application } from '../models/Application.js';
import { Payment } from '../models/Payment.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';
import { GATEWAYS, razorpay, safeEqual } from './gateways.js';
import { notify } from './notify.js';

export const razorpayEnabled = () => razorpay.enabled();
/** Gateways with keys set; the simulated 'demo' gateway only when none is configured and demo mode is on. */
export function enabledGateways() {
  const live = Object.keys(GATEWAYS).filter((g) => GATEWAYS[g].enabled());
  return live.length ? live : env.demoMode ? ['demo'] : [];
}
/** First enabled gateway, or null = challan only. */
export const paymentProvider = () => enabledGateways()[0] || null;

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');

export const checkoutSignatureValid = (orderId, paymentId, signature) => Boolean(env.razorpay.keySecret) && safeEqual(hmac(env.razorpay.keySecret, `${orderId}|${paymentId}`), signature);
export const webhookSignatureValid = (rawBody, signature) => Boolean(env.razorpay.webhookSecret) && safeEqual(hmac(env.razorpay.webhookSecret, rawBody), signature);

export function assertPayable(app) {
  if (app.status === 'draft') throw new HttpError(400, 'Confirm the application before paying the fee');
  if (app.status === 'rejected') throw new HttpError(400, 'Application is rejected');
  if (app.feeStatus !== 'pending') throw new HttpError(400, app.feeStatus === 'paid' ? 'Fee is already paid' : 'No fee is due on this application');
  const last = app.exam?.feeLastDate || app.exam?.applyEnd;
  if (last && new Date() > new Date(new Date(last).setUTCHours(23, 59, 59, 999))) throw new HttpError(400, 'Last date for fee payment is over');
}

export async function createOrder(app, requested) {
  const gateways = enabledGateways();
  if (!gateways.length) throw new HttpError(503, 'Online payment is not available. Pay with the printed challan.');
  const provider = requested || gateways[0];
  if (!gateways.includes(provider)) throw new HttpError(400, 'This payment method is not available');
  // One open order per application and gateway, so reopening checkout cannot double-charge.
  const open = await Payment.findOne({ application: app._id, provider, status: 'created', amount: app.feeAmount }).sort({ createdAt: -1 });
  if (open) return open;
  let orderId;
  if (provider === 'razorpay') orderId = await razorpay.createOrder(app);
  else if (provider === 'demo') orderId = `demo_order_${crypto.randomBytes(8).toString('hex')}`;
  else orderId = `ERS${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`.toUpperCase(); // PayU txnid / CCAvenue order_id (<= 25 chars)
  return Payment.create({ application: app._id, user: app.user, provider, orderId, amount: app.feeAmount });
}

/** Browser redirect form for PayU / CCAvenue. */
export function redirectCheckout(payment, app, user) {
  return GATEWAYS[payment.provider]?.checkout?.(payment, app, user);
}

export async function failPayment(payment, paymentId, error) {
  if (payment.status !== 'created') return;
  payment.set({ status: 'failed', paymentId: paymentId || payment.paymentId, error: error || 'Payment failed' });
  await payment.save();
}

/** Asks the gateway for the latest status of an open (or failed) order and applies it. */
export async function recheckPayment(payment) {
  if (!['created', 'failed'].includes(payment.status) || payment.provider === 'demo') return payment;
  const gw = GATEWAYS[payment.provider];
  if (!gw.enabled()) throw new HttpError(503, `${payment.provider} keys are not configured`);
  const s = await gw.status(payment);
  if (s.status === 'paid') await completePayment(payment, s.paymentId);
  else if (s.status === 'failed') await failPayment(payment, s.paymentId, s.error);
  payment.set({ lastCheckedAt: new Date() });
  await payment.save();
  return payment;
}

/** Records a full refund: payment -> refunded, application fee -> due again (if it was paid by this payment). */
export async function markRefunded(payment, { refundId, reason, by } = {}) {
  await Application.updateOne(
    { _id: payment.application, feeStatus: 'paid', paymentMode: 'online', paymentRef: payment.paymentId, status: { $ne: 'verified' } },
    { feeStatus: 'pending', $unset: { paymentMode: 1, paymentRef: 1, paidAt: 1 } },
  );
  payment.set({ status: 'refunded', refundId: refundId || payment.refundId, refundReason: reason || payment.refundReason, refundedAt: payment.refundedAt || new Date(), refundedBy: by || payment.refundedBy });
  await payment.save();
}

/** Admin-initiated full refund through the gateway. */
export async function refundPayment(payment, { reason, by }) {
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
export async function completePayment(payment, paymentId) {
  if (payment.status === 'refunded') return Application.findById(payment.application).populate('exam');
  if (payment.status !== 'paid') {
    payment.set({ status: 'paid', paymentId, paidAt: new Date() });
    await payment.save();
  }
  const app = await Application.findOneAndUpdate(
    { _id: payment.application, feeStatus: 'pending' },
    { feeStatus: 'paid', paymentMode: 'online', paymentRef: payment.paymentId, paidAt: payment.paidAt },
    { returnDocument: 'after' },
  ).populate('exam', 'advtNo title');
  if (app) {
    const user = await User.findById(app.user);
    if (user)
      await notify(user, {
        subject: `Fee received – ${app.exam?.advtNo}`,
        text: `Dear ${user.name},\n\nWe have received your fee of Rs. ${app.feeAmount} for ${app.exam?.title} (Advt. ${app.exam?.advtNo}).\nConfirmation No.: ${app.confirmationNo}\nPayment ref.: ${payment.paymentId}\n\n${env.orgName}`,
        sms: `Fee Rs.${app.feeAmount} received for confirmation no. ${app.confirmationNo}. Ref ${payment.paymentId}. ${env.orgName}`,
      });
  }
  return Application.findById(payment.application).populate('exam');
}
