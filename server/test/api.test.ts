import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
const uri = process.env.MONGO_URI_TEST || 'mongodb://127.0.0.1:27017/exam_registration_test';
process.env.MONGO_URI = uri;

const { createApp } = await import('../src/app.js');
const { seedDemo, DEMO_PASSWORD, ADMIN_EMAIL, CANDIDATE_EMAIL, VERIFIER_EMAIL, ACCOUNTS_EMAIL } = await import('../scripts/seed-demo.js');
const { demoImages, makePng } = await import('../scripts/png.js');

let server: Server | undefined;
let base = '';
let skip = false;

before(async () => {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2000 });
  } catch {
    skip = true;
    return;
  }
  await seedDemo();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
  server?.close();
  if (!skip) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

// API responses are asserted field by field, so they are left untyped here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function call(token: string | null | undefined, method: string, path: string, body?: unknown): Promise<{ status: number; data: Json; headers: Headers }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: RequestInit['body'];
  if (body instanceof FormData) payload = body;
  else if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const r = await fetch(`${base}${path}`, { method, headers, body: payload });
  const text = await r.text();
  let data: Json = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* csv / binary */
  }
  return { status: r.status, data, headers: r.headers };
}

const login = async (login: string, password = DEMO_PASSWORD): Promise<string> => (await call(null, 'POST', '/auth/login', { login, password })).data.token;
const form = (buf: Buffer, name: string, type: string) => {
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(buf)], { type }), name);
  return f;
};

