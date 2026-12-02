import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useCan } from '../lib/auth';
import { fmtDateTime } from '../lib/format';
import type { AuditEntry } from '../lib/types';

const fmtChange = (v: unknown): string => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export function ChangeList({ changes }: { changes?: AuditEntry['changes'] }) {
  if (!changes || typeof changes !== 'object') return null;
  const rows = Object.entries(changes as Record<string, unknown>);
  if (!rows.length) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
      {rows.map(([k, v]) => (
        <li key={k}>
          <b>{k}</b>:{' '}
          {v && typeof v === 'object' && 'to' in (v as object) ? (
            <>
              {fmtChange((v as { from: unknown }).from)} → {fmtChange((v as { to: unknown }).to)}
            </>
          ) : (
            fmtChange(v)
          )}
        </li>
      ))}
    </ul>
  );
}

/** Staff actions recorded against one record (super admins only). */
export default function AuditTrail({ entityId, reloadKey }: { entityId: string; reloadKey?: unknown }) {
  const can = useCan();
  const [logs, setLogs] = useState<AuditEntry[] | null>(null);
  useEffect(() => {
    if (!can('audit')) return;
    api
      .get<{ logs: AuditEntry[] }>('/admin/audit', { params: { entityId, limit: 50 } })
      .then((r) => setLogs(r.data.logs))
      .catch(() => setLogs([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityId, reloadKey]);
  if (!can('audit') || !logs) return null;
  return (
    <div className="card">
      <div className="h2">History</div>
      {logs.length === 0 ? (
        <div className="text-sm text-slate-500">No staff actions recorded yet.</div>
      ) : (
        <ol className="space-y-2 text-sm">
          {logs.map((l) => (
            <li key={l._id} className="border-l-2 border-slate-200 pl-3">
              <div>
                <b>{l.action}</b> {l.summary && <span className="text-slate-600">· {l.summary}</span>}
              </div>
              <div className="text-xs text-slate-500">
                {fmtDateTime(l.createdAt)} · {l.actorName || 'system'} ({l.actorRole})
              </div>
              <ChangeList changes={l.changes} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
