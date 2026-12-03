import { useCan } from '../../lib/auth';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Field, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { CATEGORY_LABELS, EDU_LABELS, isoDate } from '../../lib/format';
import type { Exam, ExamPost, QuestionType } from '../../lib/types';

interface QuestionRow {
  key: string;
  label: string;
  type: QuestionType;
  required: boolean;
  optionsText: string;
}
const QTYPES: [QuestionType, string][] = [
  ['yesno', 'Yes / No'],
  ['text', 'Text'],
  ['number', 'Number'],
  ['select', 'List'],
];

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
  posts: ExamPost[];
  questions: QuestionRow[];
  mediums: string[];
  correctionEnd: string;
  lateFee: NumIn;
  lateFeeLastDate: string;
  certificateValidFrom: string;
  consentRequired: boolean;
  consentEnd: string;
  centerChangeStart: string;
  centerChangeEnd: string;
  examTime: string;
  reportingTime: string;
  gateCloseTime: string;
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
  ageRelaxation: { ...Object.fromEntries(CATS.map((c) => [c, 0])), female: 0, pwd: 0, exServiceman: 0, widow: 0, govtEmployee: 0 },
  minQualification: 'SSC',
  minPercentage: 0,
  domicileRequired: false,
  examCenters: [],
  notificationUrl: '',
  posts: [],
  questions: [],
  mediums: [],
  correctionEnd: '',
  lateFee: 0,
  lateFeeLastDate: '',
  certificateValidFrom: '',
  consentRequired: false,
  consentEnd: '',
  centerChangeStart: '',
  centerChangeEnd: '',
  examTime: '',
  reportingTime: '',
  gateCloseTime: '',
};

