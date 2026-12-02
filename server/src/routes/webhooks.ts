import type { Request, Response } from 'express';
import { Payment } from '../models/Payment.js';
import { completePayment, markRefunded, webhookSignatureValid } from '../services/payments.js';

/** Razorpay webhook (needs the raw body). Configure events payment.captured, order.paid, payment.failed, refund.processed. */
export async function razorpayWebhook(req: Request, res: Response) {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!webhookSignatureValid(raw, req.get('x-razorpay-signature') ?? '')) return res.status(400).json({ error: 'Invalid signature' });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let event: any;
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
      payment.set({ paymentId: entity.id });
      await markRefunded(payment, { refundId: event.payload?.refund?.entity?.id });
    }
  }
  res.json({ ok: true });
}
