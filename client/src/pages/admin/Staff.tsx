import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Badge, Field, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fmtDateTime } from '../../lib/format';
import { STAFF_ROLE_LABELS, type StaffRole, type User } from '../../lib/types';

type StaffUser = User & { lastLoginAt?: string };
const ROLES = Object.keys(STAFF_ROLE_LABELS) as StaffRole[];
const ROLE_HINT: Record<StaffRole, string> = { super: 'Everything, including staff and the audit log', verifier: 'Verify or reject applications', accounts: 'Fees, payments, refunds, bank import and fee reports' };
const blank = { name: '', email: '', mobile: '', staffRole: 'verifier' as StaffRole, password: '' };

export default function Staff() {
  const { user: me } = useAuth();
  const [staff, setStaff] = useState<StaffUser[] | null>(null);
  const [f, setF] = useState(blank);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = () =>
    api
      .get<{ staff: StaffUser[] }>('/admin/staff')
      .then((r) => setStaff(r.data.staff))
      .catch((e) => setError(errorMessage(e)));
  useEffect(() => {
    load();
  }, []);
  async function act(fn: () => Promise<unknown>, ok: string) {
    setError('');
    setMsg('');
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  function create(e: FormEvent) {
    e.preventDefault();
    act(async () => {
      await api.post('/admin/staff', f);
      setF(blank);
    }, 'Staff account created');
  }
  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h1 className="h1">Staff accounts</h1>
        <Alert>{error}</Alert>
        <Alert kind="success">{msg}</Alert>
        {!staff ? (
          <Spinner />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Last login</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => {
                const self = s.id === me?.id;
                return (
                  <tr key={s.id}>
                    <td>
                      {s.name}
                      {self && <span className="ml-1 text-xs text-slate-500">(you)</span>}
                    </td>
                    <td className="text-xs">{s.email}</td>
                    <td>
                      <select className="input py-1" value={s.staffRole} disabled={self} aria-label={`Role of ${s.name}`} onChange={(e) => act(() => api.patch(`/admin/staff/${s.id}`, { staffRole: e.target.value }), `Role changed to ${STAFF_ROLE_LABELS[e.target.value as StaffRole]}`)}>
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {STAFF_ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <Badge status={s.status === 'active' ? 'verified' : 'rejected'} label={s.status} />
                    </td>
                    <td className="text-xs">{fmtDateTime(s.lastLoginAt)}</td>
                    <td className="flex gap-1">
                      {!self && (
                        <button className={s.status === 'active' ? 'btn-danger btn-sm' : 'btn-success btn-sm'} onClick={() => act(() => api.patch(`/admin/staff/${s.id}`, { status: s.status === 'active' ? 'disabled' : 'active' }), s.status === 'active' ? 'Account disabled' : 'Account enabled')}>
                          {s.status === 'active' ? 'Disable' : 'Enable'}
                        </button>
                      )}
                      <button
                        className="btn-secondary btn-sm"
                        onClick={() => {
                          const pw = window.prompt(`New password for ${s.email} (min 8 characters):`);
                          if (pw) act(() => api.patch(`/admin/staff/${s.id}`, { password: pw }), 'Password reset; they must sign in again');
                        }}
                      >
                        Reset password
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <form className="card grid gap-3 md:grid-cols-2" onSubmit={create}>
        <div className="h2 md:col-span-2">Add staff</div>
        <Field label="Name" required>
          <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        </Field>
        <Field label="Email" required>
          <input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        </Field>
        <Field label="Mobile">
          <input className="input" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} maxLength={10} />
        </Field>
        <Field label="Role" required hint={ROLE_HINT[f.staffRole]}>
          <select className="input" value={f.staffRole} onChange={(e) => setF({ ...f, staffRole: e.target.value as StaffRole })}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {STAFF_ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Initial password" required hint="At least 8 characters; share it securely">
          <input className="input" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} minLength={8} required autoComplete="new-password" />
        </Field>
        <div className="md:col-span-2">
          <button className="btn-primary">Create account</button>
        </div>
      </form>
    </div>
  );
}
