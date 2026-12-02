import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Field } from '../components/ui.jsx';
import { api, errorMessage } from '../lib/api.js';

export function ForgotPassword() {
  const [f, setF] = useState({ email: '', dob: '' });
  const [msg, setMsg] = useState('');
  const [devToken, setDevToken] = useState('');
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      const r = await api.post('/auth/forgot-password', f);
      setMsg('If the details match an account, a reset link has been sent to the email address.');
      setDevToken(r.data.devResetToken || '');
    } catch (err) {
      setError(errorMessage(err));
    }
  }
  return (
    <form onSubmit={submit} className="card mx-auto max-w-md space-y-4">
      <h1 className="h1">Forgot password</h1>
      <Alert>{error}</Alert>
      <Alert kind="success">{msg}</Alert>
      {devToken && (
        <Alert kind="info">
          Email is not configured (dev mode).{' '}
          <Link className="link" to={`/reset-password?token=${devToken}`}>
            Open reset link
          </Link>
        </Alert>
      )}
      <Field label="Registered email" required>
        <input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
      </Field>
      <Field label="Date of birth" required>
        <input className="input" type="date" value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} required />
      </Field>
      <button className="btn-primary w-full">Send reset link</button>
    </form>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try {
      await api.post('/auth/reset-password', { token: params.get('token') || '', newPassword: pw });
      nav('/login');
    } catch (err) {
      setError(errorMessage(err));
    }
  }
  return (
    <form onSubmit={submit} className="card mx-auto max-w-md space-y-4">
      <h1 className="h1">Set a new password</h1>
      <Alert>{error}</Alert>
      <Field label="New password" required hint="Min 8 characters with a letter and a digit">
        <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} required />
      </Field>
      <button className="btn-primary w-full">Reset password</button>
    </form>
  );
}
