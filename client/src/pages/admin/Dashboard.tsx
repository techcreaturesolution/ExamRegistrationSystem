import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Empty, Spinner, Stat } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { inr } from '../../lib/format';
import type { AdminStats } from '../../lib/types';

export default function Dashboard() {
  const [s, setS] = useState<AdminStats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get('/admin/stats')
      .then((r) => setS(r.data))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  if (error) return <Alert>{error}</Alert>;
  if (!s) return <Spinner />;
  const a = s.applications;
  return (
    <div className="space-y-6">
      <h1 className="h1">Admin dashboard</h1>
      <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Registered candidates" value={s.candidates} />
        <Stat label="Advertisements" value={s.exams} />
        <Stat label="Not confirmed" value={a.draft || 0} tone="text-amber-600" />
        <Stat label="Confirmed" value={a.confirmed || 0} tone="text-sky-700" />
        <Stat label="Verified" value={a.verified || 0} tone="text-emerald-600" />
        <Stat label="Rejected" value={a.rejected || 0} tone="text-rose-600" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Stat label="Fee received" value={inr(s.fees.paid?.amount)} hint={`${s.fees.paid?.count || 0} applications`} tone="text-emerald-600" />
        <Stat label="Fee pending" value={inr(s.fees.pending?.amount)} hint={`${s.fees.pending?.count || 0} applications`} tone="text-amber-600" />
        <Stat label="Fee exempted" value={s.fees.not_required?.count || 0} hint="applications" />
      </div>
      <div className="card">
        <div className="h2 mb-3">Applications per advertisement</div>
        {s.perExam.length === 0 ? (
          <Empty>No applications yet.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Advertisement</th>
                <th>Status</th>
                <th>Not confirmed</th>
                <th>Confirmed</th>
                <th>Verified</th>
                <th>Rejected</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {s.perExam.map((x) => (
                <tr key={x.examId}>
                  <td>
                    <div className="font-medium">{x.title}</div>
                    <div className="font-mono text-xs text-slate-500">{x.advtNo}</div>
                  </td>
                  <td>
                    <Badge status={x.status} />
                  </td>
                  <td>{x.counts.draft || 0}</td>
                  <td>{x.counts.confirmed || 0}</td>
                  <td>{x.counts.verified || 0}</td>
                  <td>{x.counts.rejected || 0}</td>
                  <td>
                    <Link className="link text-sm" to={`/admin/applications?exam=${x.examId}`}>
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
