import { useT } from '../lib/i18n';
import { useState, type FormEvent, type ChangeEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Captcha, emptyCaptcha } from '../components/Captcha';
import { Alert, Field } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import type { OtpIssued } from '../lib/types';

export function ForgotPassword() {
  const t = useT();
  const nav = useNavigate();
  const [f, setF] = useState({ login: '', dob: '', otp: '', newPassword: '', confirm: '' });
  const [otp, setOtp] = useState<OtpIssued | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cap, setCap] = useState(emptyCaptcha);
  const [capKey, setCapKey] = useState(0);
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const sendOtp = () =>
    run(async () => {
      try {
        const r = await api.post('/auth/forgot-password', { login: f.login, dob: f.dob || undefined, ...cap });
        setOtp(r.data.otp);
      } finally {
        setCapKey((k) => k + 1);
      }
    });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!otp) return sendOtp();
    if (f.newPassword !== f.confirm) return setError('Passwords do not match');
    run(async () => {
      await api.post('/auth/reset-password', { login: f.login, otp: f.otp, newPassword: f.newPassword });
      nav('/login', { state: { message: 'Password changed. Log in with your new password.' } });
    });
  }

  return (
    <form onSubmit={submit} className="card mx-auto max-w-md space-y-4">
      <h1 className="h1">Forgot password</h1>
      <Alert>{error && t(error)}</Alert>
      <Field label="OTR number / email / mobile" required>
        <input className="input" value={f.login} onChange={set('login')} disabled={Boolean(otp)} required />
      </Field>
      <Field label="Date of birth" required hint="As given at registration">
        <input className="input" type="date" value={f.dob} onChange={set('dob')} disabled={Boolean(otp)} required />
      </Field>
      {otp && (
        <>
          <Alert kind="success">OTP sent to your registered {otp.channel === 'sms' ? 'mobile' : 'email'} {otp.sentTo}.</Alert>
          {otp.devCode && <Alert kind="info">Demo mode, no {otp.channel === 'sms' ? 'SMS' : 'email'} provider configured: OTP is {otp.devCode}</Alert>}
          <Field label="OTP" required>
            <input className="input font-mono tracking-widest" value={f.otp} onChange={(e) => setF({ ...f, otp: e.target.value.replace(/\D/g, '').slice(0, 6) })} inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required />
          </Field>
          <Field label="New password" required hint="Min 8 characters with a letter and a digit">
            <input className="input" type="password" value={f.newPassword} onChange={set('newPassword')} minLength={8} autoComplete="new-password" required />
          </Field>
          <Field label="Confirm new password" required>
            <input className="input" type="password" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required />
          </Field>
        </>
      )}
      {!otp && <Captcha value={cap} onChange={setCap} reloadKey={capKey} />}
      <button className="btn-primary w-full" disabled={busy}>
        {otp ? 'Reset password' : 'Send OTP'}
      </button>
      {otp && (
        <button type="button" className="link text-sm" onClick={() => setOtp(null)} disabled={busy}>
          Resend OTP
        </button>
      )}
    </form>
  );
}

export function ResetPassword() {
  return <Navigate to="/forgot-password" replace />;
}
