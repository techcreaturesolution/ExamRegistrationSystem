import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Badge, Field, Row, Spinner } from '../../components/ui.jsx';
import { api, errorMessage, openFile } from '../../lib/api.js';
import { EDU_LABELS, fmtDateTime, inr } from '../../lib/format.js';
import { ApplicationSheet } from '../candidate/Print.jsx';

export default function ApplicationDetail() {
  const { id } = useParams();
  const [a, setA] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [remarks, setRemarks] = useState('');
  const [payRef, setPayRef] = useState('');
  const [center, setCenter] = useState({ examCenter: '', examCenterAddress: '', reportingTime: '' });
  const load = useCallback(
    () =>
      api
        .get(`/admin/applications/${id}`)
        .then((r) => {
          const x = r.data.application;
          setA(x);
          setRemarks(x.remarks || '');
          setCenter({ examCenter: x.examCenter || '', examCenterAddress: x.examCenterAddress || '', reportingTime: x.reportingTime || '' });
        })
        .catch((e) => setError(errorMessage(e))),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);
  async function act(fn, ok) {
    setError('');
    setMsg('');
    try {
      await fn();
      setMsg(ok);
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  if (!a) return error ? <Alert>{error}</Alert> : <Spinner />;
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        {a.snapshot ? <ApplicationSheet app={a} /> : <Alert kind="warn">The candidate has not confirmed this application yet.</Alert>}
      </div>
      <div className="no-print space-y-4">
        <div className="card">
          <div className="mb-2 flex items-center justify-between">
            <div className="h2">Review</div>
            <Badge status={a.status} />
          </div>
          <Row label="Candidate">
            <Link className="link" to={`/admin/candidates/${a.user?._id}`}>
              {a.user?.name}
            </Link>
          </Row>
          <Row label="Fee">
            {inr(a.feeAmount)} <Badge status={a.feeStatus} />
          </Row>
          {a.paymentRef && (
            <Row label="Payment ref.">
              {a.paymentRef} ({a.paymentMode === 'online' ? 'online' : 'challan'})
            </Row>
          )}
          {a.verifiedBy && (
            <Row label="Reviewed">
              {a.verifiedBy.name}, {fmtDateTime(a.verifiedAt)}
            </Row>
          )}
          {a.rollNo && <Row label="Roll No.">{a.rollNo}</Row>}
          <Alert>{error}</Alert>
          <Alert kind="success">{msg}</Alert>
          {a.status !== 'draft' && (
            <div className="mt-3 space-y-3">
              {a.feeStatus === 'pending' && (
                <div className="flex gap-2">
                  <input className="input" placeholder="Bank / challan ref." value={payRef} onChange={(e) => setPayRef(e.target.value)} />
                  <button className="btn-success" onClick={() => act(() => api.patch(`/admin/applications/${id}/fee`, { paid: true, paymentRef: payRef }), 'Fee marked paid')}>
                    Fee paid
                  </button>
                </div>
              )}
              {a.feeStatus === 'paid' && a.paymentMode !== 'online' && a.status !== 'verified' && (
                <button className="btn-secondary btn-sm" onClick={() => act(() => api.patch(`/admin/applications/${id}/fee`, { paid: false }), 'Fee reverted to pending')}>
                  Revert fee to pending
                </button>
              )}
              <Field label="Remarks">
                <textarea className="input" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Required for rejection" />
              </Field>
              <div className="flex flex-wrap gap-2">
                <button className="btn-success" disabled={a.status === 'verified'} onClick={() => act(() => api.patch(`/admin/applications/${id}/review`, { decision: 'verified', remarks }), 'Verified')}>
                  Verify
                </button>
                <button className="btn-danger" disabled={a.status === 'rejected'} onClick={() => act(() => api.patch(`/admin/applications/${id}/review`, { decision: 'rejected', remarks }), 'Rejected')}>
                  Reject
                </button>
                {a.status !== 'confirmed' && (
                  <button className="btn-secondary" onClick={() => act(() => api.patch(`/admin/applications/${id}/review`, { decision: 'confirmed', remarks }), 'Moved back to confirmed')}>
                    Reset review
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        {a.snapshot && (
          <div className="card space-y-2">
            <div className="h2">Uploaded marksheets</div>
            {a.snapshot.education.map((e) => (
              <div key={e._id} className="flex items-center justify-between text-sm">
                <span>{EDU_LABELS[e.level]}</span>
                {e.marksheet ? (
                  <button className="link" onClick={() => openFile(e.marksheet).catch((err) => setError(errorMessage(err)))}>
                    View
                  </button>
                ) : (
                  '—'
                )}
              </div>
            ))}
          </div>
        )}
        {a.status === 'verified' && (
          <form
            className="card space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              act(() => api.patch(`/admin/applications/${id}/center`, center), 'Exam centre saved');
            }}
          >
            <div className="h2">Exam centre</div>
            <Field label="Centre">
              <input className="input" value={center.examCenter} onChange={(e) => setCenter({ ...center, examCenter: e.target.value })} />
            </Field>
            <Field label="Centre address">
              <textarea className="input" rows={2} value={center.examCenterAddress} onChange={(e) => setCenter({ ...center, examCenterAddress: e.target.value })} />
            </Field>
            <Field label="Reporting time">
              <input className="input" value={center.reportingTime} onChange={(e) => setCenter({ ...center, reportingTime: e.target.value })} />
            </Field>
            <button className="btn-primary btn-sm">Save centre</button>
          </form>
        )}
        {a.snapshot && (
          <div className="card flex flex-wrap gap-2">
            <Link className="btn-secondary btn-sm" to={`/print/application/${a._id}`}>
              Print application
            </Link>
            {a.feeStatus !== 'not_required' && (
              <Link className="btn-secondary btn-sm" to={`/print/challan/${a._id}`}>
                Challan
              </Link>
            )}
            {a.rollNo && (
              <Link className="btn-secondary btn-sm" to={`/print/call-letter/${a._id}`}>
                Call letter
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
