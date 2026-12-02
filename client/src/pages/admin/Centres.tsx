import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Field, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { useCan } from '../../lib/auth';
import type { Center } from '../../lib/types';

const blank = { code: '', name: '', address: '', city: '', district: '', capacity: '', order: '0', active: true };
type FormState = typeof blank;

export default function Centres() {
  const can = useCan();
  const [list, setList] = useState<Center[] | null>(null);
  const [f, setF] = useState<FormState>(blank);
  const [editId, setEditId] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = () =>
    api
      .get<{ centres: Center[] }>('/admin/centres')
      .then((r) => setList(r.data.centres))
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
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    const body = { ...f, capacity: Number(f.capacity), order: Number(f.order) };
    if (await act(() => (editId ? api.patch(`/admin/centres/${editId}`, body) : api.post('/admin/centres', body)), editId ? 'Centre updated' : 'Centre added')) {
      setF(blank);
      setEditId('');
    }
  }
  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const total = (list || []).filter((c) => c.active).reduce((s, c) => s + c.capacity, 0);
  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h1 className="h1">Exam centres</h1>
        <p className="text-sm text-slate-600">
          Seats are allotted in confirmation order: first in the candidate's preferred city, then other cities of the same district, then any other centre of the advertisement. Capacity is seats per exam sitting. Active capacity: <b>{total}</b>.
        </p>
        <Alert>{error}</Alert>
        <Alert kind="success">{msg}</Alert>
        {!list ? (
          <Spinner />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Centre</th>
                <th>City</th>
                <th>District</th>
                <th>Capacity</th>
                <th>Order</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c._id} className={c.active ? '' : 'opacity-60'}>
                  <td className="font-mono text-xs">{c.code}</td>
                  <td>
                    {c.name}
                    <div className="text-xs text-slate-500">{c.address}</div>
                  </td>
                  <td>{c.city}</td>
                  <td>{c.district}</td>
                  <td>{c.capacity}</td>
                  <td>{c.order}</td>
                  <td>{c.active ? 'Active' : 'Inactive'}</td>
                  <td className="flex gap-1">
                    {can('exams') && (
                      <>
                        <button className="btn-secondary btn-sm" onClick={() => { setEditId(c._id); setF({ code: c.code, name: c.name, address: c.address || '', city: c.city, district: c.district, capacity: String(c.capacity), order: String(c.order), active: c.active }); }}>
                          Edit
                        </button>
                        <button className="btn-secondary btn-sm" onClick={() => act(() => api.patch(`/admin/centres/${c._id}`, { active: !c.active }), c.active ? 'Centre deactivated' : 'Centre activated')}>
                          {c.active ? 'Deactivate' : 'Activate'}
                        </button>
                        <button className="btn-danger btn-sm" onClick={() => window.confirm(`Delete ${c.code}?`) && act(() => api.delete(`/admin/centres/${c._id}`), 'Centre deleted')}>
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {can('exams') && (
        <form className="card grid gap-3 md:grid-cols-4" onSubmit={save}>
          <div className="h2 md:col-span-4">{editId ? `Edit centre ${f.code}` : 'Add centre'}</div>
          <Field label="Code" required>
            <input className="input" value={f.code} onChange={set('code')} required placeholder="AMD03" />
          </Field>
          <Field label="Centre name" required className="md:col-span-3">
            <input className="input" value={f.name} onChange={set('name')} required />
          </Field>
          <Field label="Address" className="md:col-span-4">
            <input className="input" value={f.address} onChange={set('address')} />
          </Field>
          <Field label="City" required hint="Must match the city names in the advertisement">
            <input className="input" value={f.city} onChange={set('city')} required />
          </Field>
          <Field label="District" required>
            <input className="input" value={f.district} onChange={set('district')} required />
          </Field>
          <Field label="Capacity (seats)" required>
            <input className="input" type="number" min={0} value={f.capacity} onChange={set('capacity')} required />
          </Field>
          <Field label="Overflow order" hint="Lower fills first within a city">
            <input className="input" type="number" min={0} value={f.order} onChange={set('order')} />
          </Field>
          <div className="flex gap-2 md:col-span-4">
            <button className="btn-primary">{editId ? 'Save changes' : 'Add centre'}</button>
            {editId && (
              <button type="button" className="btn-secondary" onClick={() => { setEditId(''); setF(blank); }}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
