import { Application } from '../models/Application.js';
import { Payment } from '../models/Payment.js';
import { completePayment, webhookSignatureValid } from '../services/payments.js';

/** Razorpay webhook (needs the raw body). Configure events payment.captured, order.paid, payment.failed, refund.processed. */
export async function razorpayWebhook(req, res) {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!webhookSignatureValid(raw, req.get('x-razorpay-signature'))) return res.status(400).json({ error: 'Invalid signature' });
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  const entity = event.payload?.payment?.entity;
  const payment = entity?.order_id && (await Payment.findOne({ orderId: entity.order_id, provider: 'razorpay' }));
  if (payment) {
    if (['payment.captured', 'order.paid'].includes(event.event)) await completePayment(payment, entity.id);
    else if (event.event === 'payment.failed' && payment.status === 'created') {
      payment.set({ status: 'failed', paymentId: entity.id, error: entity.error_description || 'Payment failed' });
      await payment.save();
    } else if (event.event === 'refund.processed' && payment.status !== 'failed' && (!payment.paymentId || payment.paymentId === entity.id) && entity.amount_refunded >= entity.amount) {
      // Fully refunded: the fee is due again (verified applications are left for staff to review).
      // Application first, so a retried webhook still reverts it if this step failed last time.
      await Application.updateOne(
        { _id: payment.application, feeStatus: 'paid', paymentMode: 'online', paymentRef: entity.id, status: { $ne: 'verified' } },
        { feeStatus: 'pending', $unset: { paymentMode: 1, paymentRef: 1, paidAt: 1 } },
      );
      payment.set({ status: 'refunded', paymentId: entity.id });
      await payment.save();
    }
  }
  res.json({ ok: true });
}
