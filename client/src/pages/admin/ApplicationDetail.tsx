import { useCan } from '../../lib/auth';
import AuditTrail from '../../components/AuditTrail';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Badge, Field, Row, Spinner } from '../../components/ui';
import { api, downloadFile, errorMessage, openFile } from '../../lib/api';
import { EDU_LABELS, fmtDateTime, inr } from '../../lib/format';
import { ApplicationSheet } from '../candidate/Print';
import type { PrintableApp } from '../candidate/Print';
import type { AdminApplication, Center, Payment } from '../../lib/types';

export default function ApplicationDetail() {
  const can = useCan();
  const { id } = useParams();
  const [a, setA] = useState<AdminApplication | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [remarks, setRemarks] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [center, setCenter] = useState({ centerId: '', examCenter: '', examCenterAddress: '', reportingTime: '' });
  const [centres, setCentres] = useState<Center[]>([]);
  useEffect(() => {
    api.get<{ centres: Center[] }>('/admin/centres').then((r) => setCentres(r.data.centres.filter((c) => c.active))).catch(() => setCentres([]));
  }, []);
  const load = useCallback(
    () =>
      api
        .get(`/admin/applications/${id}`)
        .then((r) => {
          const x = r.data.application;
          setA(x);
          setRemarks(x.remarks || '');
          setCenter({ centerId: x.center || '', examCenter: x.examCenter || '', examCenterAddress: x.examCenterAddress || '', reportingTime: x.reportingTime || '' });
          return api.get(`/admin/applications/${id}/payments`).then((p) => setPayments(p.data.payments));
        })
        .catch((e) => setError(errorMessage(e))),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);
  async function act(fn: () => Promise<unknown>, ok: string) {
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
        {a.snapshot ? <ApplicationSheet app={a as unknown as PrintableApp} /> : <Alert kind="warn">The candidate has not confirmed this application yet.</Alert>}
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
              {can('fees') && a.feeStatus === 'pending' && (
                <div className="flex gap-2">
                  <input className="input" placeholder="Bank / challan ref." value={payRef} onChange={(e) => setPayRef(e.target.value)} />
                  <button className="btn-success" onClick={() => act(() => api.patch(`/admin/applications/${id}/fee`, { paid: true, paymentRef: payRef }), 'Fee marked paid')}>
                    Fee paid
                  </button>
                </div>
              )}
              {can('fees') && a.feeStatus === 'paid' && a.paymentMode !== 'online' && a.status !== 'verified' && (
                <button className="btn-secondary btn-sm" onClick={() => act(() => api.patch(`/admin/applications/${id}/fee`, { paid: false }), 'Fee reverted to pending')}>
                  Revert fee to pending
                </button>
              )}
              {!can('verify') ? null : a.status === 'withdrawn' ? (
                <div className="text-sm text-slate-600">The candidate withdrew this application; it cannot be reviewed.</div>
              ) : (
                <>
                  <Field label="Remarks">
                    <textarea className="input" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Required for rejection" />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-success" disabled={a.status === 'verified'} onClick={() => act(() => api.patch(`/admin/applications/${id}/review`, { decision: 'verified', remarks, corrections: a.corrections || 0 }), 'Verified')}>
                      Verify
                    </button>
                    <button className="btn-danger" disabled={a.status === 'rejected'} onClick={() => act(() => api.patch(`/admin/applications/${id}/review`, { decision: 'rejected', remarks, corrections: a.corrections || 0 }), 'Rejected')}>
                      Reject
                    </button>
                    {a.status !== 'confirmed' && (
                      <button className="btn-secondary" onClick={() => act(() => api.patch(`/admin/applications/${id}/review`, { decision: 'confirmed', remarks, corrections: a.corrections || 0 }), 'Moved back to confirmed')}>
                        Reset review
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        {a.snapshot && (
          <div className="card space-y-2">
            <div className="h2">Uploaded marksheets</div>
            {a.snapshot.education.map((e) => (
              <div key={e._id} className="flex items-center justify-between text-sm">
                <span>{EDU_LABELS[e.level ?? '']}</span>
                {e.marksheet ? (
                  <button className="link" onClick={() => openFile(e.marksheet!).catch((err) => setError(errorMessage(err)))}>
                    View
                  </button>
                ) : (
                  '—'
                )}
              </div>
            ))}
          </div>
        )}
        {can('exams') && a.status === 'verified' && (
          <form
            className="card space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              act(() => api.patch(`/admin/applications/${id}/center`, center), 'Exam centre saved');
            }}
          >
            <div className="h2">Exam centre</div>
            {centres.length > 0 && (
              <Field label="Centre from master" hint={a.seatNo ? `Seat ${a.seatNo}${a.centerOverflow ? ' (overflow from preferred city)' : ''}` : 'Moving takes a seat at the new centre if one is free'}>
                <select className="input" value={center.centerId} onChange={(e) => setCenter({ ...center, centerId: e.target.value })}>
                  <option value="">— Not from master (type below) —</option>
                  {centres.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.code} · {c.name}, {c.city} ({c.capacity} seats)
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {!center.centerId && (
              <>
            <Field label="Centre">
              <input className="input" value={center.examCenter} onChange={(e) => setCenter({ ...center, examCenter: e.target.value })} />
            </Field>
            <Field label="Centre address">
              <textarea className="input" rows={2} value={center.examCenterAddress} onChange={(e) => setCenter({ ...center, examCenterAddress: e.target.value })} />
            </Field>
              </>
            )}
            <Field label="Reporting time">
              <input className="input" value={center.reportingTime} onChange={(e) => setCenter({ ...center, reportingTime: e.target.value })} />
            </Field>
            <button className="btn-primary btn-sm">Save centre</button>
          </form>
        )}
        {payments.length > 0 && (
          <div className="card space-y-2">
            <div className="h2">Online payments</div>
            {payments.map((p) => (
              <div key={p._id} className="space-y-1 border-b border-slate-100 pb-2 text-sm last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    {p.provider} · {inr(p.amount)}
                  </span>
                  <Badge status={p.status} label={p.status} />
                </div>
                <div className="font-mono text-xs text-slate-500">
                  {p.orderId}
                  {p.paymentId ? ` / ${p.paymentId}` : ''}
                </div>
                <div className="text-xs text-slate-500">
                  {fmtDateTime(p.paidAt || p.createdAt)}
                  {p.refundedAt ? ` · refunded ${fmtDateTime(p.refundedAt)}: ${p.refundReason || ''}` : ''}
                  {p.error ? ` · ${p.error}` : ''}
                </div>
                <div className="flex gap-2">
                  {can('fees') && ['created', 'failed'].includes(p.status) && p.provider !== 'demo' && (
                    <button className="btn-secondary btn-sm" onClick={() => act(() => api.post(`/admin/payments/${p._id}/recheck`), 'Status re-checked with the gateway')}>
                      Re-check
                    </button>
                  )}
                  {can('fees') && p.status === 'paid' && (
                    <button
                      className="btn-danger btn-sm"
                      onClick={() => {
                        const reason = window.prompt(`Refund ${inr(p.amount)} through ${p.provider}? Enter the reason:`);
                        if (reason) act(() => api.post(`/admin/payments/${p._id}/refund`, { reason }), 'Refund issued');
                      }}
                    >
                      Refund
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {a.snapshot && (
          <div className="card flex flex-wrap gap-2">
            <Link className="btn-secondary btn-sm" to={`/print/application/${a._id}`}>
              Print application
            </Link>
            {[
              ['application', 'Application PDF', true],
              ['challan', 'Challan PDF', a.feeStatus !== 'not_required'],
              ['receipt', 'Receipt PDF', a.feeStatus === 'paid'],
              ['hall-ticket', 'Hall ticket PDF', a.status === 'verified' && a.rollNo],
            ]
              .filter((x) => x[2])
              .map(([k, label]) => (
                <button key={String(k)} className="btn-secondary btn-sm" onClick={() => downloadFile(`/admin/applications/${a._id}/pdf/${k}`, `${k}-${a.applicationNo}.pdf`).catch((e) => setError(errorMessage(e)))}>
                  ⬇ {label}
                </button>
              ))}
          </div>
        )}
        <AuditTrail entityId={String(a._id)} reloadKey={msg} />
      </div>
    </div>
  );
}
