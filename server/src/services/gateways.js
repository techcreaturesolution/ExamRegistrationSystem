import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

/* Gateway adapters. Each is enabled only when its keys are set; written from the providers' public integration docs. */

const form = (obj) => new URLSearchParams(Object.entries(obj).map(([k, v]) => [k, v ?? ''])).toString();
const sha512 = (s) => crypto.createHash('sha512').update(s).digest('hex');
export const safeEqual = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const amountStr = (n) => Number(n).toFixed(2);

async function call(url, init, label) {
  let r;
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  } catch (e) {
    throw new HttpError(502, `${label} is not reachable: ${e.message}`);
  }
  const text = await r.text();
  if (!r.ok) throw new HttpError(502, `${label} error ${r.status}: ${text.slice(0, 200)}`);
  return text;
}

/* ---------------- Razorpay ---------------- */
export const razorpay = {
  enabled: () => Boolean(env.razorpay.keyId && env.razorpay.keySecret),
  auth: () => `Basic ${Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64')}`,
  async request(method, path, body) {
    const text = await call(`https://api.razorpay.com/v1${path}`, { method, headers: { Authorization: this.auth(), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }, 'Razorpay');
    return JSON.parse(text);
  },
  async createOrder(app) {
    const data = await this.request('POST', '/orders', { amount: Math.round(app.feeAmount * 100), currency: 'INR', receipt: app.applicationNo.slice(0, 40), notes: { applicationNo: app.applicationNo, confirmationNo: app.confirmationNo } });
    return data.id;
  },
  /** -> { status: 'paid'|'failed'|'created', paymentId } */
  async status(payment) {
    const { items = [] } = await this.request('GET', `/orders/${payment.orderId}/payments`);
    const ok = items.find((p) => p.status === 'captured');
    if (ok) return { status: 'paid', paymentId: ok.id };
    if (items.length && items.every((p) => p.status === 'failed')) return { status: 'failed', paymentId: items[0].id, error: items[0].error_description };
    return { status: 'created' };
  },
  async refund(payment) {
    const data = await this.request('POST', `/payments/${payment.paymentId}/refund`, { amount: Math.round(payment.amount * 100), notes: { orderId: payment.orderId } });
    return data.id;
  },
};

/* ---------------- PayU (hosted checkout, form POST) ---------------- */
const payuBase = () => (env.payu.test ? 'https://test.payu.in' : 'https://secure.payu.in');
const payuInfo = () => (env.payu.test ? 'https://test.payu.in' : 'https://info.payu.in');
export const payu = {
  enabled: () => Boolean(env.payu.key && env.payu.salt),
  checkout(payment, app, user) {
    const f = {
      key: env.payu.key,
      txnid: payment.orderId,
      amount: amountStr(payment.amount),
      productinfo: `Fee ${app.applicationNo}`.slice(0, 100),
      firstname: (user.name || 'Candidate').replace(/[^A-Za-z .]/g, '').slice(0, 60) || 'Candidate',
      email: user.email,
      phone: user.mobile,
      udf1: String(app._id),
      surl: `${env.apiPublicUrl}/api/payments/payu/return`,
      furl: `${env.apiPublicUrl}/api/payments/payu/return`,
    };
    // key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT
    f.hash = sha512([f.key, f.txnid, f.amount, f.productinfo, f.firstname, f.email, f.udf1, '', '', '', '', '', '', '', '', '', '', env.payu.salt].join('|'));
    return { url: `${payuBase()}/_payment`, fields: f };
  },
  /** Reverse hash on the browser-posted response. */
  responseValid(b) {
    const parts = [env.payu.salt, b.status, '', '', '', '', '', b.udf5, b.udf4, b.udf3, b.udf2, b.udf1, b.email, b.firstname, b.productinfo, b.amount, b.txnid, b.key];
    const seq = (b.additionalCharges ? [b.additionalCharges, ...parts] : parts).map((x) => x ?? '').join('|');
    return Boolean(env.payu.salt) && b.key === env.payu.key && safeEqual(sha512(seq), String(b.hash || '').toLowerCase());
  },
  async command(command, var1, extra = {}) {
    const hash = sha512([env.payu.key, command, var1, env.payu.salt].join('|'));
    const text = await call(`${payuInfo()}/merchant/postservice.php?form=2`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ key: env.payu.key, command, var1, hash, ...extra }) }, 'PayU');
    return JSON.parse(text);
  },
  async status(payment) {
    const data = await this.command('verify_payment', payment.orderId);
    const t = data.transaction_details?.[payment.orderId];
    if (t?.status === 'success' && Number(t.amt) === Number(payment.amount)) return { status: 'paid', paymentId: t.mihpayid };
    if (t && ['failure', 'failed', 'dropped', 'bounced', 'userCancelled'].includes(t.status)) return { status: 'failed', paymentId: t.mihpayid, error: t.error_Message || t.status };
    return { status: 'created' };
  },
  async refund(payment) {
    const token = `RF${payment.orderId}`.slice(0, 23);
    const data = await this.command('cancel_refund_transaction', payment.paymentId, { var2: token, var3: amountStr(payment.amount) });
    if (Number(data.status) !== 1) throw new HttpError(502, `PayU refund failed: ${data.msg || 'unknown error'}`);
    return data.request_id || token;
  },
};

