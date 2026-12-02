import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Alert, Field } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ login: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const u = await login(form.login, form.password);
      nav(u.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="card mx-auto max-w-md space-y-4">
      <h1 className="h1">Login</h1>
      <Alert kind="success">{location.state?.message}</Alert>
      <Alert>{error}</Alert>
      <Field label="OTR number / Email / Mobile" required>
        <input className="input" value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} autoComplete="username" required />
      </Field>
      <Field label="Password" required>
        <input className="input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" required />
      </Field>
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? 'Signing in…' : 'Login'}
      </button>
      <div className="flex justify-between text-sm">
        <Link to="/forgot-password" className="link">
          Forgot password?
        </Link>
        <Link to="/register" className="link">
          New One Time Registration
        </Link>
      </div>
    </form>
  );
}