test('full candidate journey: register → profile → uploads → apply → confirm → admin fee/verify → roll no → call letter', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  const contact = { email: 'asha@example.com', mobile: '9123456780' };
  const regBody = { firstName: 'Asha', middleName: 'R', surname: 'Shah', ...contact, dob: '2000-01-20', password: 'Secret123' };
  assert.equal((await call(null, 'POST', '/auth/register', regBody)).status, 400, 'OTP required');
  const sent = await call(null, 'POST', '/auth/register/send-otp', contact);
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  const code = Object.fromEntries(sent.data.otp.map((o: Json) => [o.channel, o.devCode]));
  assert.match(code.sms, /^\d{6}$/);
  assert.equal(sent.data.otp.find((o: Json) => o.channel === 'sms').sentTo, 'XXXXXX6780');
  assert.equal((await call(null, 'POST', '/auth/register/send-otp', contact)).status, 429, 'resend cooldown');
  const wrongOtp = await call(null, 'POST', '/auth/register', { ...regBody, mobileOtp: code.sms === '000000' ? '111111' : '000000', emailOtp: code.email });
  assert.equal(wrongOtp.status, 400);
  assert.match(wrongOtp.data.error, /Mobile OTP is incorrect/);
  const wrongEmail = await call(null, 'POST', '/auth/register', { ...regBody, mobileOtp: code.sms, emailOtp: code.email === '000000' ? '111111' : '000000' });
  assert.match(wrongEmail.data.error, /Email OTP is incorrect/, 'valid mobile OTP is kept');
  const reg = await call(null, 'POST', '/auth/register', { ...regBody, mobileOtp: code.sms, emailOtp: code.email });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  assert.equal(reg.data.user.mobileVerified, true);
  assert.equal(reg.data.user.emailVerified, true);
  assert.equal((await call(null, 'POST', '/auth/register', { ...regBody, mobileOtp: code.sms, emailOtp: code.email })).status, 409);
  assert.match(reg.data.user.registrationNo, /^OTR\d{10}$/);
  assert.equal((await call(null, 'POST', '/auth/register/send-otp', { email: 'asha@example.com', mobile: '9123456781' })).status, 409);
  const tok = await login(reg.data.user.registrationNo, 'Secret123');
  assert.ok(tok, 'login by OTR number');

  const exams = await call(null, 'GET', '/public/exams?open=1');
  const clerk = exams.data.exams.find((e: Json) => e.advtNo === 'GSSSB/202627/101');
  assert.ok(clerk.isOpen);

  let p = await call(tok, 'GET', '/profile');
  assert.ok(p.data.gaps.length > 5);

  const early = await call(tok, 'POST', '/applications', { examId: clerk._id, preferredCenter: 'Surat' });
  assert.equal(early.status, 422, 'no qualification yet');

  p = await call(tok, 'PUT', '/profile/personal', { firstName: 'Asha', middleName: 'R', surname: 'Shah', fatherName: 'Ramesh Shah', motherName: 'Mina Shah', gender: 'female', dob: '2000-01-20', maritalStatus: 'unmarried', category: 'GEN', isPwD: false, isExServiceman: false, isDomicile: true });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  p = await call(tok, 'PUT', '/profile/address', { correspondence: { line1: '5 MG Road', district: 'Surat', state: 'Gujarat', pincode: '395001' }, permanentSameAsCorrespondence: true });
  assert.equal(p.status, 200);
  const badEdu = await call(tok, 'POST', '/profile/education', { level: 'SSC', boardUniversity: 'GSHSEB', passingYear: 2016, resultType: 'percentage', marksObtained: 700, totalMarks: 600 });
  assert.equal(badEdu.status, 400);
  p = await call(tok, 'POST', '/profile/education', { level: 'SSC', boardUniversity: 'GSHSEB', passingYear: 2016, resultType: 'percentage', marksObtained: 480, totalMarks: 600 });
  assert.equal(p.status, 201);
  p = await call(tok, 'POST', '/profile/education', { level: 'HSC', boardUniversity: 'GSHSEB', passingYear: 2018, resultType: 'percentage', marksObtained: 390, totalMarks: 650 });
  const ssc = p.data.profile.education.find((e: Json) => e.level === 'SSC');
  assert.equal(ssc.percentage, 80);

  // Upload validation: wrong type, wrong shape, too big
  assert.equal((await call(tok, 'POST', '/profile/documents/photo', form(Buffer.from('hello'), 'x.jpg', 'image/jpeg'))).status, 400);
  const wide = await call(tok, 'POST', '/profile/documents/photo', form(makePng(400, 200), 'wide.png', 'image/png'));
  assert.equal(wide.status, 400);
  assert.match(wide.data.error, /wrong shape/);
  const noisy = makePng(400, 500, () => [Math.random() * 255, Math.random() * 255, Math.random() * 255].map(Math.floor));
  assert.equal((await call(tok, 'POST', '/profile/documents/photo', form(noisy, 'big.png', 'image/png'))).status, 400);

  for (const kind of ['photo', 'signature', 'thumb']) {
    const up = await call(tok, 'POST', `/profile/documents/${kind}`, form(demoImages[kind as keyof typeof demoImages](), `${kind}.png`, 'image/png'));
    assert.equal(up.status, 201, `${kind}: ${JSON.stringify(up.data)}`);
  }
  assert.equal((await call(tok, 'POST', '/profile/documents/marksheet?educationId=nope', form(demoImages.marksheet(), 'm.pdf', 'application/pdf'))).status, 400);
  for (const row of p.data.profile.education) {
    const up = await call(tok, 'POST', `/profile/documents/marksheet?educationId=${row._id}`, form(demoImages.marksheet(), 'm.pdf', 'application/pdf'));
    assert.equal(up.status, 201);
    p = up;
  }
  assert.deepEqual(
    p.data.gaps.map((g: Json) => g.field),
    ['declaration'],
  );
  await call(tok, 'PUT', '/profile/declaration', { accepted: true });

  // Other users can't read my photo
  const photoId = (await call(tok, 'GET', '/profile')).data.profile.documents.photo;
  const otherTok = await login(CANDIDATE_EMAIL);
  assert.equal((await call(otherTok, 'GET', `/files/${photoId}`)).status, 403);
  const mine = await call(tok, 'GET', `/files/${photoId}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get('content-type'), 'image/png');

  const app = await call(tok, 'POST', '/applications', { examId: clerk._id, preferredCenter: 'Surat' });
  assert.equal(app.status, 201, JSON.stringify(app.data));
  assert.equal(app.data.application.feeAmount, 500);
  assert.equal((await call(tok, 'POST', '/applications', { examId: clerk._id })).status, 409);

  const grad = (await call(tok, 'GET', '/public/exams')).data.exams.find((e: Json) => e.minQualification === 'GRADUATION');
  const notElig = await call(tok, 'POST', '/applications', { examId: grad._id });
  assert.equal(notElig.status, 422);

  const conf = await call(tok, 'POST', `/applications/${app.data.application._id}/confirm`);
  assert.equal(conf.status, 200, JSON.stringify(conf.data));
  const a = conf.data.application;
  assert.equal(a.status, 'confirmed');
  assert.match(a.confirmationNo, /^\d{8}$/);
  assert.equal(a.feeStatus, 'pending');
  assert.equal(a.snapshot.personal.fatherName, 'Ramesh Shah');
  assert.equal(a.snapshot.docIds.length, 5);

  // Replacing the photo after confirmation keeps the snapshot's file
  await call(tok, 'POST', '/profile/documents/photo', form(demoImages.photo(), 'p2.png', 'image/png'));
  assert.equal((await call(tok, 'GET', `/files/${a.snapshot.documents.photo}`)).status, 200);
  assert.equal((await call(tok, 'POST', `/applications/${a._id}/confirm`)).status, 400);

  const status = await call(null, 'POST', '/public/status', { number: a.confirmationNo, dob: '2000-01-20' });
  assert.equal(status.data.application.status, 'confirmed');
  assert.equal((await call(null, 'POST', '/public/status', { number: a.confirmationNo, dob: '2000-01-21' })).status, 404);

  const adm = await login(ADMIN_EMAIL);
  assert.equal((await call(tok, 'GET', '/admin/stats')).status, 403);
  assert.equal((await call(adm, 'PATCH', `/admin/applications/${a._id}/review`, { decision: 'verified' })).status, 400, 'fee pending');
  assert.equal((await call(adm, 'PATCH', `/admin/applications/${a._id}/fee`, { paid: true, paymentRef: 'SBI-778899' })).status, 200);
  assert.equal((await call(adm, 'PATCH', `/admin/applications/${a._id}/review`, { decision: 'verified' })).status, 200);
  assert.equal((await call(tok, 'GET', `/applications/${a._id}/call-letter`)).status, 400);
  const roll = await call(adm, 'POST', `/admin/exams/${clerk._id}/roll-numbers`, { prefix: 'JC', startFrom: 1001, reportingTime: '09:30 AM' });
  assert.equal(roll.data.assigned, 1);
  assert.equal((await call(adm, 'PATCH', `/admin/exams/${clerk._id}/status`, { callLetterReleased: true })).status, 200);
  const cl = await call(tok, 'GET', `/applications/${a._id}/call-letter`);
  assert.equal(cl.status, 200);
  assert.equal(cl.data.application.rollNo, 'JC1001');
  assert.equal(cl.data.application.examCenter, 'Sardar Vallabhbhai NIT (SRT01)');
  assert.equal(cl.data.application.seatNo, 1);

  const list = await call(adm, 'GET', `/admin/applications?exam=${clerk._id}&q=asha`);
  assert.equal(list.data.total, 1);
  const csv = await call(adm, 'GET', `/admin/applications.csv?exam=${clerk._id}`);
  assert.match(csv.data, /Asha R Shah/);
  assert.match(csv.data, /JC1001/);
  const stats = await call(adm, 'GET', '/admin/stats');
  assert.equal(stats.data.applications.verified, 1);
});

test('admin exam validation and draft visibility', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  const adm = await login(ADMIN_EMAIL);
  const bad = await call(adm, 'POST', '/admin/exams', { advtNo: 'X/1', title: 'T', department: 'D', postName: 'P', applyStart: '2030-01-10', applyEnd: '2030-01-01' });
  assert.equal(bad.status, 400);
  const ok = await call(adm, 'POST', '/admin/exams', { advtNo: 'X/1', title: 'T', department: 'D', postName: 'P', applyStart: '2020-01-01', applyEnd: '2099-01-01' });
  assert.equal(ok.status, 201);
  assert.equal((await call(null, 'GET', `/public/exams/${ok.data.exam._id}`)).status, 404, 'drafts are hidden');
  const tok = await login(CANDIDATE_EMAIL);
  assert.equal((await call(tok, 'POST', '/applications', { examId: ok.data.exam._id })).status, 404);
});

test('password reset by OTP requires matching date of birth', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  assert.equal((await call(null, 'POST', '/auth/forgot-password', { login: CANDIDATE_EMAIL, dob: '1990-01-01' })).status, 404);
  const right = await call(null, 'POST', '/auth/forgot-password', { login: CANDIDATE_EMAIL, dob: '1998-06-15' });
  assert.equal(right.status, 200, JSON.stringify(right.data));
  assert.equal(right.data.otp.channel, 'sms');
  const code = right.data.otp.devCode;
  const bad = code === '000000' ? '111111' : '000000';
  assert.equal((await call(null, 'POST', '/auth/reset-password', { login: CANDIDATE_EMAIL, otp: bad, newPassword: 'NewPass123' })).status, 400);
  assert.equal((await call(null, 'POST', '/auth/reset-password', { login: CANDIDATE_EMAIL, otp: code, newPassword: 'NewPass123' })).status, 200);
  assert.ok(await login(CANDIDATE_EMAIL, 'NewPass123'));
  assert.equal((await call(null, 'POST', '/auth/reset-password', { login: CANDIDATE_EMAIL, otp: code, newPassword: 'NewPass123' })).status, 400, 'OTP is single use');
});

test('online fee payment: demo checkout and Razorpay signature/webhook', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  const { env } = await import('../src/config/env.js');
  const { Application } = await import('../src/models/Application.js');
  const crypto = await import('node:crypto');
  const tok = await login(CANDIDATE_EMAIL, 'NewPass123');
  const exams = (await call(null, 'GET', '/public/exams?open=1')).data.exams;
  const clerk = exams.find((e: Json) => e.advtNo === 'GSSSB/202627/101');
  const meta = await call(null, 'GET', '/public/meta');
  assert.equal(meta.data.features.payment, 'demo');

  const app = (await call(tok, 'POST', '/applications', { examId: clerk._id, preferredCenter: clerk.examCenters[0] })).data.application;
  assert.equal((await call(tok, 'POST', `/applications/${app._id}/payment/order`)).status, 400, 'must confirm first');
  const conf = await call(tok, 'POST', `/applications/${app._id}/confirm`);
  assert.equal(conf.status, 200, JSON.stringify(conf.data));
  assert.equal(conf.data.application.feeStatus, 'pending');

  const order = await call(tok, 'POST', `/applications/${app._id}/payment/order`);
  assert.equal(order.status, 201);
  assert.equal(order.data.provider, 'demo');
  assert.equal(order.data.amount, conf.data.application.feeAmount * 100);
  assert.equal((await call(tok, 'POST', `/applications/${app._id}/payment/order`)).data.orderId, order.data.orderId, 'open order is reused');
  const otherTok = await login(ADMIN_EMAIL);
  assert.equal((await call(otherTok, 'POST', `/applications/${app._id}/payment/verify`, { orderId: order.data.orderId })).status, 403);
  const paid = await call(tok, 'POST', `/applications/${app._id}/payment/verify`, { orderId: order.data.orderId });
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.equal(paid.data.application.feeStatus, 'paid');
  assert.equal(paid.data.application.paymentMode, 'online');
  assert.match(paid.data.application.paymentRef, /^DEMO/);
  assert.equal((await call(tok, 'POST', `/applications/${app._id}/payment/order`)).status, 400, 'already paid');

  // Razorpay: checkout signature and webhook (no network: order row inserted directly)
  Object.assign(env.razorpay, { keyId: 'rzp_test_x', keySecret: 'secret_x', webhookSecret: 'whsec_x' });
  try {
    await Application.updateOne({ _id: app._id }, { feeStatus: 'pending', $unset: { paymentRef: 1, paymentMode: 1, paidAt: 1 } });
    const { Payment } = await import('../src/models/Payment.js');
    const me = (await call(tok, 'GET', '/auth/me')).data.user;
    await Payment.create({ application: app._id, user: me.id, provider: 'razorpay', orderId: 'order_T1', amount: 400 });
    const sig = (data: string, secret: string) => crypto.createHmac('sha256', secret).update(data).digest('hex');
    const forged = await call(tok, 'POST', `/applications/${app._id}/payment/verify`, { orderId: 'order_T1', paymentId: 'pay_T1', signature: 'bad' });
    assert.equal(forged.status, 400);
    const ok = await call(tok, 'POST', `/applications/${app._id}/payment/verify`, { orderId: 'order_T1', paymentId: 'pay_T1', signature: sig('order_T1|pay_T1', 'secret_x') });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.application.paymentRef, 'pay_T1');

    await Application.updateOne({ _id: app._id }, { feeStatus: 'pending' });
    await Payment.create({ application: app._id, user: me.id, provider: 'razorpay', orderId: 'order_T2', amount: 400 });
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_T2', order_id: 'order_T2' } } } });
    const hook = (signature: string) => fetch(`${base}/webhooks/razorpay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature }, body });
    assert.equal((await hook('nope')).status, 400);
    assert.equal((await hook(sig(body, 'whsec_x'))).status, 200);
    const after = (await Application.findById(app._id))!;
    assert.equal(after.feeStatus, 'paid');
    assert.equal(after.paymentRef, 'pay_T2');
    const refund = JSON.stringify({ event: 'refund.processed', payload: { payment: { entity: { id: 'pay_T2', order_id: 'order_T2', amount: 40000, amount_refunded: 40000 } } } });
    const r = await fetch(`${base}/webhooks/razorpay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': sig(refund, 'whsec_x') }, body: refund });
    assert.equal(r.status, 200);
    assert.equal((await Application.findById(app._id))!.feeStatus, 'pending', 'full refund makes the fee due again');
    const late = JSON.stringify({ event: 'order.paid', payload: { payment: { entity: { id: 'pay_T2', order_id: 'order_T2' } } } });
    await fetch(`${base}/webhooks/razorpay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': sig(late, 'whsec_x') }, body: late });
    assert.equal((await Application.findById(app._id))!.feeStatus, 'pending', 'late paid event does not undo a refund');
  } finally {
    Object.assign(env.razorpay, { keyId: '', keySecret: '', webhookSecret: '' });
  }
});

