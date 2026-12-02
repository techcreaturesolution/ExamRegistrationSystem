import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Empty, Spinner, Stat } from '../../components/ui';
import { api, downloadFile, errorMessage } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import type { Center } from '../../lib/types';

interface Seating {
  exam: { _id: string; advtNo: string; title: string; examCenters: string[]; callLetterReleased: boolean; centerChangeStart?: string; centerChangeEnd?: string };
  centres: (Center & { used: number; allocated: number; overflow: number; serving: boolean })[];
  demand: { city: string; preferred: number; seats: number }[];
  awaiting: number;
}

/** Seat usage per centre for one advertisement, plus exam-day files for each centre. */
export default function Seating() {
  const { id } = useParams();
  const [d, setD] = useState<Seating | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get<Seating>(`/admin/exams/${id}/seating`)
      .then((r) => setD(r.data))
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  if (!d) return error ? <Alert>{error}</Alert> : <Spinner />;
  const slug = d.exam.advtNo.replace(/[^A-Za-z0-9]/g, '');
  const dl = (path: string, name: string) => downloadFile(path, name).catch((e) => setError(errorMessage(e)));
  const seats = d.centres.filter((c) => c.serving && c.active).reduce((s, c) => s + c.capacity, 0);
  const used = d.centres.reduce((s, c) => s + c.used, 0);
  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="h1">
            Seating · {d.exam.advtNo} {d.exam.title}
          </h1>
          <Link className="btn-secondary btn-sm" to="/admin/exams">
            ← Advertisements
          </Link>
        </div>
        <Alert>{error}</Alert>
        <div className="grid gap-3 md:grid-cols-4">
          <Stat label="Seats at serving centres" value={seats} />
          <Stat label="Seats allotted" value={used} />
          <Stat label="Overflowed" value={d.centres.reduce((s, c) => s + c.overflow, 0)} tone="text-amber-700" />
          <Stat label="Verified, awaiting a seat" value={d.awaiting} hint="Assign roll numbers on the Advertisements page" tone={d.awaiting ? 'text-rose-700' : 'text-slate-900'} />
        </div>
        <div className="text-sm text-slate-600">
          Centre change window: {d.exam.centerChangeStart ? `${fmtDate(d.exam.centerChangeStart)} to ${fmtDate(d.exam.centerChangeEnd)}` : 'not set'} · Hall tickets {d.exam.callLetterReleased ? 'released' : 'not released'}
        </div>
      </div>
      <div className="card space-y-2">
        <div className="h2">Demand by city</div>
        <table className="table">
          <thead>
            <tr>
              <th>City</th>
              <th>Candidates preferring it</th>
              <th>Seats</th>
            </tr>
          </thead>
          <tbody>
            {d.demand.map((x) => (
              <tr key={x.city} className={x.preferred > x.seats ? 'bg-amber-50' : ''}>
                <td>{x.city}</td>
                <td>{x.preferred}</td>
                <td>{x.seats || <span className="text-rose-700">No centre in master</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card space-y-2">
        <div className="h2">Centres and exam-day files</div>
        {d.centres.length === 0 ? (
          <Empty>No centres in the master for this advertisement's cities. Add them under Centres.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Centre</th>
                <th>City / district</th>
                <th>Allotted / capacity</th>
                <th>Overflow in</th>
                <th>Files</th>
              </tr>
            </thead>
            <tbody>
              {d.centres.map((c) => (
                <tr key={c._id}>
                  <td>
                    <span className="font-mono text-xs">{c.code}</span> {c.name}
                    {!c.active && <span className="ml-1 text-xs text-rose-700">(inactive)</span>}
                  </td>
                  <td>
                    {c.city}, {c.district}
                  </td>
                  <td>
                    {c.used} / {c.capacity}
                    <div className="mt-1 h-1.5 w-28 rounded bg-slate-200">
                      <div className={`h-1.5 rounded ${c.used >= c.capacity ? 'bg-rose-600' : 'bg-emerald-600'}`} style={{ width: `${Math.min(100, c.capacity ? (100 * c.used) / c.capacity : 0)}%` }} />
                    </div>
                  </td>
                  <td>{c.overflow}</td>
                  <td className="flex flex-wrap gap-1">
                    <button className="btn-secondary btn-sm" disabled={!c.allocated} onClick={() => dl(`/admin/exams/${id}/attendance.pdf?centre=${c._id}`, `attendance-${slug}-${c.code}.pdf`)}>
                      ⬇ Attendance sheet
                    </button>
                    <button className="btn-secondary btn-sm" disabled={!c.allocated} onClick={() => dl(`/admin/exams/${id}/seating.csv?centre=${c._id}`, `seating-${slug}-${c.code}.csv`)}>
                      ⬇ Seating CSV
                    </button>
                    <button className="btn-secondary btn-sm" disabled={!c.allocated} onClick={() => dl(`/admin/exams/${id}/call-letters.pdf?centre=${c._id}`, `hall-tickets-${slug}-${c.code}.pdf`)}>
                      ⬇ Hall tickets
                    </button>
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
