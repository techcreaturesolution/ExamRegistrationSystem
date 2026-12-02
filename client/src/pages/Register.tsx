import { useT } from '../lib/i18n';
import { useState, type FormEvent, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Captcha, emptyCaptcha } from '../components/Captcha';
import { Alert, Field } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useMeta } from '../lib/meta';
import type { OtpIssued, User } from '../lib/types';

export default function Register() {
  const t = useT();
  const { startSession } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ firstName: '', middleName: '', surname: '', email: '', mobile: '', dob: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState<OtpIssued[] | null>(null);
  const [codes, setCodes] = useState({ sms: '', email: '' });
  const meta = useMeta();
  const [cap, setCap] = useState(emptyCaptcha);
  const [capKey, setCapKey] = useState(0);
  const channels = meta?.features?.otpChannels || [];
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setF({ ...f, [k]: e.target.value });
    if ((k === 'mobile' || k === 'email') && otp) setOtp(null);
  };

  async function sendOtp() {
    setBusy(true);
    setError('');
    try {
      const r = await api.post('/auth/register/send-otp', { email: f.email, mobile: f.mobile, ...cap });
      setOtp(r.data.otp);
      setCodes({ sms: '', email: '' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCapKey((k) => k + 1);
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.password !== f.confirm) return setError('Passwords do not match');
    if (channels.length && !otp) return sendOtp();
    setBusy(true);
    setError('');
    try {
      const { confirm: _c, ...body } = f;
      const r = await api.post('/auth/register', { ...body, mobileOtp: codes.sms || undefined, emailOtp: codes.email || undefined, ...cap });
      startSession(r.data);
      setDone(r.data.user);
    } catch (err) {
      setError(errorMessage(err));
      setCapKey((k) => k + 1);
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
      <Alert>{error && t(error)}</Alert>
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
      {otp && (
        <div className="space-y-3 rounded-lg border border-brand-200 bg-brand-50 p-4">
          <div className="text-sm font-medium">Enter the OTP{otp.length > 1 ? 's' : ''} sent to verify your contact details</div>
          <div className="grid gap-4 md:grid-cols-2">
            {otp.map((o) => (
              <Field key={o.channel} label={o.channel === 'sms' ? `Mobile OTP (sent to ${o.sentTo})` : `Email OTP (sent to ${o.sentTo})`} required hint={o.devCode ? `Demo mode, no ${o.channel === 'sms' ? 'SMS' : 'email'} provider configured: OTP is ${o.devCode}` : undefined}>
                <input className="input font-mono tracking-widest" value={codes[o.channel]} onChange={(e) => setCodes({ ...codes, [o.channel]: e.target.value.replace(/\D/g, '').slice(0, 6) })} inputMode="numeric" maxLength={6} pattern="[0-9]{6}" autoComplete="one-time-code" required />
              </Field>
            ))}
          </div>
          <button type="button" className="link text-sm" onClick={() => setOtp(null)} disabled={busy}>
            Resend OTP
          </button>
        </div>
      )}
      {(!otp || !channels.length) && <Captcha value={cap} onChange={setCap} reloadKey={capKey} />}
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={busy}>
          {busy ? 'Please wait…' : channels.length && !otp ? 'Send OTP' : 'Verify & register'}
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