test('PDF downloads, QR verification, PayU/CCAvenue returns, recheck, refunds, bank import and fee report', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  const { env } = await import('../src/config/env.js');
  const { Application } = await import('../src/models/Application.js');
  const { Payment } = await import('../src/models/Payment.js');
  const { ccEncrypt } = await import('../src/services/gateways.js');
  const crypto = await import('node:crypto');
  const sha512 = (s: string) => crypto.createHash('sha512').update(s).digest('hex');
  const tok = await login(CANDIDATE_EMAIL, 'NewPass123');
  const adm = await login(ADMIN_EMAIL);
  const app = (await call(tok, 'GET', '/applications')).data.applications.find((a: Json) => a.exam.advtNo === 'GSSSB/202627/101');
  const reset = () => Application.updateOne({ _id: app._id }, { feeStatus: 'pending', $unset: { paymentRef: 1, paymentMode: 1, paidAt: 1 } });
  await reset();

  // PDFs
  for (const kind of ['application', 'challan']) {
    const r = await fetch(`${base}/applications/${app._id}/pdf/${kind}`, { headers: { Authorization: `Bearer ${tok}` } });
    assert.equal(r.status, 200, kind);
    assert.equal(r.headers.get('content-type'), 'application/pdf');
    assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
  }
  assert.equal((await call(tok, 'GET', `/applications/${app._id}/pdf/receipt`)).status, 400, 'receipt needs paid fee');
  assert.equal((await call(tok, 'GET', `/applications/${app._id}/pdf/call-letter`)).status, 400);
  assert.equal((await call(tok, 'GET', `/applications/${app._id}/pdf/bogus`)).status, 400);

  // QR verification
  const { verifyCode } = await import('../src/services/pdf.js');
  const code = verifyCode((await Application.findById(app._id))!);
  const v = await call(null, 'GET', `/public/verify/${code}`);
  assert.equal(v.status, 200);
  assert.equal(v.data.document.applicationNo, app.applicationNo);
  assert.equal((await call(null, 'GET', `/public/verify/${app.applicationNo}-0000000000`)).status, 404, 'forged code');

  // PayU hosted checkout + signed return
  Object.assign(env.payu, { key: 'pk_test', salt: 'salt_x', test: true });
  try {
    const meta = await call(null, 'GET', '/public/meta');
    assert.deepEqual(meta.data.features.gateways.map((g: Json) => g.code), ['payu']);
    assert.equal((await call(tok, 'POST', `/applications/${app._id}/payment/order`, { provider: 'demo' })).status, 400, 'demo off when a real gateway is set');
    const o = await call(tok, 'POST', `/applications/${app._id}/payment/order`, { provider: 'payu' });
    assert.equal(o.status, 201, JSON.stringify(o.data));
    const f = o.data.redirect.fields;
    assert.equal(o.data.redirect.url, 'https://test.payu.in/_payment');
    assert.equal(f.hash, sha512([f.key, f.txnid, f.amount, f.productinfo, f.firstname, f.email, f.udf1, '', '', '', '', '', '', '', '', '', '', 'salt_x'].join('|')));
    const resp = { key: f.key, txnid: f.txnid, amount: f.amount, productinfo: f.productinfo, firstname: f.firstname, email: f.email, udf1: f.udf1, status: 'success', mihpayid: 'PAYU123' };
    const rhash = (b: Record<string, string>) => sha512(['salt_x', b.status, '', '', '', '', '', '', '', '', '', b.udf1, b.email, b.firstname, b.productinfo, b.amount, b.txnid, b.key].join('|'));
    const post = (b: Record<string, string>) => fetch(`${base}/payments/payu/return`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(b) });
    const bad = await post({ ...resp, hash: 'x' });
    assert.equal(bad.status, 303);
    assert.match(bad.headers.get('location') ?? '', /payment=invalid/);
    assert.equal((await Application.findById(app._id))!.feeStatus, 'pending');
    const good = await post({ ...resp, hash: rhash(resp) });
    assert.match(good.headers.get('location') ?? '', new RegExp(`/applications/${app._id}\\?payment=success`));
    const paid = (await Application.findById(app._id))!;
    assert.equal(paid.feeStatus, 'paid');
    assert.equal(paid.paymentRef, 'PAYU123');
  } finally {
    Object.assign(env.payu, { key: '', salt: '' });
  }

  // Receipt now available
  assert.equal((await fetch(`${base}/applications/${app._id}/pdf/receipt`, { headers: { Authorization: `Bearer ${tok}` } })).status, 200);

  // Report sees it; a forgotten stale demo order is shown as open
  let rep = await call(adm, 'GET', '/admin/reports/fees');
  assert.equal(rep.status, 200);
  assert.ok(rep.data.byMode.online.count >= 1);
  assert.ok(rep.data.gateway.some((g: Json) => g.provider === 'payu' && g.status === 'paid'));

  // Paid-date filter applies to collected totals and per-advertisement collections; a fee paid without a recorded mode is reported as unknown
  await Application.create({ user: new mongoose.Types.ObjectId(), exam: app.exam, applicationNo: 'LEGACY0001', status: 'confirmed', category: 'GEN', feeAmount: 50, feeStatus: 'paid', paidAt: new Date() });
  rep = await call(adm, 'GET', '/admin/reports/fees');
  assert.equal(rep.data.byMode.unknown.amount, 50);
  assert.equal(rep.data.byStatus.paid.amount, Object.values(rep.data.byMode as Record<string, Json>).reduce((n: number, x: Json) => n + x.amount, 0));
  const future = await call(adm, 'GET', '/admin/reports/fees?from=2099-01-01');
  assert.equal(future.data.byStatus.paid.amount, 0);
  assert.ok(future.data.byExam.every((e: Json) => e.paid === 0));
  await Application.deleteOne({ applicationNo: 'LEGACY0001' });

  // CCAvenue: encrypted response
  await reset();
  Object.assign(env.ccavenue, { merchantId: 'M1', accessCode: 'AC1', workingKey: 'WK_TEST_0123456789', test: true });
  try {
    const o = await call(tok, 'POST', `/applications/${app._id}/payment/order`, { provider: 'ccavenue' });
    assert.equal(o.status, 201, JSON.stringify(o.data));
    assert.ok(o.data.redirect.fields.encRequest);
    const amount = Number(app.feeAmount).toFixed(2);
    const enc = ccEncrypt(new URLSearchParams({ order_id: o.data.orderId, tracking_id: 'CC999', order_status: 'Success', amount }).toString());
    const r = await fetch(`${base}/payments/ccavenue/return`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ encResp: enc }) });
    assert.match(r.headers.get('location') ?? '', /payment=success/);
    assert.equal((await Application.findById(app._id))!.paymentRef, 'CC999');
    const junk = await fetch(`${base}/payments/ccavenue/return`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'encResp=abcd' });
    assert.match(junk.headers.get('location') ?? '', /payment=invalid/);
  } finally {
    Object.assign(env.ccavenue, { merchantId: '', accessCode: '', workingKey: '' });
  }

  // Reconciliation flags the earlier PayU capture that no longer matches the application -> admin refund (demo-free gateway needs keys)
  rep = await call(adm, 'GET', '/admin/reports/fees');
  const stray = rep.data.reconciliation.unmatchedPayments.find((p: Json) => p.paymentId === 'PAYU123');
  assert.ok(stray, 'stray PayU payment is listed');
  assert.equal((await call(adm, 'POST', `/admin/payments/${stray._id}/refund`, { reason: 'Duplicate payment' })).status, 503, 'PayU keys missing');

  // Demo refund of the current payment: fee becomes due again
  await reset();
  const d = await call(tok, 'POST', `/applications/${app._id}/payment/order`, { provider: 'demo' });
  await call(tok, 'POST', `/applications/${app._id}/payment/verify`, { orderId: d.data.orderId });
  const demoPay = (await Payment.findOne({ orderId: d.data.orderId }))!;
  assert.equal((await call(adm, 'POST', `/admin/payments/${demoPay._id}/refund`, {})).status, 400, 'reason needed');
  const rf = await call(adm, 'POST', `/admin/payments/${demoPay._id}/refund`, { reason: 'Candidate request' });
  assert.equal(rf.status, 200, JSON.stringify(rf.data));
  assert.equal(rf.data.payment.status, 'refunded');
  assert.equal((await Application.findById(app._id))!.feeStatus, 'pending');
  assert.equal((await call(adm, 'POST', `/admin/payments/${demoPay._id}/refund`, { reason: 'again' })).status, 400);
  assert.equal((await call(tok, 'POST', `/applications/${app._id}/payment/${demoPay.orderId}/recheck`)).status, 200);

  // Bank challan import: dry run then apply
  const cur = (await Application.findById(app._id))!;
  const csv = `Challan No,Amount,Bank Ref,Paid Date\r\n${cur.challanNo},${cur.feeAmount},SBI0001,05/12/2026\r\nCHNOPE,100,X,05/12/2026\r\n${cur.challanNo},${cur.feeAmount},SBI0002,05/12/2026\r\n`;
  const dry = await call(adm, 'POST', '/admin/fees/import', { csv, dryRun: true });
  assert.equal(dry.status, 200, JSON.stringify(dry.data));
  assert.deepEqual(dry.data.summary, { paid: 1, not_found: 1, duplicate_in_file: 1 });
  assert.equal((await Application.findById(app._id))!.feeStatus, 'pending');
  const run = await call(adm, 'POST', '/admin/fees/import', { csv });
  assert.equal(run.data.summary.paid, 1);
  const imported = (await Application.findById(app._id))!;
  assert.equal(imported.paymentMode, 'challan');
  assert.equal(imported.paymentRef, 'SBI0001');
  assert.equal((await call(adm, 'POST', '/admin/fees/import', { csv: 'foo,bar\r\n1,2' })).status, 400);
  assert.equal((await call(adm, 'POST', '/admin/fees/import', { csv })).data.summary.already_paid, 1);
  const csvOut = await call(adm, 'GET', '/admin/reports/fees.csv');
  assert.match(csvOut.data, /SBI0001/);

  // Admin PDFs
  const ap = await fetch(`${base}/admin/applications/${app._id}/pdf/application`, { headers: { Authorization: `Bearer ${adm}` } });
  assert.equal(ap.status, 200);
  assert.equal((await call(tok, 'GET', `/admin/applications/${app._id}/pdf/application`)).status, 403);
});

