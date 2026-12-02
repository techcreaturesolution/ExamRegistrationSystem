import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { Application } from '../models/Application.js';
import { Payment } from '../models/Payment.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';
import { notify } from './notify.js';

export const razorpayEnabled = () => Boolean(env.razorpay.keyId && env.razorpay.keySecret);
/** 'razorpay' with keys, 'demo' (simulated checkout) in demo mode, otherwise null = challan only. */
export const paymentProvider = () => (razorpayEnabled() ? 'razorpay' : env.demoMode ? 'demo' : null);

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const safeEqual = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const checkoutSignatureValid = (orderId, paymentId, signature) => Boolean(env.razorpay.keySecret) && safeEqual(hmac(env.razorpay.keySecret, `${orderId}|${paymentId}`), signature);
export const webhookSignatureValid = (rawBody, signature) => Boolean(env.razorpay.webhookSecret) && safeEqual(hmac(env.razorpay.webhookSecret, rawBody), signature);

export function assertPayable(app) {
  if (app.status === 'draft') throw new HttpError(400, 'Confirm the application before paying the fee');
  if (app.status === 'rejected') throw new HttpError(400, 'Application is rejected');
  if (app.feeStatus !== 'pending') throw new HttpError(400, app.feeStatus === 'paid' ? 'Fee is already paid' : 'No fee is due on this application');
  const last = app.exam?.feeLastDate || app.exam?.applyEnd;
  if (last && new Date() > new Date(new Date(last).setUTCHours(23, 59, 59, 999))) throw new HttpError(400, 'Last date for fee payment is over');
}

export async function createOrder(app) {
  const provider = paymentProvider();
  if (!provider) throw new HttpError(503, 'Online payment is not available. Pay with the printed challan.');
  // One open order per application: a Razorpay order can be paid only once, so reopening checkout cannot double-charge.
  const open = await Payment.findOne({ application: app._id, provider, status: 'created', amount: app.feeAmount }).sort({ createdAt: -1 });
  if (open) return open;
  let orderId;
  if (provider === 'razorpay') {
    const auth = Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64');
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: Math.round(app.feeAmount * 100), currency: 'INR', receipt: app.applicationNo.slice(0, 40), notes: { applicationNo: app.applicationNo, confirmationNo: app.confirmationNo } }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpError(502, `Payment gateway error: ${data.error?.description || r.status}`);
    orderId = data.id;
  } else {
    orderId = `demo_order_${crypto.randomBytes(8).toString('hex')}`;
  }
  return Payment.create({ application: app._id, user: app.user, provider, orderId, amount: app.feeAmount });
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
