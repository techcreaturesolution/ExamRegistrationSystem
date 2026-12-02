import { useEffect, useState } from 'react';
import { ChangeList } from '../../components/AuditTrail';
import { Alert, Empty, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { fmtDateTime } from '../../lib/format';
import type { AuditEntry } from '../../lib/types';

interface AuditPage {
  total: number;
  page: number;
  limit: number;
  logs: AuditEntry[];
}
const ENTITIES = ['', 'exam', 'application', 'payment', 'fees', 'user'];
const LINKS: Record<string, string> = { exam: '/admin/exams/', application: '/admin/applications/' };

export default function Audit() {
  const [form, setForm] = useState({ entity: '', action: '', q: '' });
  const [query, setQuery] = useState({ ...form, page: 1 });
  const [data, setData] = useState<AuditPage | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get<AuditPage>('/admin/audit', { params: query })
      .then((r) => setData(r.data))
      .catch((e) => setError(errorMessage(e)));
  }, [query]);
  return (
    <div className="card space-y-4">
      <h1 className="h1">Audit log</h1>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery({ ...form, page: 1 });
        }}
      >
        <select className="input w-40" value={form.entity} onChange={(e) => setForm({ ...form, entity: e.target.value })} aria-label="Record type">
          {ENTITIES.map((x) => (
            <option key={x} value={x}>
              {x || 'All records'}
            </option>
          ))}
        </select>
        <input className="input w-48" placeholder="Action, e.g. fee." value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} />
        <input className="input w-64" placeholder="Search summary (app no., email…)" value={form.q} onChange={(e) => setForm({ ...form, q: e.target.value })} />
        <button className="btn-secondary">Filter</button>
      </form>
      <Alert>{error}</Alert>
      {!data ? (
        <Spinner />
      ) : data.logs.length === 0 ? (
        <Empty>No matching staff actions.</Empty>
      ) : (
        <>
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Action</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {data.logs.map((l) => (
                <tr key={l._id}>
                  <td className="whitespace-nowrap text-xs">{fmtDateTime(l.createdAt)}</td>
                  <td className="text-xs">
                    {l.actorName || 'system'}
                    <div className="text-slate-500">
                      {l.actorRole} · {l.ip}
                    </div>
                  </td>
                  <td className="font-mono text-xs">{l.action}</td>
                  <td className="text-sm">
                    {LINKS[l.entity] && l.entityId ? (
                      <a className="link" href={`${LINKS[l.entity]}${l.entityId}`}>
                        {l.summary || l.entityId}
                      </a>
                    ) : (
                      l.summary
                    )}
                    <ChangeList changes={l.changes} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between text-sm">
            <span>{data.total} action(s)</span>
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
