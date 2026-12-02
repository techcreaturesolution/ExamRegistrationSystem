import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Field } from '../components/ui.jsx';
import { api, errorMessage } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';

export default function Register() {
  const { startSession } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ firstName: '', middleName: '', surname: '', email: '', mobile: '', dob: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (f.password !== f.confirm) return setError('Passwords do not match');
    setBusy(true);
    setError('');
    try {
      const { confirm: _c, ...body } = f;
      const r = await api.post('/auth/register', body);
      startSession(r.data);
      setDone(r.data.user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="card mx-auto max-w-lg space-y-3 text-center">
        <h1 className="h1">Registration successful</h1>
        <p className="text-sm text-slate-600">Your One Time Registration number is</p>
        <div className="font-mono text-3xl font-bold text-brand-700">{done.registrationNo}</div>
        <p className="text-sm text-slate-600">Note it down. You can log in with this number, your email or your mobile number.</p>
        <button className="btn-primary" onClick={() => nav('/profile')}>
          Continue to complete profile
        </button>
      </div>
    );

  return (
    <form onSubmit={submit} className="card mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="h1">One Time Registration (OTR)</h1>
        <p className="text-sm text-slate-600">Enter your name exactly as printed on your SSC (10th) marksheet.</p>
      </div>
      <Alert>{error}</Alert>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="First name" required>
          <input className="input" value={f.firstName} onChange={set('firstName')} required />
        </Field>
        <Field label="Father's / husband's name">
          <input className="input" value={f.middleName} onChange={set('middleName')} />
        </Field>
        <Field label="Surname" required>
          <input className="input" value={f.surname} onChange={set('surname')} required />
        </Field>
        <Field label="Date of birth" required>
          <input className="input" type="date" value={f.dob} onChange={set('dob')} max={new Date().toISOString().slice(0, 10)} required />
        </Field>
        <Field label="Mobile number" required>
          <input className="input" value={f.mobile} onChange={set('mobile')} inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} title="10-digit mobile number" required />
        </Field>
        <Field label="Email" required>
          <input className="input" type="email" value={f.email} onChange={set('email')} required />
        </Field>
        <Field label="Password" required hint="Min 8 characters with a letter and a digit">
          <input className="input" type="password" value={f.password} onChange={set('password')} minLength={8} autoComplete="new-password" required />
        </Field>
        <Field label="Confirm password" required>
          <input className="input" type="password" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={busy}>
          {busy ? 'Registering…' : 'Register'}
        </button>
        <span className="text-sm text-slate-500">
          Already registered?{' '}
          <Link to="/login" className="link">
            Login
          </Link>
        </span>
      </div>
    </form>
  );
}
