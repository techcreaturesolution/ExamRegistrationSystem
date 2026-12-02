import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Alert, Field } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useT } from '../lib/i18n';
import { Captcha, emptyCaptcha } from '../components/Captcha';

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ login: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cap, setCap] = useState(emptyCaptcha);
  const [capKey, setCapKey] = useState(0);
  const t = useT();
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const u = await login(form.login, form.password, { ...cap });
      nav(u.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(errorMessage(err));
      setCapKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="card mx-auto max-w-md space-y-4">
      <h1 className="h1">{t('Login')}</h1>
      <Alert kind="success">{location.state?.message}</Alert>
      <Alert>{error && t(error)}</Alert>
      <Field label={t('OTR number / Email / Mobile')} required>
        <input className="input" value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} autoComplete="username" required />
      </Field>
      <Field label={t('Password')} required>
        <input className="input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" required />
      </Field>
      <Captcha value={cap} onChange={setCap} reloadKey={capKey} />
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? t('Signing in…') : t('Login')}
      </button>
      <div className="flex justify-between text-sm">
        <Link to="/forgot-password" className="link">
          {t('Forgot password?')}
        </Link>
        <Link to="/register" className="link">
          {t('New One Time Registration')}
        </Link>
      </div>
      <Link to="/recover" className="link block text-center text-sm">
        {t('Forgot OTR / confirmation / roll number?')}
      </Link>
    </form>
  );
}