test('forms: posts, extra questions, medium, correction, late fee, consent, withdrawal, recovery, CAPTCHA, Aadhaar', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  const { env } = await import('../src/config/env.js');
  const { issueCaptcha } = await import('../src/services/captcha.js');
  const { Exam } = await import('../src/models/Exam.js');
  const adm = await login(ADMIN_EMAIL);
  const PW = 'NewPass123'; // set by the password reset test
  const tok = await login(CANDIDATE_EMAIL, PW);
  const day = 86400000;

  // CAPTCHA (off by default in tests)
  env.captcha.enabled = true;
  try {
    assert.equal((await call(null, 'POST', '/auth/login', { login: CANDIDATE_EMAIL, password: PW })).status, 400);
    const pub = await call(null, 'GET', '/public/captcha');
    assert.match(pub.data.image, /^data:image\/svg\+xml;base64,/);
    assert.equal(pub.data.text, undefined, 'answer never sent');
    const c = await issueCaptcha();
    assert.equal((await call(null, 'POST', '/auth/login', { login: CANDIDATE_EMAIL, password: PW, captchaId: c.id, captcha: 'WRONG1' })).status, 400);
    assert.equal((await call(null, 'POST', '/auth/login', { login: CANDIDATE_EMAIL, password: PW, captchaId: c.id, captcha: c.text })).status, 400, 'single use');
    const c2 = await issueCaptcha();
    assert.equal((await call(null, 'POST', '/auth/login', { login: CANDIDATE_EMAIL, password: PW, captchaId: c2.id, captcha: c2.text.toLowerCase() })).status, 200);
  } finally {
    env.captcha.enabled = false;
  }

  // Aadhaar: Verhoeff check, stored as last 4 digits only
  const personal = (await call(tok, 'GET', '/profile')).data.profile.personal;
  assert.equal((await call(tok, 'PUT', '/profile/personal', { ...personal, aadhaar: '234123412345' })).status, 400);
  assert.equal((await call(tok, 'PUT', '/profile/personal', { ...personal, casteCertificateNo: 'BAD#NO' })).status, 400);
  const saved = await call(tok, 'PUT', '/profile/personal', { ...personal, aadhaar: '234123412346', isGovtEmployee: true, govtDepartment: 'Revenue' });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.profile.personal.aadhaarLast4, '2346');
  assert.ok(!JSON.stringify(saved.data).includes('234123412346'));

  const exam = (
    await call(adm, 'POST', '/admin/exams', {
      advtNo: 'FORM/1', title: 'Multi-post', department: 'D', postName: 'Assistant', applyStart: new Date(Date.now() - day), applyEnd: new Date(Date.now() + 10 * day),
      fee: { GEN: 500, SEBC: 300 }, ageMin: 18, ageMax: 40, minQualification: 'SSC', examCenters: ['Ahmedabad'], examDate: new Date(Date.now() + 40 * day),
      posts: [{ code: 'A1', name: 'Assistant Grade 1', vacancies: 10 }, { code: 'A2', name: 'Assistant Grade 2' }],
      questions: [{ key: 'ncc', label: 'Do you hold an NCC C certificate?', type: 'yesno', required: true }, { key: 'district', label: 'Home district', type: 'select', options: ['Surat', 'Rajkot'] }],
      mediums: ['Gujarati', 'English'], lateFee: 100, lateFeeLastDate: new Date(Date.now() + 20 * day), consentRequired: true, consentEnd: new Date(Date.now() + 30 * day),
    })
  ).data.exam;
  assert.ok(exam?._id);
  assert.equal((await call(adm, 'POST', '/admin/exams', { advtNo: 'FORM/2', title: 'T', department: 'D', postName: 'P', applyStart: '2020-01-01', applyEnd: '2099-01-01', posts: [{ code: 'X', name: 'a' }, { code: 'X', name: 'b' }] })).status, 400, 'duplicate post codes');
  await call(adm, 'PATCH', `/admin/exams/${exam._id}/status`, { status: 'published' });

  assert.equal((await call(tok, 'POST', '/applications', { examId: exam._id, postCode: 'ZZ' })).status, 400);
  assert.equal((await call(tok, 'POST', '/applications', { examId: exam._id, answers: { district: 'Delhi' } })).status, 400);
  const created = await call(tok, 'POST', '/applications', { examId: exam._id, preferredCenter: 'Ahmedabad', postCode: 'A2' });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.application._id;
  const notReady = await call(tok, 'POST', `/applications/${id}/confirm`);
  assert.equal(notReady.status, 400);
  assert.deepEqual(notReady.data.details, ['Select the exam medium', 'Answer: Do you hold an NCC C certificate?']);
  assert.equal((await call(tok, 'PATCH', `/applications/${id}`, { medium: 'Gujarati', answers: { ncc: true, district: 'Surat' } })).status, 200);
  const conf = await call(tok, 'POST', `/applications/${id}/confirm`);
  assert.equal(conf.status, 200, JSON.stringify(conf.data));
  assert.equal(conf.data.application.postName, 'Assistant Grade 2');
  assert.equal(conf.data.application.feeAmount, 300);

  // Correction window: confirmed application updated, confirmation number kept
  const corr = await call(tok, 'POST', `/applications/${id}/correct`, { postCode: 'A1', answers: { ncc: false } });
  assert.equal(corr.status, 200, JSON.stringify(corr.data));
  assert.equal(corr.data.application.postCode, 'A1');
  assert.equal(corr.data.application.corrections, 1);
  assert.equal(corr.data.application.confirmationNo, conf.data.application.confirmationNo);

  // Consent needs the fee paid first
  assert.equal((await call(tok, 'POST', `/applications/${id}/consent`, { given: true })).status, 400);

  // Late fee once the normal fee date is over
  await Exam.updateOne({ _id: exam._id }, { feeLastDate: new Date(Date.now() - day) });
  const order = await call(tok, 'POST', `/applications/${id}/payment/order`, { provider: 'demo' });
  assert.equal(order.status, 201, JSON.stringify(order.data));
  assert.equal(order.data.amount, 40000);
  await call(tok, 'POST', `/applications/${id}/payment/order`, { provider: 'demo' });
  const after = (await call(tok, 'GET', `/applications/${id}`)).data.application;
  assert.equal(after.feeAmount, 400, 'late fee added once');
  assert.equal(after.lateFee, 100);
  // An order for the pre-late-fee amount does not settle the new fee
  const { Payment } = await import('../src/models/Payment.js');
  const { completePayment } = await import('../src/services/payments.js');
  const stale = await Payment.create({ application: id, user: after.user?._id ?? after.user, provider: 'demo', orderId: 'demo_stale', amount: 300 });
  await completePayment(stale, 'pay_stale');
  assert.equal((await call(tok, 'GET', `/applications/${id}`)).data.application.feeStatus, 'pending');
  assert.match((await Payment.findById(stale._id))?.error || '', /differs/);
  await Exam.updateOne({ _id: exam._id }, { lateFeeLastDate: new Date(Date.now() - day) });
  assert.equal((await call(tok, 'POST', `/applications/${id}/payment/order`, { provider: 'demo' })).status, 400, 'late window closed');
  await Exam.updateOne({ _id: exam._id }, { lateFeeLastDate: new Date(Date.now() + 20 * day) });

  assert.equal((await call(adm, 'PATCH', `/admin/applications/${id}/fee`, { paid: true, paymentRef: 'BANK1' })).status, 200);
  assert.equal((await call(adm, 'PATCH', `/admin/applications/${id}/review`, { decision: 'verified', corrections: 0 })).status, 409, 'corrected after the reviewer opened it');
  assert.equal((await call(adm, 'PATCH', `/admin/applications/${id}/review`, { decision: 'verified', corrections: 1 })).status, 200);
  const noConsent = await call(adm, 'POST', `/admin/exams/${exam._id}/roll-numbers`, {});
  assert.equal(noConsent.data.assigned, 0, JSON.stringify(noConsent.data));
  const consent = await call(tok, 'POST', `/applications/${id}/consent`, { given: true, medium: 'English' });
  assert.equal(consent.status, 200, JSON.stringify(consent.data));
  assert.equal(consent.data.application.medium, 'English');
  await Exam.updateOne({ _id: exam._id }, { examCenters: ['Nowhere'] }); // no master centre serves this exam
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/roll-numbers`, {})).data.assigned, 1);
  assert.equal((await call(tok, 'GET', `/applications/${id}`)).data.application.examCenter, 'Ahmedabad', 'no centre master: preferred city is the centre');

  // Recovery of lost numbers
  const me = (await call(tok, 'GET', '/auth/me')).data.user;
  assert.equal((await call(null, 'POST', '/public/recover', { type: 'registration', contact: CANDIDATE_EMAIL, dob: '1990-01-01' })).status, 404);
  const rec = await call(null, 'POST', '/public/recover', { type: 'registration', contact: '9876543210', dob: '1998-06-15' });
  assert.equal(rec.data.demoValue, me.registrationNo);
  assert.match(rec.data.sentTo.join(), /\*{7}210/);
  assert.match((await call(null, 'POST', '/public/recover', { type: 'confirmation', contact: CANDIDATE_EMAIL, dob: '1998-06-15', advtNo: 'form/1' })).data.demoValue, new RegExp(conf.data.application.confirmationNo));
  assert.equal((await call(null, 'POST', '/public/recover', { type: 'roll', contact: CANDIDATE_EMAIL, dob: '1998-06-15', advtNo: 'FORM/1' })).status, 400, 'call letters not released');

  // Withdrawal
  assert.equal((await call(tok, 'POST', `/applications/${id}/withdraw`, { reason: 'x' })).status, 400);
  const wd = await call(tok, 'POST', `/applications/${id}/withdraw`, { reason: 'Got another job' });
  assert.equal(wd.status, 200, JSON.stringify(wd.data));
  assert.equal(wd.data.application.status, 'withdrawn');
  assert.equal(wd.data.application.rollNo, undefined);
  assert.equal((await call(tok, 'GET', `/applications/${id}/pdf/call-letter`)).status, 400);
  assert.equal((await call(tok, 'POST', `/applications/${id}/correct`, {})).status, 400);
  assert.equal((await call(adm, 'PATCH', `/admin/applications/${id}/review`, { decision: 'confirmed' })).status, 400, 'withdrawal is final');
});

test('staff roles, audit log, login lockout, OTP hourly cap', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  const { env } = await import('../src/config/env.js');
  const { User } = await import('../src/models/User.js');
  const adm = await login(ADMIN_EMAIL);
  const ver = await login(VERIFIER_EMAIL);
  const acc = await login(ACCOUNTS_EMAIL);
  assert.ok(ver && acc);
  const me = await call(ver, 'GET', '/auth/me');
  assert.equal(me.data.user.staffRole, 'verifier');
  assert.deepEqual(me.data.user.permissions, ['verify']);

  // Permissions
  const exams = (await call(ver, 'GET', '/admin/exams')).data.exams;
  assert.ok(exams.length, 'read access for all staff');
  const examId = exams[0]._id;
  assert.equal((await call(ver, 'PATCH', `/admin/exams/${examId}/status`, { status: 'closed' })).status, 403);
  assert.equal((await call(acc, 'POST', `/admin/exams/${examId}/roll-numbers`, {})).status, 403);
  assert.equal((await call(ver, 'GET', '/admin/reports/fees')).status, 403);
  assert.equal((await call(acc, 'GET', '/admin/reports/fees')).status, 200);
  assert.equal((await call(acc, 'GET', '/admin/audit')).status, 403);
  assert.equal((await call(ver, 'GET', '/admin/staff')).status, 403);
  const someApp = (await call(adm, 'GET', '/admin/applications?status=all')).data.applications[0];
  if (someApp) {
    assert.equal((await call(acc, 'PATCH', `/admin/applications/${someApp._id}/review`, { decision: 'confirmed' })).status, 403);
    assert.equal((await call(ver, 'PATCH', `/admin/applications/${someApp._id}/fee`, { paid: true, paymentRef: 'X' })).status, 403);
  }
  const cand = await login(CANDIDATE_EMAIL, 'NewPass123');
  assert.equal((await call(cand, 'GET', '/admin/exams')).status, 403);

  // Staff management + audit trail
  const created = await call(adm, 'POST', '/admin/staff', { name: 'Second Verifier', email: 'ver2@exam.test', staffRole: 'verifier', password: 'Staff@1234' });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const staffId = created.data.user.id;
  assert.equal((await call(adm, 'POST', '/admin/staff', { name: 'Dup', email: 'ver2@exam.test', staffRole: 'verifier', password: 'Staff@1234' })).status, 409);
  // Two super admins demoting each other at once still leave one super admin.
  const sup2 = (await call(adm, 'POST', '/admin/staff', { name: 'Super Two', email: 'sup2@exam.test', staffRole: 'super', password: 'Super@1234' })).data.user.id;
  const adminId = (await call(adm, 'GET', '/auth/me')).data.user.id;
  const adm2 = await login('sup2@exam.test', 'Super@1234');
  await Promise.all([call(adm, 'PATCH', `/admin/staff/${sup2}`, { staffRole: 'verifier' }), call(adm2, 'PATCH', `/admin/staff/${adminId}`, { staffRole: 'verifier' })]);
  const supers = (await User.find({ role: 'admin', status: 'active', $or: [{ staffRole: 'super' }, { staffRole: { $exists: false } }] }).lean()).map((u) => String(u._id));
  assert.ok(supers.length >= 1, 'a super admin remains');
  if (!supers.includes(adminId)) await call(adm2, 'PATCH', `/admin/staff/${adminId}`, { staffRole: 'super' });
  const self = (await call(adm, 'GET', '/auth/me')).data.user.id;
  assert.equal((await call(adm, 'PATCH', `/admin/staff/${self}`, { staffRole: 'verifier' })).status, 400, 'cannot demote self');
  assert.equal((await call(adm, 'PATCH', `/admin/staff/${staffId}`, { staffRole: 'accounts' })).data.user.staffRole, 'accounts');
  assert.equal((await call(adm, 'PATCH', `/admin/exams/${examId}/status`, { status: 'closed' })).status, 200);
  const logs = (await call(adm, 'GET', '/admin/audit')).data.logs;
  const roleChange = logs.find((l: Json) => l.action === 'staff.update' && l.entityId === staffId);
  assert.deepEqual(roleChange.changes.staffRole, { from: 'verifier', to: 'accounts' });
  assert.match(roleChange.actorName, /admin@exam.test/);
  assert.equal(roleChange.actorRole, 'super');
  const examLog = (await call(adm, 'GET', `/admin/audit?entityId=${examId}`)).data.logs[0];
  assert.equal(examLog.action, 'exam.status');
  assert.equal(examLog.changes.status.to, 'closed');
  assert.ok(!logs.some((l: Json) => JSON.stringify(l).includes('Staff@1234')), 'no passwords in audit');

  // Login lockout after repeated wrong passwords (also for the right password while locked)
  for (let i = 0; i < env.login.maxFailures; i += 1) assert.equal((await call(null, 'POST', '/auth/login', { login: 'ver2@exam.test', password: 'wrong-pass' })).status, 401);
  assert.equal((await call(null, 'POST', '/auth/login', { login: 'ver2@exam.test', password: 'Staff@1234' })).status, 423);
  await mongoose.connection.collection('users').updateOne({ email: 'ver2@exam.test' }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
  assert.equal((await call(null, 'POST', '/auth/login', { login: 'ver2@exam.test', password: 'Staff@1234' })).status, 200);
  // Parallel guesses can't exceed the limit; a staff password reset unlocks.
  const burst = await Promise.all(Array.from({ length: env.login.maxFailures * 2 }, () => call(null, 'POST', '/auth/login', { login: 'ver2@exam.test', password: 'wrong-pass' })));
  assert.equal(burst.filter((x) => x.status === 401).length, env.login.maxFailures);
  assert.equal(burst.filter((x) => x.status === 423).length, env.login.maxFailures);
  assert.equal((await call(adm, 'PATCH', `/admin/staff/${staffId}`, { password: 'Fresh@1234' })).status, 200);
  assert.equal((await call(null, 'POST', '/auth/login', { login: 'ver2@exam.test', password: 'Fresh@1234' })).status, 200);
  assert.equal((await call(adm, 'POST', '/admin/staff', { name: 'Dup Mobile', email: 'dupm@exam.test', mobile: '9876543210', staffRole: 'verifier', password: 'Staff@1234' })).status, 409);

  // OTP hourly cap per target
  const saved = { resend: env.otp.resendSeconds, cap: env.otp.maxPerHour };
  env.otp.resendSeconds = 0;
  env.otp.maxPerHour = 2;
  try {
    const body = { email: 'cap@exam.test', mobile: '9811111111' };
    assert.equal((await call(null, 'POST', '/auth/register/send-otp', body)).status, 200);
    assert.equal((await call(null, 'POST', '/auth/register/send-otp', body)).status, 200);
    const third = await call(null, 'POST', '/auth/register/send-otp', body);
    assert.equal(third.status, 429);
    assert.match(third.data.error || third.data.message, /Too many OTPs/);
  } finally {
    env.otp.resendSeconds = saved.resend;
    env.otp.maxPerHour = saved.cap;
  }
});

test('centre master, capacity-aware seats with overflow, centre change, hall ticket and exam-day files', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  const { User } = await import('../src/models/User.js');
  const { Application } = await import('../src/models/Application.js');
  const day = 24 * 60 * 60 * 1000;
  const adm = await login(ADMIN_EMAIL);
  const ver = await login(VERIFIER_EMAIL);
  const mk = (code: string, city: string, district: string, capacity: number) => call(adm, 'POST', '/admin/centres', { code, name: `Centre ${code}`, address: 'Main Road', city, district, capacity });
  assert.equal((await call(ver, 'POST', '/admin/centres', { code: 'NOPE', name: 'x', city: 'x', district: 'x', capacity: 1 })).status, 403);
  const t1 = (await mk('TP1', 'Testpur', 'Test District', 2)).data.centre;
  const near = (await mk('NB1', 'Nearby', 'Test District', 1)).data.centre;
  const far = (await mk('FW1', 'Faraway', 'Far District', 1)).data.centre;
  assert.equal((await mk('tp1', 'Xcity', 'Ydist', 1)).status, 409, 'duplicate code (case-insensitive)');
  const exam = (
    await call(adm, 'POST', '/admin/exams', {
      advtNo: 'SEAT/1', title: 'Seat test', department: 'D', postName: 'Clerk', applyStart: new Date(Date.now() - 10 * day), applyEnd: new Date(Date.now() - day), examDate: new Date(Date.now() + 20 * day),
      examCenters: ['Testpur', 'Nearby', 'Faraway'], centerChangeStart: new Date(Date.now() - day), centerChangeEnd: new Date(Date.now() + 5 * day), examTime: '11:00 AM', reportingTime: '09:30 AM', gateCloseTime: '10:30 AM',
    })
  ).data.exam;
  assert.ok(exam?._id);
  const users = [];
  for (let i = 0; i < 5; i += 1) {
    const u = new User({ role: 'candidate', name: `Seat Cand ${i}`, email: `seat${i}@example.com`, mobile: `98000000${10 + i}` });
    await u.setPassword('SeatPass123');
    await u.save();
    users.push(u);
    await Application.create({ user: u._id, exam: exam._id, applicationNo: `SEAT${i}`, confirmationNo: `SEATC${i}`, status: 'verified', category: 'GEN', preferredCenter: 'Testpur', feeStatus: 'paid', confirmedAt: new Date(Date.now() - (10 - i) * 60000), snapshot: { personal: { surname: 'Cand', firstName: `Seat${i}`, dob: new Date('1999-01-01') }, user: { name: `Seat Cand ${i}` }, documents: {} } });
  }
  const roll = await call(adm, 'POST', `/admin/exams/${exam._id}/roll-numbers`, { prefix: 'S', startFrom: 1 });
  assert.deepEqual(roll.data, { assigned: 4, overflow: 2, unallocated: 1 });
  const apps = await Application.find({ exam: exam._id }).sort({ confirmedAt: 1 }).lean();
  assert.deepEqual(apps.map((a) => [String(a.center ?? ''), a.seatNo ?? null, Boolean(a.centerOverflow), a.rollNo ?? null]), [
    [String(t1._id), 1, false, 'S1'],
    [String(t1._id), 2, false, 'S2'],
    [String(near._id), 1, true, 'S3'],
    [String(far._id), 1, true, 'S4'],
    ['', null, false, null],
  ]);
  const seating = (await call(ver, 'GET', `/admin/exams/${exam._id}/seating`)).data;
  assert.deepEqual(seating.centres.map((c: Json) => [c.code, c.used, c.overflow]), [['FW1', 1, 1], ['NB1', 1, 1], ['TP1', 2, 0]]);
  assert.equal(seating.awaiting, 1);
  assert.equal((await call(adm, 'PATCH', `/admin/centres/${t1._id}`, { capacity: 1 })).status, 400, 'capacity below allocated seats');
  const csv = await call(adm, 'GET', `/admin/exams/${exam._id}/seating.csv?centre=${t1._id}`);
  assert.equal(csv.data.trim().split('\n').length, 3);
  const sheet = await fetch(`${base}/admin/exams/${exam._id}/attendance.pdf?centre=${t1._id}`, { headers: { Authorization: `Bearer ${adm}` } });
  assert.equal(sheet.status, 200);
  assert.equal(Buffer.from(await sheet.arrayBuffer()).subarray(0, 4).toString(), '%PDF');

  // Candidate 3 overflowed to Faraway; Testpur is full, so moving back is refused until a seat frees up.
  const tok = await login('seat3@example.com', 'SeatPass123');
  const id = String(apps[3]._id);
  const opts = (await call(tok, 'GET', `/applications/${id}/center-options`)).data;
  assert.equal(opts.open, true);
  assert.deepEqual(opts.options.map((o: Json) => [o.city, o.seatsLeft]), [['Testpur', 0], ['Nearby', 0], ['Faraway', 0]]);
  assert.equal((await call(tok, 'POST', `/applications/${id}/center`, { city: 'Testpur' })).status, 409);
  assert.equal((await call(tok, 'POST', `/applications/${id}/center`, { city: 'Mars' })).status, 400);
  assert.equal((await call(adm, 'PATCH', `/admin/centres/${t1._id}`, { capacity: 3 })).status, 200);
  const moved = await call(tok, 'POST', `/applications/${id}/center`, { city: 'Testpur' });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  assert.equal(moved.data.application.examCenter, 'Centre TP1 (TP1)');
  assert.equal(moved.data.application.seatNo, 3);
  assert.equal(moved.data.application.centerOverflow, false);
  const after1 = (await call(adm, 'GET', `/admin/exams/${exam._id}/seating`)).data.centres;
  assert.deepEqual(after1.map((c: Json) => [c.code, c.used]), [['FW1', 0], ['NB1', 1], ['TP1', 3]]);

  // Admin moves candidate 2 into the freed Faraway seat.
  const adminMove = await call(adm, 'PATCH', `/admin/applications/${apps[2]._id}/center`, { centerId: String(far._id) });
  assert.equal(adminMove.status, 200);
  assert.equal(adminMove.data.application.examCenterAddress, 'Main Road, Faraway, Far District');
  assert.equal((await call(adm, 'PATCH', `/admin/applications/${apps[0]._id}/center`, { centerId: String(far._id) })).status, 409, 'Faraway is full');
  assert.equal((await call(adm, 'DELETE', `/admin/centres/${far._id}`)).status, 400, 'centre in use');

  assert.equal((await call(tok, 'GET', `/applications/${id}/pdf/hall-ticket`)).status, 400, 'not released yet');
  assert.equal((await call(adm, 'PATCH', `/admin/exams/${exam._id}/status`, { callLetterReleased: true })).status, 200);
  const ht = await fetch(`${base}/applications/${id}/pdf/hall-ticket`, { headers: { Authorization: `Bearer ${tok}` } });
  assert.equal(ht.status, 200);
  assert.equal(Buffer.from(await ht.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  assert.equal((await call(tok, 'GET', `/applications/${id}/center-options`)).data.open, false);
  assert.equal((await call(tok, 'POST', `/applications/${id}/center`, { city: 'Nearby' })).status, 400, 'hall tickets released');
  const logs = (await call(adm, 'GET', '/admin/audit?entity=centre')).data.logs;
  assert.ok(logs.some((l: Json) => l.action === 'centre.update' && l.changes?.capacity?.to === 3));

  // Deactivate/Activate sends only `active` and must keep the other fields.
  assert.equal((await call(adm, 'PATCH', `/admin/centres/${near._id}`, { order: 7 })).status, 200);
  assert.equal((await call(adm, 'PATCH', `/admin/centres/${near._id}`, { active: false })).status, 200);
  const toggled = (await call(adm, 'PATCH', `/admin/centres/${near._id}`, { active: true })).data.centre;
  assert.deepEqual([toggled.address, toggled.order, toggled.capacity, toggled.active], ['Main Road', 7, 1, true]);

  // Two overlapping roll-number batches: every application gets one seat and one roll number, and seat counts match.
  for (let i = 5; i < 8; i += 1) {
    const u = new User({ role: 'candidate', name: `Seat Cand ${i}`, email: `seat${i}@example.com`, mobile: `98000000${10 + i}` });
    await u.setPassword('SeatPass123');
    await u.save();
    await Application.create({ user: u._id, exam: exam._id, applicationNo: `SEAT${i}`, confirmationNo: `SEATC${i}`, status: 'verified', category: 'GEN', preferredCenter: 'Nearby', feeStatus: 'paid', confirmedAt: new Date(), snapshot: { personal: { surname: 'Cand', firstName: `Seat${i}`, dob: new Date('1999-01-01') }, user: { name: `Seat Cand ${i}` }, documents: {} } });
  }
  assert.equal((await call(adm, 'PATCH', `/admin/centres/${near._id}`, { capacity: 10 })).status, 200);
  const batches = await Promise.all([1, 2].map(() => call(adm, 'POST', `/admin/exams/${exam._id}/roll-numbers`, { prefix: 'S', startFrom: 1 })));
  assert.ok(batches.every((b) => b.status === 200), JSON.stringify(batches.map((b) => b.data)));
  assert.equal(batches[0].data.assigned + batches[1].data.assigned, 4, 'candidate 4 and the three new ones, once each');
  const all = await Application.find({ exam: exam._id }).lean();
  assert.ok(all.every((a) => a.rollNo && a.center));
  assert.equal(new Set(all.map((a) => a.rollNo)).size, all.length);
  const seats = (await call(adm, 'GET', `/admin/exams/${exam._id}/seating`)).data.centres;
  for (const c of seats) assert.equal(c.used, all.filter((a) => String(a.center) === String(c._id)).length, `seat count at ${c.code}`);
});

test('answer key, paid objections, final key, score upload, normalisation, cut-offs, merit list and result lookup', async (t) => {
  if (skip) return t.skip('MongoDB not available');
  const { User } = await import('../src/models/User.js');
  const { Application } = await import('../src/models/Application.js');
  const day = 24 * 60 * 60 * 1000;
  const adm = await login(ADMIN_EMAIL);
  const ver = await login(VERIFIER_EMAIL);
  const exam = (
    await call(adm, 'POST', '/admin/exams', {
      advtNo: 'RES/1', title: 'Result test', department: 'D', postName: 'Clerk', applyStart: new Date(Date.now() - 30 * day), applyEnd: new Date(Date.now() - 20 * day), examDate: new Date(Date.now() - 5 * day), examCenters: ['Ahmedabad'],
    })
  ).data.exam;
  const cats = ['GEN', 'GEN', 'SC', 'SEBC'] as const;
  const apps: { _id: unknown }[] = [];
  for (const [i, category] of cats.entries()) {
    const u = new User({ role: 'candidate', name: `Res Cand ${i}`, email: `res${i}@example.com`, mobile: `98100000${10 + i}` });
    await u.setPassword('ResPass123');
    await u.save();
    apps.push(await Application.create({ user: u._id, exam: exam._id, applicationNo: `RES${i}`, confirmationNo: `RESC${i}`, status: 'verified', category, feeStatus: 'paid', rollNo: `R${i + 1}`, snapshot: { personal: { surname: 'Cand', firstName: `Res${i}`, dob: new Date(`199${i}-05-01`), gender: i === 1 ? 'female' : 'male' }, user: { name: `Res Cand ${i}` }, documents: {} } }));
  }
  const settings = (b: Json) => call(adm, 'PATCH', `/admin/exams/${exam._id}/result-settings`, b);
  assert.equal((await settings({ questionCount: 5, marksPerQuestion: 2, negativeMarks: 0.5, objectionStart: new Date(Date.now() - day), objectionEnd: new Date(Date.now() + 2 * day), objectionFee: 100, cutoffs: { GEN: 6, SC: 3 }, vacancies: { GEN: 1, SC: 1 } })).status, 200);
  assert.equal((await call(ver, 'PUT', `/admin/exams/${exam._id}/answer-key/provisional`, { answers: 'ABCDA' })).status, 403);
  assert.equal((await call(adm, 'PUT', `/admin/exams/${exam._id}/answer-key/provisional`, { answers: 'ABCD' })).status, 400, 'wrong length');
  assert.equal((await call(adm, 'PUT', `/admin/exams/${exam._id}/answer-key/provisional`, { answers: 'ABCDA' })).status, 200);
  assert.equal((await call(null, 'GET', `/public/exams/${exam._id}/answer-key/provisional.pdf`)).status, 404, 'not published yet');
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/answer-key/provisional/publish`)).status, 200);
  const keyPdf = await fetch(`${base}/public/exams/${exam._id}/answer-key/provisional.pdf`);
  assert.equal(keyPdf.status, 200);
  assert.equal(Buffer.from(await keyPdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');

  // Candidate 0 objects to Q2 and pays the fee.
  const tok = await login('res0@example.com', 'ResPass123');
  const a0 = String(apps[0]._id);
  const info = (await call(tok, 'GET', `/applications/${a0}/results-info`)).data;
  assert.equal(info.objection.open, true);
  assert.equal(info.keys.provisional.questions, 5);
  assert.equal(info.result, null);
  assert.equal((await call(tok, 'POST', `/applications/${a0}/objections`, { items: [{ questionNo: 2, claimed: 'B', reason: 'Same as the key, should fail' }] })).status, 400);
  const obj = await call(tok, 'POST', `/applications/${a0}/objections`, { items: [{ questionNo: 2, claimed: 'c', reason: 'Option C is correct as per the textbook' }, { questionNo: 4, claimed: 'A', reason: 'Option A is also correct here' }] });
  assert.equal(obj.status, 201, JSON.stringify(obj.data));
  assert.equal(obj.data.due, 200);
  assert.equal((await call(tok, 'POST', `/applications/${a0}/objections`, { items: [{ questionNo: 2, claimed: 'D', reason: 'Trying the same question again' }] })).status, 409);
  assert.equal((await call(tok, 'DELETE', `/applications/${a0}/objections/${obj.data.objections[1]._id}`)).status, 200);
  const order = await call(tok, 'POST', `/applications/${a0}/objections/pay`, { provider: 'demo' });
  assert.equal(order.status, 201, JSON.stringify(order.data));
  assert.equal(order.data.amount, 10000);
  const paid = await call(tok, 'POST', `/applications/${a0}/payment/verify`, { orderId: order.data.orderId });
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.deepEqual(paid.data.objections.map((o: Json) => [o.questionNo, o.feeStatus]), [[2, 'paid']]);
  assert.equal(paid.data.application.feeStatus, 'paid', 'application fee untouched');

  // Final key: blocked while the window is open and objections are undecided.
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/answer-key/final/publish`)).status, 400);
  assert.equal((await settings({ objectionStart: new Date(Date.now() - 3 * day), objectionEnd: new Date(Date.now() - 2 * day) })).status, 200);
  assert.equal((await call(tok, 'POST', `/applications/${a0}/objections`, { items: [{ questionNo: 3, claimed: 'A', reason: 'Window is closed now' }] })).status, 400);
  const decided = await call(adm, 'POST', `/admin/exams/${exam._id}/objections/decide`, { questionNo: 2, status: 'accepted', response: 'Both B and C are correct', revisedAnswer: 'B/C' });
  assert.deepEqual(decided.data, { updated: 1, revised: 'B/C' });
  const finalQ2 = async () => (await call(adm, 'GET', `/admin/exams/${exam._id}/results-setup`)).data.keys.final.answers[1];
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/objections/decide`, { questionNo: 2, status: 'rejected', response: 'On review, only B is correct' })).status, 200);
  assert.equal(await finalQ2(), 'B', 'rejecting undoes the earlier revision');
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/objections/decide`, { questionNo: 2, status: 'accepted', response: 'Both B and C are correct', revisedAnswer: 'B/C' })).status, 200);
  assert.equal(await finalQ2(), 'B/C');
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/answer-key/final/publish`)).status, 200);
  const mine = (await call(tok, 'GET', `/applications/${a0}/results-info`)).data;
  assert.equal(mine.objections[0].status, 'accepted');
  assert.equal(mine.keys.final.questions, 5);
  assert.equal((await fetch(`${base}/public/exams/${exam._id}/answer-key/final.pdf`)).status, 200);

  // Scores from OMR responses: +2 / -0.5; R4 absent; unknown roll rejected.
  const csv = 'rollNo,shift,responses,absent\nR1,1,ABCDA,\nR2,1,ACCD-,\nR3,2,ABBBB,\nR4,1,,Y\nZZZ9,1,AAAAA,\n';
  const dry = await call(adm, 'POST', `/admin/exams/${exam._id}/scores`, { csv, dryRun: true });
  assert.deepEqual([dry.data.saved, dry.data.valid, dry.data.errorCount], [0, 4, 1]);
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/scores`, { csv })).data.saved, 4);
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/results/publish`, { published: true })).status, 400, 'not computed');
  assert.deepEqual((await call(adm, 'POST', `/admin/exams/${exam._id}/results/compute`)).data, { total: 4, present: 3, absent: 1, qualified: 2 });
  const list = async () => (await call(adm, 'GET', `/admin/exams/${exam._id}/results`)).data.results.map((x: Json) => [x.rollNo, x.score ?? null, x.rank ?? null, Boolean(x.qualified)]);
  assert.deepEqual(await list(), [['R1', 10, 1, true], ['R2', 8, 2, true], ['R3', 2.5, 3, false], ['R4', null, null, false]]);
  const sugg = (await call(adm, 'GET', `/admin/exams/${exam._id}/cutoff-suggestion?ratio=1`)).data.suggestion;
  assert.deepEqual([sugg.GEN, sugg.SC, sugg.ST], [10, 2.5, null]);

  // Z-score: R3 alone in shift 2 moves to the overall mean (6.83) and clears the SC cut-off.
  assert.equal((await settings({ normalisation: 'zscore' })).status, 200);
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/results/compute`)).data.qualified, 2);
  assert.deepEqual(await list(), [['R1', 10, 1, true], ['R3', 6.83, 2, true], ['R2', 3.66, 3, false], ['R4', null, null, false]]);
  const sugg3 = (await call(adm, 'GET', `/admin/exams/${exam._id}/cutoff-suggestion?ratio=3`)).data.suggestion;
  assert.deepEqual([sugg3.GEN, sugg3.SC], [3.66, 6.83], 'suggestion follows score order, not insertion order');
  const { objectionWindow } = await import('../src/services/results.js');
  assert.equal(objectionWindow({ objectionStart: new Date(Date.now() - day), objectionEnd: new Date(Date.now() - 60000) }), false, 'closes at the exact time set');

  assert.equal((await settings({ cutoffs: { GEN: 6, SC: 3 } })).status, 200);
  assert.equal((await settings({ cutoffs: { GEN: 7, SC: 3 } })).status, 200);
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/results/publish`, { published: true })).status, 400, 'cut-off changed since computing');
  assert.equal((await settings({ cutoffs: { GEN: 6, SC: 3 } })).status, 200);
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/results/compute`)).status, 200);
  assert.equal((await call(null, 'GET', `/public/exams/${exam._id}/merit-list.pdf`)).status, 404);
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/results/publish`, { published: true })).status, 200);
  assert.equal((await call(adm, 'POST', `/admin/exams/${exam._id}/scores`, { csv })).status, 400, 'locked after publishing');
  const card = (await call(tok, 'GET', `/applications/${a0}/results-info`)).data.result;
  assert.deepEqual([card.score, card.rank, card.qualified, card.cutoff], [10, 1, true, 6]);
  const pdf = await fetch(`${base}/applications/${a0}/pdf/result`, { headers: { Authorization: `Bearer ${tok}` } });
  assert.equal(pdf.status, 200);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  assert.equal((await fetch(`${base}/public/exams/${exam._id}/merit-list.pdf`)).status, 200);
  const csvOut = await call(adm, 'GET', `/admin/exams/${exam._id}/results.csv?qualified=true`);
  assert.equal(csvOut.data.trim().split('\n').length, 3);

  // Public lookup by roll number + date of birth, then a signed PDF link.
  assert.equal((await call(null, 'POST', '/public/result', { examId: exam._id, rollNo: 'R3', dob: '1992-05-02' })).status, 404);
  const look = await call(null, 'POST', '/public/result', { examId: exam._id, rollNo: 'r3', dob: '1992-05-01' });
  assert.equal(look.status, 200, JSON.stringify(look.data));
  assert.deepEqual([look.data.result.score, look.data.result.categoryRank, look.data.result.qualified, look.data.result.cutoff], [6.83, 1, true, 3]);
  assert.equal((await fetch(`${base}${look.data.pdf}`)).status, 200);
  assert.equal((await fetch(`${base}${look.data.pdf.replace(/t=[0-9a-f]+/, 't=' + '0'.repeat(32))}`)).status, 403);
  assert.equal((await call(null, 'GET', '/public/results')).data.exams.some((e: Json) => e.advtNo === 'RES/1'), false, 'draft advertisement stays hidden');
  assert.equal((await call(adm, 'PATCH', `/admin/exams/${exam._id}/status`, { status: 'published' })).status, 200);
  const pub = (await call(null, 'GET', '/public/results')).data.exams.find((e: Json) => e.advtNo === 'RES/1');
  assert.ok(pub.resultPublished && pub.keys.provisional && pub.keys.final);
});