export default function ExamForm() {
  const can = useCan();
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setF] = useState<ExamFormState | null>(id ? null : blank);
  const [centers, setCenters] = useState('');
  const [mediums, setMediums] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!id) return;
    api
      .get<{ exam: Exam }>(`/admin/exams/${id}`)
      .then((r) => {
        const e = r.data.exam;
        setF({ ...blank, ...e, applyStart: isoDate(e.applyStart), applyEnd: isoDate(e.applyEnd), feeLastDate: isoDate(e.feeLastDate), examDate: isoDate(e.examDate), ageAsOn: isoDate(e.ageAsOn), correctionEnd: isoDate(e.correctionEnd), lateFeeLastDate: isoDate(e.lateFeeLastDate), certificateValidFrom: isoDate(e.certificateValidFrom), consentEnd: isoDate(e.consentEnd), centerChangeStart: isoDate(e.centerChangeStart), centerChangeEnd: isoDate(e.centerChangeEnd), examTime: e.examTime || '', reportingTime: e.reportingTime || '', gateCloseTime: e.gateCloseTime || '', questions: (e.questions || []).map((q) => ({ key: q.key, label: q.label, type: q.type, required: q.required, optionsText: (q.options || []).join(', ') })), fee: { ...blank.fee, ...e.fee }, ageRelaxation: { ...blank.ageRelaxation, ...e.ageRelaxation } });
        setCenters((e.examCenters || []).join(', '));
        setMediums((e.mediums || []).join(', '));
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
    const body = { ...rest, applyStart: `${f.applyStart}T00:00:00`, applyEnd: `${f.applyEnd}T23:59:59`, examCenters: centers.split(',').map((s) => s.trim()).filter(Boolean),
      mediums: mediums.split(',').map((s) => s.trim()).filter(Boolean),
      questions: f.questions.map(({ optionsText, ...q }) => ({ ...q, options: q.type === 'select' ? optionsText.split(',').map((s) => s.trim()).filter(Boolean) : [] })),
    };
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
        <Field label="Exam centres (cities)" hint="Comma separated, e.g. Ahmedabad, Surat. Seats come from the centre master for these cities.">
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
            {[...CATS, 'female', 'pwd', 'exServiceman', 'widow', 'govtEmployee'].map((c) => (
              <Field key={c} label={({ exServiceman: 'Ex-SM', widow: 'Widow', govtEmployee: 'Govt. emp.' } as Record<string, string>)[c] || c}>
                <input className="input" type="number" min={0} value={f.ageRelaxation[c]} onChange={(e) => setF({ ...f, ageRelaxation: { ...f.ageRelaxation, [c]: e.target.value } })} />
              </Field>
            ))}
          </div>
        </div>
      </div>
      <div>
        <div className="h2 mb-1">Dates, late fee and consent</div>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Centre change from" hint="Candidates may change their centre city in this window, until hall tickets are released">
            <input className="input" type="date" value={f.centerChangeStart} onChange={set('centerChangeStart')} />
          </Field>
          <Field label="Centre change until">
            <input className="input" type="date" value={f.centerChangeEnd} onChange={set('centerChangeEnd')} />
          </Field>
          <Field label="Exam time" hint="Printed on the hall ticket, e.g. 11:00 AM to 1:00 PM">
            <input className="input" value={f.examTime} onChange={set('examTime')} />
          </Field>
          <Field label="Reporting time">
            <input className="input" value={f.reportingTime} onChange={set('reportingTime')} placeholder="09:30 AM" />
          </Field>
          <Field label="Gate closes at">
            <input className="input" value={f.gateCloseTime} onChange={set('gateCloseTime')} placeholder="10:30 AM" />
          </Field>
          <Field label="Corrections allowed until" hint="Confirmed applications can be corrected until this date; defaults to the last date to apply">
            <input className="input" type="date" value={f.correctionEnd} onChange={set('correctionEnd')} />
          </Field>
          <Field label="Late fee (₹)" hint="Added when the fee is paid after the fee last date">
            <input className="input" type="number" min={0} value={f.lateFee} onChange={set('lateFee')} />
          </Field>
          <Field label="Late fee last date">
            <input className="input" type="date" value={f.lateFeeLastDate} onChange={set('lateFeeLastDate')} />
          </Field>
          <Field label="Certificates valid from" hint="SC/ST/SEBC/EWS and SEBC non-creamy-layer certificates must be issued on or after this date">
            <input className="input" type="date" value={f.certificateValidFrom} onChange={set('certificateValidFrom')} />
          </Field>
          <Field label="Exam mediums" hint="Comma separated, e.g. Gujarati, English">
            <input className="input" value={mediums} onChange={(e) => setMediums(e.target.value)} />
          </Field>
          <div>
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input type="checkbox" checked={f.consentRequired} onChange={set('consentRequired')} /> Candidates must give exam consent
            </label>
            {f.consentRequired && (
              <Field label="Consent last date" hint="Roll numbers go only to candidates who consented">
                <input className="input" type="date" value={f.consentEnd} onChange={set('consentEnd')} />
              </Field>
            )}
          </div>
        </div>
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <div className="h2">Posts in this advertisement</div>
          <button type="button" className="btn-secondary" onClick={() => setF({ ...f, posts: [...f.posts, { code: '', name: '', vacancies: 0 }] })}>
            Add post
          </button>
        </div>
        <p className="mb-2 text-xs text-slate-500">Add posts only when candidates must choose one. With a single post or none, the post name above is used.</p>
        {f.posts.map((p, i) => {
          const upd = (patch: Partial<ExamPost>) => setF({ ...f, posts: f.posts.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
          return (
            <div key={i} className="mb-2 grid gap-2 md:grid-cols-[8rem_1fr_8rem_auto]">
              <input className="input" placeholder="Code" aria-label={`Post ${i + 1} code`} value={p.code} onChange={(e) => upd({ code: e.target.value })} required />
              <input className="input" placeholder="Post name" aria-label={`Post ${i + 1} name`} value={p.name} onChange={(e) => upd({ name: e.target.value })} required />
              <input className="input" type="number" min={0} placeholder="Vacancies" aria-label={`Post ${i + 1} vacancies`} value={p.vacancies} onChange={(e) => upd({ vacancies: Number(e.target.value) })} />
              <button type="button" className="btn-secondary" onClick={() => setF({ ...f, posts: f.posts.filter((_, j) => j !== i) })}>
                Remove
              </button>
            </div>
          );
        })}
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <div className="h2">Extra questions on the application form</div>
          <button type="button" className="btn-secondary" onClick={() => setF({ ...f, questions: [...f.questions, { key: '', label: '', type: 'yesno', required: true, optionsText: '' }] })}>
            Add question
          </button>
        </div>
        {f.questions.map((q, i) => {
          const upd = (patch: Partial<QuestionRow>) => setF({ ...f, questions: f.questions.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
          return (
            <div key={i} className="mb-2 grid gap-2 rounded border border-slate-200 p-2 md:grid-cols-[9rem_1fr_8rem_auto_auto]">
              <input className="input" placeholder="key, e.g. ncc_c" aria-label={`Question ${i + 1} key`} value={q.key} onChange={(e) => upd({ key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} required />
              <input className="input" placeholder="Question shown to candidates" aria-label={`Question ${i + 1} text`} value={q.label} onChange={(e) => upd({ label: e.target.value })} required />
              <select className="input" aria-label={`Question ${i + 1} type`} value={q.type} onChange={(e) => upd({ type: e.target.value as QuestionType })}>
                {QTYPES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={q.required} onChange={(e) => upd({ required: e.target.checked })} /> Required
              </label>
              <button type="button" className="btn-secondary" onClick={() => setF({ ...f, questions: f.questions.filter((_, j) => j !== i) })}>
                Remove
              </button>
              {q.type === 'select' && <input className="input md:col-span-5" placeholder="Options, comma separated" aria-label={`Question ${i + 1} options`} value={q.optionsText} onChange={(e) => upd({ optionsText: e.target.value })} required />}
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        {can('exams') && (
          <button className="btn-primary" disabled={busy}>
            Save
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={() => nav('/admin/exams')}>
          Cancel
        </button>
      </div>
      {!id && <p className="text-xs text-slate-500">New advertisements are saved as draft. Publish them from the list to open applications.</p>}
    </form>
  );
}
