import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Row, Spinner } from '../../components/ui';
import { api, downloadFile, errorMessage } from '../../lib/api';
import { fmtDate, fmtDateTime, inr } from '../../lib/format';
import { useMeta } from '../../lib/meta';
import type { ApplicationDetail, GatewayCode, Payment } from '../../lib/types';

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RazorpayInstance {
  on: (event: 'payment.failed', cb: (r: { error?: { description?: string } }) => void) => void;
  open: () => void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

interface CheckoutOrder {
  provider: GatewayCode;
  orderId: string;
  amount: number;
  currency: string;
  name?: string;
  description?: string;
  keyId?: string;
  prefill?: Record<string, string | undefined>;
  redirect?: RedirectForm | null;
}
interface RedirectForm {
  url: string;
  fields: Record<string, string>;
}

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load the payment gateway. Check your internet connection.'));
    document.body.appendChild(s);
  });
}

/** PayU / CCAvenue: the browser posts a signed form to the gateway's hosted page. */
function submitRedirect({ url, fields }: RedirectForm) {
  const f = document.createElement('form');
  f.method = 'POST';
  f.action = url;
  for (const [k, v] of Object.entries(fields)) {
    const i = document.createElement('input');
    i.type = 'hidden';
    i.name = k;
    i.value = v ?? '';
    f.appendChild(i);
  }
  document.body.appendChild(f);
  f.submit();
}

const RETURN_MSG: Record<string, ['success' | 'error' | 'warn', string]> = {
  success: ['success', 'Fee paid successfully. A receipt has been sent to your email / mobile.'],
  failed: ['error', 'Payment failed. No fee was recorded; you can try again or pay with the challan.'],
  cancelled: ['warn', 'Payment was cancelled.'],
  invalid: ['error', 'The payment response could not be verified. If money was deducted, use "Re-check status" below.'],
};

const PDFS = [
  ['application', 'Application form'],
  ['challan', 'Fee challan'],
  ['receipt', 'Fee receipt'],
  ['call-letter', 'Call letter'],
];

