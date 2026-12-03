import { useCan } from '../../lib/auth';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Empty, Spinner } from '../../components/ui';
import { api, downloadFile, errorMessage } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import type { AdminExam } from '../../lib/types';

export default function Exams() {
  const can = useCan();
  const [exams, setExams] = useState<AdminExam[] | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(
    () =>
      api
        .get('/admin/exams')
        .then((r) => setExams(r.data.exams))
        .catch((e) => setError(errorMessage(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  async function act<T>(fn: () => Promise<{ data: T }>, ok: string | ((d: T) => string)) {
    setError('');
    setMsg('');
    try {
      const r = await fn();
      setMsg(typeof ok === 'function' ? ok(r.data) : ok);
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  function assignRolls(e: AdminExam) {
    const prefix = window.prompt('Roll number prefix (optional)', e.advtNo.replace(/[^A-Z]/gi, '').slice(0, 4).toUpperCase());
    if (prefix === null) return;
    const startFrom = window.prompt('Start from number', '100001');
    if (!startFrom) return;
    const reportingTime = window.prompt('Reporting time (optional)', '09:30 AM') || '';
    act(() => api.post(`/admin/exams/${e._id}/roll-numbers`, { prefix, startFrom, reportingTime }), (d: { assigned: number; overflow?: number; unallocated?: number }) => `Assigned ${d.assigned} roll number(s) and seats${d.overflow ? `; ${d.overflow} moved to another centre because the preferred city was full` : ''}${d.unallocated ? `; ${d.unallocated} got no seat (add centre capacity and assign again)` : ''}`);
  }
  if (!exams) return error ? <Alert>{error}</Alert> : <Spinner />;
  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="h1">Advertisements</h1>
        {can('exams') && (
          <Link to="/admin/exams/new" className="btn-primary">
            + New advertisement
          </Link>
        )}
      </div>
      <Alert>{error}</Alert>
      <Alert kind="success">{msg}</Alert>
      {exams.length === 0 ? (
        <Empty>No advertisements yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Advt. No.</th>
                <th>Title</th>
                <th>Apply window</th>
                <th>Applications</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((e) => (
                <tr key={e._id}>
                  <td className="font-mono text-xs">{e.advtNo}</td>
                  <td>
                    <div className="font-medium">{e.title}</div>
                    <div className="text-xs text-slate-500">{e.department}</div>
                  </td>
                  <td className="whitespace-nowrap text-xs">
                    {fmtDate(e.applyStart)} – {fmtDate(e.applyEnd)}
                  </td>
                  <td>
                    <Link className="link" to={`/admin/applications?exam=${e._id}`}>
                      {e.applications.confirmed} confirmed
                    </Link>
                    <div className="text-xs text-slate-500">{e.applications.total} total</div>
                  </td>
                  <td>
                    <Badge status={e.status} />
                    {e.callLetterReleased && <div className="mt-1 text-xs text-emerald-700">Call letters released</div>}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      <Link className="btn-secondary btn-sm" to={`/admin/exams/${e._id}`}>
                        {can('exams') ? 'Edit' : 'View'}
                      </Link>
                      <Link className="btn-secondary btn-sm" to={`/admin/exams/${e._id}/seating`}>
                        Seating
                      </Link>
                      {can('exams') && (
                        <Link className="btn-secondary btn-sm" to={`/admin/exams/${e._id}/results`}>
                          Results
                        </Link>
                      )}
                      {can('exams') && e.status !== 'published' && (
                        <button className="btn-success btn-sm" onClick={() => act(() => api.patch(`/admin/exams/${e._id}/status`, { status: 'published' }), 'Published')}>
                          Publish
                        </button>
                      )}
                      {can('exams') && e.status === 'published' && (
                        <button className="btn-secondary btn-sm" onClick={() => act(() => api.patch(`/admin/exams/${e._id}/status`, { status: 'closed' }), 'Closed')}>
                          Close
                        </button>
                      )}
                      {can('exams') && (
                        <button className="btn-secondary btn-sm" onClick={() => assignRolls(e)}>
                          Assign roll nos.
                        </button>
                      )}
                      <button
                        className="btn-secondary btn-sm"
                        onClick={() => {
                          const center = window.prompt('Bulk call-letter PDF. Exam centre (leave blank for all centres):', '');
                          if (center !== null) act(() => downloadFile(`/admin/exams/${e._id}/call-letters.pdf${center ? `?center=${encodeURIComponent(center)}` : ''}`, `call-letters-${e.advtNo.replace(/[^A-Za-z0-9]/g, '')}.pdf`).then(() => ({ data: {} })), 'Call letters downloaded');
                        }}
                      >
                        ⬇ Call letters PDF
                      </button>
                      {can('exams') && (
                        <button className="btn-secondary btn-sm" onClick={() => act(() => api.patch(`/admin/exams/${e._id}/status`, { callLetterReleased: !e.callLetterReleased }), e.callLetterReleased ? 'Call letters withdrawn' : 'Call letters released')}>
                          {e.callLetterReleased ? 'Withdraw call letters' : 'Release call letters'}
                        </button>
                      )}
                      {can('exams') && e.applications.total === 0 && (
                        <button className="btn-danger btn-sm" onClick={() => window.confirm('Delete this advertisement?') && act(() => api.delete(`/admin/exams/${e._id}`), 'Deleted')}>
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
