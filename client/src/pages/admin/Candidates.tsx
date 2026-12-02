import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Empty, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import type { CandidateList } from '../../lib/types';

export default function Candidates() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState({ q: '', page: 1 });
  const [data, setData] = useState<CandidateList | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get('/admin/candidates', { params: query })
      .then((r) => setData(r.data))
      .catch((e) => setError(errorMessage(e)));
  }, [query]);
  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Registered candidates</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQuery({ q, page: 1 });
          }}
        >
          <input className="input w-72" placeholder="Search name, email, mobile, OTR no." value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
      </div>
      <Alert>{error}</Alert>
      {!data ? (
        <Spinner />
      ) : data.candidates.length === 0 ? (
        <Empty>No candidates found.</Empty>
      ) : (
        <>
          <table className="table">
            <thead>
              <tr>
                <th>OTR No.</th>
                <th>Name</th>
                <th>Contact</th>
                <th>DOB</th>
                <th>Profile</th>
                <th>Registered</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.candidates.map((c) => (
                <tr key={c.id}>
                  <td className="font-mono text-xs">{c.registrationNo}</td>
                  <td>
                    {c.name}
                    {c.status === 'disabled' && <span className="ml-1 text-xs text-rose-600">(disabled)</span>}
                  </td>
                  <td className="text-xs">
                    {c.email}
                    <div>{c.mobile}</div>
                  </td>
                  <td>{fmtDate(c.dob)}</td>
                  <td>{c.profileComplete ? <Badge status="verified" label="Complete" /> : <Badge status="draft" label="Incomplete" />}</td>
                  <td>{fmtDate(c.createdAt)}</td>
                  <td>
                    <Link className="btn-secondary btn-sm" to={`/admin/candidates/${c.id}`}>
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between text-sm">
            <span>{data.total} candidate(s)</span>
            <div className="flex gap-2">
              <button className="btn-secondary btn-sm" disabled={data.page <= 1} onClick={() => setQuery({ ...query, page: data.page - 1 })}>
                Previous
              </button>
              <button className="btn-secondary btn-sm" disabled={data.page * data.limit >= data.total} onClick={() => setQuery({ ...query, page: data.page + 1 })}>
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
