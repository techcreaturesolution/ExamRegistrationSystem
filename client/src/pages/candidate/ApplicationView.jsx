import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Row, Spinner } from '../../components/ui.jsx';
import { api, errorMessage } from '../../lib/api.js';
import { fmtDate, fmtDateTime, inr } from '../../lib/format.js';

export default function ApplicationView() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      api
        .get(`/applications/${id}`)
        .then((r) => setData(r.data))
        .catch((e) => setError(errorMessage(e))),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function act(fn) {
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
            {a.paymentRef && <Row label="Payment ref.">{a.paymentRef}</Row>}
            {a.rollNo && exam.callLetterReleased && <Row label="Roll No.">{a.rollNo}</Row>}
            {a.remarks && <Row label="Remarks">{a.remarks}</Row>}
          </div>
        </div>
      </div>

      <Alert>{error}</Alert>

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
          <div className="h2">Print</div>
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
          {a.feeStatus === 'pending' && (
            <Alert kind="warn">
              Pay {inr(a.feeAmount)} at the bank / post office with the printed challan{exam.feeLastDate ? ` by ${fmtDate(exam.feeLastDate)}` : ''}. The application is verified after the fee is received.
            </Alert>
          )}
        </div>
      )}
    </div>
  );
}
