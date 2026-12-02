import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Captcha, emptyCaptcha } from '../components/Captcha';
import { Alert, Field } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useT } from '../lib/i18n';

type Kind = 'registration' | 'confirmation' | 'roll';
const KINDS: [Kind, string][] = [
  ['registration', 'OTR (registration) number'],
  ['confirmation', 'Confirmation number'],
  ['roll', 'Roll number'],
];

export default function Recover() {
  const t = useT();
  const [f, setF] = useState({ type: 'registration' as Kind, contact: '', dob: '', advtNo: '' });
  const [cap, setCap] = useState(emptyCaptcha);
  const [capKey, setCapKey] = useState(0);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ sentTo: string[]; demoValue?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setDone(null);
    try {
      setDone((await api.post('/public/recover', { ...f, ...cap })).data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCapKey((k) => k + 1);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="card mx-auto max-w-lg space-y-4">
      <h1 className="h1">{t('Find a lost number')}</h1>
      <p className="text-sm text-slate-600">The number is sent to the mobile and email you registered with.</p>
      <Alert>{error && t(error)}</Alert>
      {done && (
        <Alert kind="success">
          Sent to {done.sentTo.join(' and ')}.
          {done.demoValue && (
            <>
              {' '}
              Demo mode, no SMS/email provider configured: <b>{done.demoValue}</b>
            </>
          )}
        </Alert>
      )}
      <fieldset>
        <legend className="label">{t('What did you lose?')}</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {KINDS.map(([k, label]) => (
            <label key={k} className="flex items-center gap-2">
              <input type="radio" name="type" checked={f.type === k} onChange={() => setF({ ...f, type: k })} />
              {t(label)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t('Registered mobile or email')} required>
        <input className="input" value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} required />
      </Field>
      <Field label={t('Date of birth')} required>
        <input className="input" type="date" value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} required />
      </Field>
      {f.type !== 'registration' && (
        <Field label={t('Advertisement number')} required hint="e.g. GSSSB/202627/101">
          <input className="input" value={f.advtNo} onChange={(e) => setF({ ...f, advtNo: e.target.value })} required />
        </Field>
      )}
      <Captcha value={cap} onChange={setCap} reloadKey={capKey} />
      <button className="btn-primary w-full" disabled={busy}>
        {t('Send to my mobile / email')}
      </button>
      <div className="text-center text-sm">
        <Link to="/login" className="link">
          {t('Login')}
        </Link>
      </div>
    </form>
  );
}
