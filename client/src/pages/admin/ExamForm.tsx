import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Field, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { CATEGORY_LABELS, EDU_LABELS, isoDate } from '../../lib/format';
import type { Exam } from '../../lib/types';

const CATS = Object.keys(CATEGORY_LABELS);

// Form values are kept as typed by the admin (number inputs give strings); the server coerces them.
type NumIn = number | string;
interface ExamFormState {
  advtNo: string;
  title: string;
  department: string;
  postName: string;
  description: string;
  totalPosts: NumIn;
  applyStart: string;
  applyEnd: string;
  feeLastDate: string;
  examDate: string;
  fee: Record<string, NumIn>;
  pwdFeeExempt: boolean;
  femaleFeeExempt: boolean;
  ageMin: NumIn;
  ageMax: NumIn;
  ageAsOn: string;
  ageRelaxation: Record<string, NumIn>;
  minQualification: string;
  minPercentage: NumIn;
  domicileRequired: boolean;
  examCenters: string[];
  notificationUrl: string;
  _id?: string;
  __v?: number;
  createdAt?: string;
  updatedAt?: string;
  status?: string;
  callLetterReleased?: boolean;
}

const blank: ExamFormState = {
  advtNo: '',
  title: '',
  department: '',
  postName: '',
  description: '',
  totalPosts: 0,
  applyStart: '',
  applyEnd: '',
  feeLastDate: '',
  examDate: '',
  fee: Object.fromEntries(CATS.map((c) => [c, 0])),
  pwdFeeExempt: true,
  femaleFeeExempt: false,
  ageMin: 18,
  ageMax: 35,
  ageAsOn: '',
  ageRelaxation: { ...Object.fromEntries(CATS.map((c) => [c, 0])), female: 0, pwd: 0, exServiceman: 0 },
  minQualification: 'SSC',
  minPercentage: 0,
  domicileRequired: false,
  examCenters: [],
  notificationUrl: '',
};