export default function ApplicationView() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paidMsg, setPaidMsg] = useState('');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [gateway, setGateway] = useState('');
  const [params, setParams] = useSearchParams();
  const returned = RETURN_MSG[params.get('payment') ?? ''];
  const meta = useMeta();
  const gateways = meta?.features?.gateways || [];
  const load = useCallback(
    () =>
      api
        .get(`/applications/${id}`)
        .then((r) => {
          setData(r.data);
          if (r.data.application.status !== 'draft') api.get(`/applications/${id}/payments`).then((p) => setPayments(p.data.payments));
        })
        .catch((e) => setError(errorMessage(e))),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function payOnline() {
    const { data: o } = await api.post<CheckoutOrder>(`/applications/${id}/payment/order`, { provider: gateway || gateways[0]?.code });
    if (o.redirect) return submitRedirect(o.redirect);
    const verify = async (body: { paymentId?: string; signature?: string }) => {
      await api.post(`/applications/${id}/payment/verify`, { orderId: o.orderId, ...body });
      setPaidMsg('Fee paid successfully. A receipt has been sent to your email / mobile.');
      await load();
    };
    if (o.provider === 'demo') {
      if (window.confirm(`Demo payment gateway (no Razorpay keys configured).\n\nPay ${inr(o.amount / 100)} for ${o.description}?`)) await verify({});
      return;
    }
    await loadRazorpay();
    const Razorpay = window.Razorpay;
    if (!Razorpay) throw new Error('Could not load the payment gateway.');
    await new Promise<void>((resolve, reject) => {
      const rzp = new Razorpay({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount,
        currency: o.currency,
        name: o.name,
        description: o.description,
        prefill: o.prefill,
        theme: { color: '#1d4ed8' },
        handler: (r: RazorpayResponse) => verify({ paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }).then(resolve, reject),
        modal: { ondismiss: () => resolve() },
      });
      rzp.on('payment.failed', (r) => reject(new Error(r.error?.description || 'Payment failed')));
      rzp.open();
    });
  }

  if (!data) return error ? <Alert>{error}</Alert> : <Spinner />;
  const { application: a, live } = data;
  const exam = a.exam;
  const canConfirm = a.status === 'draft' && live?.gaps.length === 0 && live?.eligibility.eligible && exam.status === 'published' && new Date(exam.applyEnd) >= new Date();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-slate-500">Advt. No. {exam.advtNo}</div>
            <h1 className="h1">{exam.title}</h1>
            <div className="text-sm text-slate-600">{exam.department}</div>
          </div>
          <Badge status={a.status} />
        </div>
        <div className="mt-4 grid gap-x-8 md:grid-cols-2">
          <div>
            <Row label="Application No.">
              <span className="font-mono">{a.applicationNo}</span>
            </Row>
            <Row label="Confirmation No.">{a.confirmationNo ? <span className="font-mono text-lg font-bold text-brand-700">{a.confirmationNo}</span> : 'Not confirmed yet'}</Row>
            <Row label="Preferred centre">{a.preferredCenter}</Row>
            {a.confirmedAt && <Row label="Confirmed on">{fmtDateTime(a.confirmedAt)}</Row>}
          </div>
          <div>
            <Row label="Fee">
              {inr(live?.eligibility.fee ?? a.feeAmount)} {a.status !== 'draft' && <Badge status={a.feeStatus} />}
            </Row>
            {a.challanNo && <Row label="Challan No.">{a.challanNo}</Row>}
            {a.paymentRef && (
              <Row label="Payment ref.">
                {a.paymentRef} {a.paymentMode === 'online' ? '(online)' : '(challan)'}
                {a.paidAt ? `, ${fmtDateTime(a.paidAt)}` : ''}
              </Row>
            )}
            {a.rollNo && exam.callLetterReleased && <Row label="Roll No.">{a.rollNo}</Row>}
            {a.remarks && <Row label="Remarks">{a.remarks}</Row>}
          </div>
        </div>
      </div>

      <Alert>{error}</Alert>
      <Alert kind="success">{paidMsg}</Alert>
      {returned && (
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <Alert kind={returned[0]}>{returned[1]}</Alert>
          </div>
          <button className="btn-secondary" onClick={() => setParams({}, { replace: true })}>
            Dismiss
          </button>
        </div>
      )}

      {a.status === 'draft' && live && (
        <div className="card space-y-3">
          <div className="h2">Confirm application</div>
          {live.eligibility.eligible ? (
            <Alert kind="success">
              You are eligible. Age {live.eligibility.age} years (max allowed {live.eligibility.maxAgeAllowed}
              {live.eligibility.relaxation ? `, incl. ${live.eligibility.relaxation} years relaxation` : ''}).
            </Alert>
          ) : (
            <Alert>Not eligible: {live.eligibility.reasons.join('; ')}</Alert>
          )}
          {live.gaps.length > 0 && (
            <Alert kind="warn">
              Complete your profile first:{' '}
              <Link to="/profile" className="link">
                {live.gaps.map((g) => g.message).join('; ')}
              </Link>
            </Alert>
          )}
          {exam.examCenters?.length > 0 && (
            <label className="block max-w-xs">
              <span className="label">Preferred exam centre</span>
              <select className="input" value={a.preferredCenter || ''} onChange={(e) => act(async () => (await api.patch(`/applications/${id}`, { preferredCenter: e.target.value }), load()))}>
                <option value="">Select</option>
                {exam.examCenters.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
          <p className="text-sm text-slate-600">
            Check your{' '}
            <Link to="/profile" className="link">
              profile
            </Link>{' '}
            carefully. After confirmation the application <b>cannot be edited</b>; later profile changes do not change a confirmed application.
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />I declare that all information given in the application is true and correct. If any information is found false, my candidature may be cancelled.
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn-success" disabled={!canConfirm || !agree || busy || (exam.examCenters?.length > 0 && !a.preferredCenter)} onClick={() => act(async () => (await api.post(`/applications/${id}/confirm`), load()))}>
              Confirm application
            </button>
            <button
              className="btn-secondary"
              disabled={busy}
              onClick={() =>
                window.confirm('Delete this unconfirmed application?') &&
                act(async () => {
                  await api.delete(`/applications/${id}`);
                  nav('/applications');
                })
              }
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {a.status !== 'draft' && (
        <div className="card space-y-3">
          <div className="h2">Print / download</div>
          <div className="flex flex-wrap gap-2">
            {PDFS.filter(([k]) => (k === 'challan' ? a.feeStatus !== 'not_required' : k === 'receipt' ? a.feeStatus === 'paid' : k === 'call-letter' ? a.status === 'verified' && a.rollNo && exam.callLetterReleased : true)).map(([k, label]) => (
              <button key={k} className="btn-secondary" disabled={busy} onClick={() => act(() => downloadFile(`/applications/${a._id}/pdf/${k}`, `${k}-${a.applicationNo}.pdf`))}>
                ⬇ {label} (PDF)
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-primary" to={`/print/application/${a._id}`}>
              Print application
            </Link>
            {a.feeStatus !== 'not_required' && (
              <Link className="btn-secondary" to={`/print/challan/${a._id}`}>
                Print fee challan
              </Link>
            )}
            {a.status === 'verified' && a.rollNo && exam.callLetterReleased && (
              <Link className="btn-success" to={`/print/call-letter/${a._id}`}>
                Download call letter
              </Link>
            )}
          </div>
          {a.feeStatus === 'pending' && a.status !== 'rejected' && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <div className="text-sm">
                Fee of <b>{inr(a.feeAmount)}</b> is due{exam.feeLastDate ? ` by ${fmtDate(exam.feeLastDate)}` : ''}. Pay online (UPI, card, net banking), or print the challan and pay at the bank / post office. The application is verified after the fee is received.
              </div>
              {gateways.length ? (
                <div className="space-y-2">
                  {gateways.length > 1 && (
                    <div className="flex flex-wrap gap-4 text-sm">
                      {gateways.map((g) => (
                        <label key={g.code} className="flex items-center gap-1">
                          <input type="radio" name="gateway" checked={(gateway || gateways[0].code) === g.code} onChange={() => setGateway(g.code)} />
                          {g.label}
                        </label>
                      ))}
                    </div>
                  )}
                  <button className="btn-success" disabled={busy} onClick={() => act(payOnline)}>
                    Pay {inr(a.feeAmount)} online{gateways.length === 1 ? ` via ${gateways[0].label}` : ''}
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-600">Online payment is not available; use the challan.</div>
              )}
            </div>
          )}
          {payments.length > 0 && (
            <div className="overflow-x-auto">
              <div className="mb-1 text-sm font-semibold">Online payment attempts</div>
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Gateway</th>
                    <th>Order ID</th>
                    <th>Transaction ID</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p._id}>
                      <td>{fmtDateTime(p.createdAt)}</td>
                      <td>{p.provider}</td>
                      <td className="font-mono text-xs">{p.orderId}</td>
                      <td className="font-mono text-xs">{p.paymentId || '—'}</td>
                      <td>{inr(p.amount)}</td>
                      <td>
                        <Badge status={p.status} label={p.status} />
                        {p.error && <div className="text-xs text-red-600">{p.error}</div>}
                      </td>
                      <td>
                        {['created', 'failed'].includes(p.status) && p.provider !== 'demo' && (
                          <button className="btn-secondary !px-2 !py-1 text-xs" disabled={busy} onClick={() => act(async () => (await api.post(`/applications/${id}/payment/${p.orderId}/recheck`), load()))}>
                            Re-check status
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
