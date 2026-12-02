import crypto from 'node:crypto';
import { env } from '../config/env.js';
import type { PaymentDoc } from '../models/Payment.js';
import { HttpError } from '../utils/httpError.js';

/** Minimal fields the adapters read from an application / user. */
export interface PayingApp {
  _id: unknown;
  applicationNo: string;
  confirmationNo?: string | null;
  feeAmount: number;
}
export interface Payer {
  name?: string | null;
  email?: string | null;
  mobile?: string | null;
}
export interface GatewayStatus {
  status: 'paid' | 'failed' | 'created';
  paymentId?: string;
  error?: string;
}
export interface RedirectForm {
  url: string;
  fields: Record<string, string>;
}
export interface Gateway {
  enabled(): boolean;
  status(payment: PaymentDoc): Promise<GatewayStatus>;
  refund(payment: PaymentDoc): Promise<string>;
  checkout?(payment: PaymentDoc, app: PayingApp, user: Payer): RedirectForm;
}
export type GatewayCode = 'razorpay' | 'payu' | 'ccavenue';
export type ProviderCode = GatewayCode | 'demo';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/* Gateway adapters. Each is enabled only when its keys are set; written from the providers' public integration docs. */

const form = (obj: Record<string, unknown>): string => new URLSearchParams(Object.entries(obj).map(([k, v]) => [k, String(v ?? '')] as [string, string])).toString();
const sha512 = (s: string): string => crypto.createHash('sha512').update(s).digest('hex');
export const safeEqual = (a: unknown, b: unknown): boolean => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const amountStr = (n: number): string => Number(n).toFixed(2);

async function call(url: string, init: RequestInit, label: string): Promise<string> {
  let r: globalThis.Response;
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  } catch (e) {
    throw new HttpError(502, `${label} is not reachable: ${(e as Error).message}`);
  }
  const text = await r.text();
  if (!r.ok) throw new HttpError(502, `${label} error ${r.status}: ${text.slice(0, 200)}`);
  return text;
}

/* ---------------- Razorpay ---------------- */
export const razorpay = {
  enabled: () => Boolean(env.razorpay.keyId && env.razorpay.keySecret),
  auth: () => `Basic ${Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64')}`,
  async request(method: string, path: string, body?: unknown): Promise<Json> {
    const text = await call(`https://api.razorpay.com/v1${path}`, { method, headers: { Authorization: this.auth(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }, 'Razorpay');
    return JSON.parse(text);
  },
  async createOrder(app: PayingApp): Promise<string> {
    const data = await this.request('POST', '/orders', { amount: Math.round(app.feeAmount * 100), currency: 'INR', receipt: app.applicationNo.slice(0, 40), notes: { applicationNo: app.applicationNo, confirmationNo: app.confirmationNo } });
    return data.id;
  },
  /** -> { status: 'paid'|'failed'|'created', paymentId } */
  async status(payment: PaymentDoc): Promise<GatewayStatus> {
    const { items = [] }: { items?: Json[] } = await this.request('GET', `/orders/${payment.orderId}/payments`);
    const ok = items.find((p: Json) => p.status === 'captured');
    if (ok) return { status: 'paid', paymentId: ok.id };
    if (items.length && items.every((p: Json) => p.status === 'failed')) return { status: 'failed', paymentId: items[0].id, error: items[0].error_description };
    return { status: 'created' };
  },
  async refund(payment: PaymentDoc): Promise<string> {
    const data = await this.request('POST', `/payments/${payment.paymentId}/refund`, { amount: Math.round(payment.amount * 100), notes: { orderId: payment.orderId } });
    return data.id;
  },
};

/* ---------------- PayU (hosted checkout, form POST) ---------------- */
const payuBase = () => (env.payu.test ? 'https://test.payu.in' : 'https://secure.payu.in');
const payuInfo = () => (env.payu.test ? 'https://test.payu.in' : 'https://info.payu.in');
export const payu = {
  enabled: () => Boolean(env.payu.key && env.payu.salt),
  checkout(payment: PaymentDoc, app: PayingApp, user: Payer): RedirectForm {
    const f: Record<string, string> = {
      key: env.payu.key,
      txnid: payment.orderId,
      amount: amountStr(payment.amount),
      productinfo: `Fee ${app.applicationNo}`.slice(0, 100),
      firstname: (user.name || 'Candidate').replace(/[^A-Za-z .]/g, '').slice(0, 60) || 'Candidate',
      email: user.email || '',
      phone: user.mobile || '',
      udf1: String(app._id),
      surl: `${env.apiPublicUrl}/api/payments/payu/return`,
      furl: `${env.apiPublicUrl}/api/payments/payu/return`,
    };
    // key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT
    f.hash = sha512([f.key, f.txnid, f.amount, f.productinfo, f.firstname, f.email, f.udf1, '', '', '', '', '', '', '', '', '', '', env.payu.salt].join('|'));
    return { url: `${payuBase()}/_payment`, fields: f };
  },
  /** Reverse hash on the browser-posted response. */
  responseValid(b: Record<string, string | undefined>): boolean {
    const parts = [env.payu.salt, b.status, '', '', '', '', '', b.udf5, b.udf4, b.udf3, b.udf2, b.udf1, b.email, b.firstname, b.productinfo, b.amount, b.txnid, b.key];
    const seq = (b.additionalCharges ? [b.additionalCharges, ...parts] : parts).map((x) => x ?? '').join('|');
    return Boolean(env.payu.salt) && b.key === env.payu.key && safeEqual(sha512(seq), String(b.hash || '').toLowerCase());
  },
  async command(command: string, var1: string, extra: Record<string, string> = {}): Promise<Json> {
    const hash = sha512([env.payu.key, command, var1, env.payu.salt].join('|'));
    const text = await call(`${payuInfo()}/merchant/postservice.php?form=2`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ key: env.payu.key, command, var1, hash, ...extra }) }, 'PayU');
    return JSON.parse(text);
  },
  async status(payment: PaymentDoc): Promise<GatewayStatus> {
    const data = await this.command('verify_payment', payment.orderId);
    const t = data.transaction_details?.[payment.orderId];
    if (t?.status === 'success' && Number(t.amt) === Number(payment.amount)) return { status: 'paid', paymentId: t.mihpayid };
    if (t && ['failure', 'failed', 'dropped', 'bounced', 'userCancelled'].includes(t.status)) return { status: 'failed', paymentId: t.mihpayid, error: t.error_Message || t.status };
    return { status: 'created' };
  },
  async refund(payment: PaymentDoc): Promise<string> {
    const token = `RF${payment.orderId}`.slice(0, 23);
    const data = await this.command('cancel_refund_transaction', payment.paymentId || '', { var2: token, var3: amountStr(payment.amount) });
    if (Number(data.status) !== 1) throw new HttpError(502, `PayU refund failed: ${data.msg || 'unknown error'}`);
    return data.request_id || token;
  },
};