export default function ExamForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setF] = useState<ExamFormState | null>(id ? null : blank);
  const [centers, setCenters] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!id) return;
    api
      .get<{ exam: Exam }>(`/admin/exams/${id}`)
      .then((r) => {
        const e = r.data.exam;
        setF({ ...blank, ...e, applyStart: isoDate(e.applyStart), applyEnd: isoDate(e.applyEnd), feeLastDate: isoDate(e.feeLastDate), examDate: isoDate(e.examDate), ageAsOn: isoDate(e.ageAsOn), fee: { ...blank.fee, ...e.fee }, ageRelaxation: { ...blank.ageRelaxation, ...e.ageRelaxation } });
        setCenters((e.examCenters || []).join(', '));
      })
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  if (!f) return error ? <Alert>{error}</Alert> : <Spinner />;
  const set = (k: keyof ExamFormState) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    if (!f) return;
    const { _id, __v, createdAt, updatedAt, status, callLetterReleased, ...rest } = f;
    void [_id, __v, createdAt, updatedAt, status, callLetterReleased];
    // Application window: start of start day to end of last day.
    const body = { ...rest, applyStart: `${f.applyStart}T00:00:00`, applyEnd: `${f.applyEnd}T23:59:59`, examCenters: centers.split(',').map((s) => s.trim()).filter(Boolean) };
    try {
      if (id) await api.put(`/admin/exams/${id}`, body);
      else await api.post('/admin/exams', body);
      nav('/admin/exams');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="card space-y-5">
      <h1 className="h1">{id ? 'Edit advertisement' : 'New advertisement'}</h1>
      <Alert>{error}</Alert>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Advertisement no." required>
          <input className="input" value={f.advtNo} onChange={set('advtNo')} required placeholder="GSSSB/202627/101" />
        </Field>
        <Field label="Title" required className="md:col-span-2">
          <input className="input" value={f.title} onChange={set('title')} required />
        </Field>
        <Field label="Department" required>
          <input className="input" value={f.department} onChange={set('department')} required />
        </Field>
        <Field label="Post name" required>
          <input className="input" value={f.postName} onChange={set('postName')} required />
        </Field>
        <Field label="Total posts">
          <input className="input" type="number" min={0} value={f.totalPosts} onChange={set('totalPosts')} />
        </Field>
        <Field label="Description" className="md:col-span-3">
          <textarea className="input" rows={3} value={f.description} onChange={set('description')} />
        </Field>
        <Field label="Apply from" required>
          <input className="input" type="date" value={f.applyStart} onChange={set('applyStart')} required />
        </Field>
        <Field label="Last date to apply" required>
          <input className="input" type="date" value={f.applyEnd} onChange={set('applyEnd')} required />
        </Field>
        <Field label="Fee last date">
          <input className="input" type="date" value={f.feeLastDate} onChange={set('feeLastDate')} />
        </Field>
        <Field label="Exam date">
          <input className="input" type="date" value={f.examDate} onChange={set('examDate')} />
        </Field>
        <Field label="Notification PDF URL">
          <input className="input" type="url" value={f.notificationUrl} onChange={set('notificationUrl')} />
        </Field>
        <Field label="Exam centres" hint="Comma separated, e.g. Ahmedabad, Surat">
          <input className="input" value={centers} onChange={(e) => setCenters(e.target.value)} />
        </Field>
      </div>
      <div>
        <div className="h2 mb-2">Eligibility</div>
        <div className="grid gap-4 md:grid-cols-6">
          <Field label="Min age">
            <input className="input" type="number" min={0} value={f.ageMin} onChange={set('ageMin')} />
          </Field>
          <Field label="Max age">
            <input className="input" type="number" min={0} value={f.ageMax} onChange={set('ageMax')} />
          </Field>
          <Field label="Age as on" hint="Defaults to last date">
            <input className="input" type="date" value={f.ageAsOn} onChange={set('ageAsOn')} />
          </Field>
          <Field label="Min qualification">
            <select className="input" value={f.minQualification} onChange={set('minQualification')}>
              {Object.entries(EDU_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Min %">
            <input className="input" type="number" min={0} max={100} value={f.minPercentage} onChange={set('minPercentage')} />
          </Field>
          <label className="flex items-center gap-2 pt-6 text-sm">
            <input type="checkbox" checked={f.domicileRequired} onChange={set('domicileRequired')} /> Domicile required
          </label>
        </div>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <div className="h2 mb-2">Fee (₹)</div>
          <div className="grid grid-cols-5 gap-2">
            {CATS.map((c) => (
              <Field key={c} label={c}>
                <input className="input" type="number" min={0} value={f.fee[c]} onChange={(e) => setF({ ...f, fee: { ...f.fee, [c]: e.target.value } })} />
              </Field>
            ))}
          </div>
          <div className="mt-2 flex gap-4 text-sm">
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={f.pwdFeeExempt} onChange={set('pwdFeeExempt')} /> PwD exempt
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={f.femaleFeeExempt} onChange={set('femaleFeeExempt')} /> Female exempt
            </label>
          </div>
        </div>
        <div>
          <div className="h2 mb-2">Upper age relaxation (years)</div>
          <div className="grid grid-cols-4 gap-2">
            {[...CATS, 'female', 'pwd', 'exServiceman'].map((c) => (
              <Field key={c} label={c === 'exServiceman' ? 'Ex-SM' : c}>
                <input className="input" type="number" min={0} value={f.ageRelaxation[c]} onChange={(e) => setF({ ...f, ageRelaxation: { ...f.ageRelaxation, [c]: e.target.value } })} />
              </Field>
            ))}
          </div>
        </div>
      </div>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy}>
          Save
        </button>
        <button type="button" className="btn-secondary" onClick={() => nav('/admin/exams')}>
          Cancel
        </button>
      </div>
      {!id && <p className="text-xs text-slate-500">New advertisements are saved as draft. Publish them from the list to open applications.</p>}
    </form>
  );
}
