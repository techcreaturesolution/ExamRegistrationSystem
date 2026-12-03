import { useEffect, useState } from 'react';
import { Alert } from './ui';
import { api, errorMessage } from '../lib/api';
import { fmtDate } from '../lib/format';

interface Options {
  open: boolean;
  start?: string;
  end?: string;
  options: { city: string; seatsLeft: number | null }[];
}

/** Candidate-facing centre-change window for one application. */
export default function CentreChange({ appId, current, examCenter, overflow, onChanged }: { appId: string; current?: string; examCenter?: string; overflow?: boolean; onChanged: () => unknown }) {
  const [opts, setOpts] = useState<Options | null>(null);
  const [city, setCity] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () =>
    api
      .get<Options>(`/applications/${appId}/center-options`)
      .then((r) => setOpts(r.data))
      .catch((e) => setError(errorMessage(e)));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId]);
  if (!opts) return error ? <Alert>{error}</Alert> : null;
  async function change() {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const r = await api.post(`/applications/${appId}/center`, { city });
      setMsg(`Centre changed to ${r.data.application?.examCenter || city}.`);
      setCity('');
      await load();
      await onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card space-y-2">
      <div className="h2">Exam centre</div>
      <div className="text-sm">
        Preferred city: <b>{current || '—'}</b>
        {examCenter && (
          <>
            {' '}· Allotted: <b>{examCenter}</b>
          </>
        )}
      </div>
      {overflow && <Alert kind="warn">Your preferred city was full, so you were allotted a seat at another centre. You may ask for your preferred city again if seats free up.</Alert>}
      <div className="text-sm text-slate-600">
        Centre change window: {fmtDate(opts.start)} to {fmtDate(opts.end)} {opts.open ? '(open)' : '(closed)'}
      </div>
      {opts.open && (
        <div className="flex flex-wrap items-end gap-2">
          <select className="input w-64" value={city} onChange={(e) => setCity(e.target.value)} aria-label="New centre city">
            <option value="">Choose a new centre city</option>
            {opts.options.map((o) => (
              <option key={o.city} value={o.city} disabled={o.seatsLeft === 0 || (o.city === current && !overflow)}>
                {o.city}
                {o.seatsLeft !== null ? ` (${o.seatsLeft} seats left)` : ''}
              </option>
            ))}
          </select>
          <button className="btn-primary" disabled={!city || busy} onClick={change}>
            Change centre
          </button>
        </div>
      )}
      <Alert>{error}</Alert>
      <Alert kind="success">{msg}</Alert>
    </div>
  );
}
