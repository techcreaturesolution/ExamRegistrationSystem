import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Empty, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { fmtDate, inr } from '../../lib/format';
import type { Application } from '../../lib/types';

export default function Applications() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get('/applications')
      .then((r) => setApps(r.data.applications))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  if (error) return <Alert>{error}</Alert>;
  if (!apps) return <Spinner />;
  return (
    <div className="card">
      <h1 className="h1 mb-4">My applications</h1>
      {apps.length === 0 ? (
        <Empty>
          No applications yet.{' '}
          <Link to="/" className="link">
            See open advertisements
          </Link>
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Advertisement</th>
                <th>Application No.</th>
                <th>Confirmation No.</th>
                <th>Fee</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a._id}>
                  <td>
                    <div className="font-medium">{a.exam?.title}</div>
                    <div className="text-xs text-slate-500">
                      {a.exam?.advtNo} · Last date {fmtDate(a.exam?.applyEnd)}
                    </div>
                  </td>
                  <td className="font-mono text-xs">{a.applicationNo}</td>
                  <td className="font-mono text-xs">{a.confirmationNo || '—'}</td>
                  <td>
                    {inr(a.feeAmount)} {a.status !== 'draft' && <Badge status={a.feeStatus} />}
                  </td>
                  <td>
                    <Badge status={a.status} />
                  </td>
                  <td>
                    <Link to={`/applications/${a._id}`} className="btn-secondary btn-sm">
                      Open
                    </Link>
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
