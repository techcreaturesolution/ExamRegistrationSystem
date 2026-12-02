import express, { Router, type Response } from 'express';
import { env } from '../config/env.js';
import { Payment, type PaymentDoc } from '../models/Payment.js';
import { ccavenue, payu } from '../services/gateways.js';
import { completePayment, failPayment } from '../services/payments.js';

/* Browser POSTs back from hosted-checkout gateways (PayU, CCAvenue). The candidate is redirected to their application page. */
const r = Router();
r.use(express.urlencoded({ extended: false, limit: '64kb' }));

const back = (res: Response, payment: PaymentDoc | null | undefined | '', result: string) => res.redirect(303, `${env.publicUrl}/applications/${payment ? payment.application : ''}?payment=${result}`);

r.post('/payu/return', async (req, res) => {
  const b: Record<string, string> = req.body || {};
  const payment = b.txnid && (await Payment.findOne({ orderId: String(b.txnid), provider: 'payu' }));
  if (!payment || !payu.responseValid(b)) return back(res, payment, 'invalid');
  if (b.status === 'success' && Number(b.amount) === Number(payment.amount)) {
    const done = await completePayment(payment, String(b.mihpayid));
    return back(res, payment, done?.feeStatus === 'paid' ? 'success' : 'mismatch');
  }
  await failPayment(payment, b.mihpayid && String(b.mihpayid), String(b.error_Message || b.field9 || b.status || 'Payment failed').slice(0, 200));
  back(res, payment, 'failed');
});

r.post('/ccavenue/return', async (req, res) => {
  const data = req.body?.encResp && ccavenue.parseResponse(req.body.encResp);
  const payment = data?.order_id && (await Payment.findOne({ orderId: String(data.order_id), provider: 'ccavenue' }));
  if (!payment) return back(res, null, 'invalid');
  if (data!.order_status === 'Success' && Number(data!.amount) === Number(payment.amount)) {
    const done = await completePayment(payment, String(data!.tracking_id));
    return back(res, payment, done?.feeStatus === 'paid' ? 'success' : 'mismatch');
  }
  await failPayment(payment, data!.tracking_id, String(data!.failure_message || data!.status_message || data!.order_status || 'Payment failed').slice(0, 200));
  back(res, payment, data!.order_status === 'Aborted' ? 'cancelled' : 'failed');
});

export default r;