/* ---------------- CCAvenue (encRequest form POST, AES-128-CBC) ---------------- */
const ccBase = () => (env.ccavenue.test ? 'https://test.ccavenue.com' : 'https://secure.ccavenue.com');
const ccApi = () => (env.ccavenue.test ? 'https://apitest.ccavenue.com' : 'https://api.ccavenue.com');
const ccKey = () => crypto.createHash('md5').update(env.ccavenue.workingKey).digest();
const ccIv = Buffer.from([...Array(16).keys()]);
export const ccEncrypt = (plain) => {
  const c = crypto.createCipheriv('aes-128-cbc', ccKey(), ccIv);
  return c.update(plain, 'utf8', 'hex') + c.final('hex');
};
export const ccDecrypt = (hex) => {
  const d = crypto.createDecipheriv('aes-128-cbc', ccKey(), ccIv);
  return d.update(String(hex), 'hex', 'utf8') + d.final('utf8');
};
export const ccavenue = {
  enabled: () => Boolean(env.ccavenue.merchantId && env.ccavenue.accessCode && env.ccavenue.workingKey),
  checkout(payment, app, user) {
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
  parseResponse(encResp) {
    try {
      return Object.fromEntries(new URLSearchParams(ccDecrypt(encResp)));
    } catch {
      return null;
    }
  },
  async api(command, payload) {
    const text = await call(`${ccApi()}/apis/servlet/DoWebTrans`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ enc_request: ccEncrypt(JSON.stringify(payload)), access_code: env.ccavenue.accessCode, command, request_type: 'JSON', response_type: 'JSON', version: '1.2' }),
    }, 'CCAvenue');
    const res = Object.fromEntries(new URLSearchParams(text));
    if (res.status !== '0') throw new HttpError(502, `CCAvenue ${command} failed: ${res.enc_response || res.status}`);
    return JSON.parse(ccDecrypt(res.enc_response.trim()));
  },
  async status(payment) {
    const s = await this.api('orderStatusTracker', { order_no: payment.orderId });
    if (['Shipped', 'Successful', 'Success'].includes(s.order_status) && Number(s.order_amt) === Number(payment.amount)) return { status: 'paid', paymentId: s.reference_no };
    if (['Aborted', 'Unsuccessful', 'Cancelled', 'Invalid', 'Timeout', 'Failure'].includes(s.order_status)) return { status: 'failed', paymentId: s.reference_no, error: s.order_status };
    return { status: 'created' };
  },
  async refund(payment) {
    const ref = `RF${payment.orderId}`.slice(0, 30);
    const s = await this.api('refundOrder', { reference_no: payment.paymentId, refund_amount: amountStr(payment.amount), refund_ref_no: ref });
    if (String(s.refund_status) !== '0') throw new HttpError(502, `CCAvenue refund failed: ${s.reason || 'unknown error'}`);
    return ref;
  },
};

export const GATEWAYS = { razorpay, payu, ccavenue };
export const GATEWAY_LABELS = { razorpay: 'Razorpay (UPI, cards, net banking, wallets)', payu: 'PayU (UPI, cards, net banking)', ccavenue: 'CCAvenue (UPI, cards, net banking)', demo: 'Demo gateway (test only)' };