/* ---------------- CCAvenue (encRequest form POST, AES-128-CBC) ---------------- */
const ccBase = () => (env.ccavenue.test ? 'https://test.ccavenue.com' : 'https://secure.ccavenue.com');
const ccApi = () => (env.ccavenue.test ? 'https://apitest.ccavenue.com' : 'https://api.ccavenue.com');
const ccKey = () => crypto.createHash('md5').update(env.ccavenue.workingKey).digest();
const ccIv = Buffer.from([...Array(16).keys()]);
export const ccEncrypt = (plain: string): string => {
  const c = crypto.createCipheriv('aes-128-cbc', ccKey(), ccIv);
  return c.update(plain, 'utf8', 'hex') + c.final('hex');
};
export const ccDecrypt = (hex: string): string => {
  const d = crypto.createDecipheriv('aes-128-cbc', ccKey(), ccIv);
  return d.update(String(hex), 'hex', 'utf8') + d.final('utf8');
};
export const ccavenue = {
  enabled: () => Boolean(env.ccavenue.merchantId && env.ccavenue.accessCode && env.ccavenue.workingKey),
  checkout(payment: PaymentDoc, app: PayingApp, user: Payer): RedirectForm {
    const ret = `${env.apiPublicUrl}/api/payments/ccavenue/return`;
    const req = form({
      merchant_id: env.ccavenue.merchantId,
      order_id: payment.orderId,
      currency: 'INR',
      amount: amountStr(payment.amount),
      redirect_url: ret,
      cancel_url: ret,
      language: 'EN',
      billing_name: user.name,
      billing_email: user.email,
      billing_tel: user.mobile,
      merchant_param1: String(app._id),
    });
    return { url: `${ccBase()}/transaction/transaction.do?command=initiateTransaction`, fields: { encRequest: ccEncrypt(req), access_code: env.ccavenue.accessCode } };
  },
  /** Decrypts the encResp posted back by the browser; a wrong key fails decryption, so this also authenticates it. */
  parseResponse(encResp: string): Record<string, string> | null {
    try {
      return Object.fromEntries(new URLSearchParams(ccDecrypt(encResp)));
    } catch {
      return null;
    }
  },
  async api(command: string, payload: unknown): Promise<Json> {
    const text = await call(`${ccApi()}/apis/servlet/DoWebTrans`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ enc_request: ccEncrypt(JSON.stringify(payload)), access_code: env.ccavenue.accessCode, command, request_type: 'JSON', response_type: 'JSON', version: '1.2' }),
    }, 'CCAvenue');
    const res = Object.fromEntries(new URLSearchParams(text));
    if (res.status !== '0') throw new HttpError(502, `CCAvenue ${command} failed: ${res.enc_response || res.status}`);
    return JSON.parse(ccDecrypt(res.enc_response.trim()));
  },
  async status(payment: PaymentDoc): Promise<GatewayStatus> {
    const s = await this.api('orderStatusTracker', { order_no: payment.orderId });
    if (['Shipped', 'Successful', 'Success'].includes(s.order_status) && Number(s.order_amt) === Number(payment.amount)) return { status: 'paid', paymentId: s.reference_no };
    if (['Aborted', 'Unsuccessful', 'Cancelled', 'Invalid', 'Timeout', 'Failure'].includes(s.order_status)) return { status: 'failed', paymentId: s.reference_no, error: s.order_status };
    return { status: 'created' };
  },
  async refund(payment: PaymentDoc): Promise<string> {
    const ref = `RF${payment.orderId}`.slice(0, 30);
    const s = await this.api('refundOrder', { reference_no: payment.paymentId, refund_amount: amountStr(payment.amount), refund_ref_no: ref });
    if (String(s.refund_status) !== '0') throw new HttpError(502, `CCAvenue refund failed: ${s.reason || 'unknown error'}`);
    return ref;
  },
};

export const GATEWAYS: Record<GatewayCode, Gateway> = { razorpay, payu, ccavenue };
export const GATEWAY_LABELS: Record<ProviderCode, string> = { razorpay: 'Razorpay (UPI, cards, net banking, wallets)', payu: 'PayU (UPI, cards, net banking)', ccavenue: 'CCAvenue (UPI, cards, net banking)', demo: 'Demo gateway (test only)' };
