import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Empty, Spinner } from '../../components/ui';
import { api, downloadFile, errorMessage } from '../../lib/api';
import { CATEGORY_LABELS, fmtDate, inr } from '../../lib/format';
import type { AdminApplicationList, Exam } from '../../lib/types';

export default function Applications() {
  const [params, setParams] = useSearchParams();
  const [exams, setExams] = useState<Exam[]>([]);
  const [data, setData] = useState<AdminApplicationList | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState(params.get('q') || '');
  const query = params.toString();
  useEffect(() => {
    api.get('/admin/exams').then((r) => setExams(r.data.exams));
  }, []);
  useEffect(() => {
    api
      .get(`/admin/applications?${query}`)
      .then((r) => setData(r.data))
      .catch((e) => setError(errorMessage(e)));
  }, [query]);
  const setP = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next);
  };
  const page = Number(params.get('page') || 1);
  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Applications</h1>
        <button className="btn-secondary" onClick={() => downloadFile(`/admin/applications.csv?${query}`, 'applications.csv').catch((e) => setError(errorMessage(e)))}>
          Export CSV
        </button>
      </div>
      <div className="grid gap-2 md:grid-cols-6">
        <select className="input md:col-span-2" value={params.get('exam') || ''} onChange={(e) => setP('exam', e.target.value)}>
          <option value="">All advertisements</option>
          {exams.map((e) => (
            <option key={e._id} value={e._id}>
              {e.advtNo} – {e.title}
            </option>
          ))}
        </select>
        <select className="input" value={params.get('status') || ''} onChange={(e) => setP('status', e.target.value)}>
          <option value="">Submitted (all)</option>
          <option value="confirmed">Confirmed</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
          <option value="draft">Not confirmed</option>
          <option value="all">Everything</option>
        </select>
        <select className="input" value={params.get('feeStatus') || ''} onChange={(e) => setP('feeStatus', e.target.value)}>
          <option value="">Any fee status</option>
          <option value="pending">Fee pending</option>
          <option value="paid">Fee paid</option>
          <option value="not_required">No fee</option>
        </select>
        <select className="input" value={params.get('category') || ''} onChange={(e) => setP('category', e.target.value)}>
          <option value="">Any category</option>
          {Object.entries(CATEGORY_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setP('q', q);
          }}
        >
          <input className="input" placeholder="Search name / no. / mobile" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
      </div>
      <Alert>{error}</Alert>
      {!data ? (
        <Spinner />
      ) : data.applications.length === 0 ? (
        <Empty>No applications match.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Application / Confirmation</th>
                  <th>Candidate</th>
                  <th>Advt.</th>
                  <th>Category</th>
                  <th>Fee</th>
                  <th>Status</th>
                  <th>Roll No.</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.applications.map((a) => (
                  <tr key={a._id}>
                    <td className="font-mono text-xs">
                      {a.applicationNo}
                      <div className="text-slate-500">{a.confirmationNo || '—'}</div>
                    </td>
                    <td>
                      <div className="font-medium">{a.snapshot?.user?.name || a.user?.name}</div>
                      <div className="text-xs text-slate-500">
                        {a.user?.registrationNo} · {a.user?.mobile}
                      </div>
                    </td>
                    <td className="font-mono text-xs">{a.exam?.advtNo}</td>
                    <td>{a.category}</td>
                    <td>
                      {inr(a.feeAmount)}
                      <div>{a.status !== 'draft' && <Badge status={a.feeStatus} />}</div>
                    </td>
                    <td>
                      <Badge status={a.status} />
                      <div className="text-xs text-slate-500">{fmtDate(a.confirmedAt || a.createdAt)}</div>
                    </td>
                    <td className="font-mono text-xs">{a.rollNo || '—'}</td>
                    <td>
                      <Link className="btn-secondary btn-sm" to={`/admin/applications/${a._id}`}>
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span>
              {data.total} application(s) · page {data.page} of {Math.max(1, Math.ceil(data.total / data.limit))}
            </span>
            <div className="flex gap-2">
              <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setP('page', String(page - 1))}>
                Previous
              </button>
              <button className="btn-secondary btn-sm" disabled={page * data.limit >= data.total} onClick={() => setP('page', String(page + 1))}>
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
