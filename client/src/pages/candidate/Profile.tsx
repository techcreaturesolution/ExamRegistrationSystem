import { useEffect, useState, type FormEvent, type ChangeEvent, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { ImageUploader, MarksheetUploader } from '../../components/Uploader';
import { Alert, Empty, Field, Spinner } from '../../components/ui';
import { api, errorMessage, openFile } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { CATEGORY_LABELS, EDU_LABELS, fmtDate, GENDER_LABELS, isoDate, MARITAL_LABELS, resultText } from '../../lib/format';
import { useMeta } from '../../lib/meta';
import type { Experience, Meta, ProfilePayload } from '../../lib/types';

const TABS = [
  ['personal', '1. Personal details'],
  ['address', '2. Address'],
  ['education', '3. Education & marksheets'],
  ['experience', '4. Experience'],
  ['documents', '5. Photo, sign & thumb'],
];

// Form drafts hold raw input values (strings from inputs); the server validates and coerces them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Form = Record<string, any>;
type SetData = (d: ProfilePayload) => void;
interface TabProps {
  data: ProfilePayload;
  setData: SetData;
  rules?: Meta['uploadRules'];
}
interface SaveState {
  busy: boolean;
  error: string;
  ok: string;
}

function useSave(setData: SetData): [SaveState, (fn: () => Promise<{ data: ProfilePayload }>, ok?: string) => Promise<boolean>] {
  const [state, setState] = useState<SaveState>({ busy: false, error: '', ok: '' });
  async function save(fn: () => Promise<{ data: ProfilePayload }>, ok = 'Saved') {
    setState({ busy: true, error: '', ok: '' });
    try {
      const r = await fn();
      setData(r.data);
      setState({ busy: false, error: '', ok });
      return true;
    } catch (e) {
      setState({ busy: false, error: errorMessage(e), ok: '' });
      return false;
    }
  }
  return [state, save];
}

function Select({ value, onChange, options, required }: { value?: string | null; onChange: (v: string) => void; options: Record<string, string>; required?: boolean }) {
  return (
    <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} required={required}>
      <option value="">Select</option>
      {Object.entries(options).map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </select>
  );
}

function YesNo({ value, onChange }: { value?: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <div className="flex gap-4 pt-2 text-sm">
      {(
        [
          [true, 'Yes'],
          [false, 'No'],
        ] as const
      ).map(([v, l]) => (
        <label key={l} className="flex items-center gap-1">
          <input type="radio" checked={Boolean(value) === v} onChange={() => onChange(v)} />
          {l}
        </label>
      ))}
    </div>
  );
}

function PersonalTab({ data, setData }: TabProps) {
  const { setUser, user } = useAuth();
  const [f, setF] = useState<Form>(() => ({ ...data.profile.personal, dob: isoDate(data.profile.personal.dob), casteCertificateDate: isoDate(data.profile.personal.casteCertificateDate), nclCertificateDate: isoDate(data.profile.personal.nclCertificateDate) }));
  const [aadhaar, setAadhaar] = useState('');
  const [st, save] = useSave(setData);
  const set = (k: string) => (v: unknown) => setF((x) => ({ ...x, [k]: (v as ChangeEvent<HTMLInputElement>)?.target ? (v as ChangeEvent<HTMLInputElement>).target.value : v }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await save(() => api.put('/profile/personal', { ...f, aadhaar: aadhaar.replace(/\s/g, '') || undefined }));
    if (ok) setAadhaar('');
    if (ok && user) setUser({ ...user, name: [f.firstName, f.middleName, f.surname].filter(Boolean).join(' '), dob: f.dob });
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Alert>{st.error}</Alert>
      <Alert kind="success">{st.ok}</Alert>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="First name" required>
          <input className="input" value={f.firstName || ''} onChange={set('firstName')} required />
        </Field>
        <Field label="Middle name (father's / husband's)">
          <input className="input" value={f.middleName || ''} onChange={set('middleName')} />
        </Field>
        <Field label="Surname" required>
          <input className="input" value={f.surname || ''} onChange={set('surname')} required />
        </Field>
        <Field label="Father's / husband's full name" required>
          <input className="input" value={f.fatherName || ''} onChange={set('fatherName')} required />
        </Field>
        <Field label="Mother's name" required>
          <input className="input" value={f.motherName || ''} onChange={set('motherName')} required />
        </Field>
        <Field label="Date of birth" required hint="As per SSC marksheet">
          <input className="input" type="date" value={f.dob || ''} onChange={set('dob')} required />
        </Field>
        <Field label="Gender" required>
          <Select value={f.gender} onChange={set('gender')} options={GENDER_LABELS} required />
        </Field>
        <Field label="Marital status" required>
          <Select value={f.maritalStatus} onChange={set('maritalStatus')} options={MARITAL_LABELS} required />
        </Field>
        <Field label="Nationality">
          <input className="input" value={f.nationality || ''} onChange={set('nationality')} />
        </Field>
        <Field label="Category" required>
          <Select value={f.category} onChange={set('category')} options={CATEGORY_LABELS} required />
        </Field>
        {f.category && f.category !== 'GEN' && (
          <>
            <Field label="Caste / EWS certificate no." required>
              <input className="input" value={f.casteCertificateNo || ''} onChange={set('casteCertificateNo')} required />
            </Field>
            <Field label="Certificate date">
              <input className="input" type="date" value={f.casteCertificateDate || ''} onChange={set('casteCertificateDate')} />
            </Field>
          </>
        )}
        {f.category === 'SEBC' && (
          <>
            <Field label="Non-creamy layer certificate no." hint="Gujarat SEBC candidates: certificate issued by the Mamlatdar / competent authority">
              <input className="input" value={f.nclCertificateNo || ''} onChange={set('nclCertificateNo')} />
            </Field>
            <Field label="Non-creamy layer certificate date">
              <input className="input" type="date" value={f.nclCertificateDate || ''} onChange={set('nclCertificateDate')} />
            </Field>
          </>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Person with disability (PwD)?">
          <YesNo value={f.isPwD} onChange={set('isPwD')} />
        </Field>
        {f.isPwD && (
          <>
            <Field label="Disability type" required>
              <select className="input" value={f.disabilityType || ''} onChange={set('disabilityType')} required>
                <option value="">Select</option>
                {['Locomotor', 'Visual (Low vision)', 'Visual (Blind)', 'Hearing', 'Intellectual', 'Multiple'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Disability %">
              <input className="input" type="number" min={0} max={100} value={f.disabilityPercent ?? ''} onChange={set('disabilityPercent')} />
            </Field>
          </>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Ex-serviceman?">
          <YesNo value={f.isExServiceman} onChange={set('isExServiceman')} />
        </Field>
        {f.gender === 'female' && (
          <Field label="Widow?">
            <YesNo value={f.isWidow} onChange={set('isWidow')} />
          </Field>
        )}
        <Field label="Government employee?">
          <YesNo value={f.isGovtEmployee} onChange={set('isGovtEmployee')} />
        </Field>
        {f.isGovtEmployee && (
          <Field label="Department / office" required>
            <input className="input" value={f.govtDepartment || ''} onChange={set('govtDepartment')} required />
          </Field>
        )}
        <Field label="Sportsperson?">
          <YesNo value={f.isSportsperson} onChange={set('isSportsperson')} />
        </Field>
        {f.isSportsperson && (
          <Field label="Highest level played" required>
            <Select value={f.sportsLevel} onChange={set('sportsLevel')} options={{ district: 'District', state: 'State', national: 'National', international: 'International' }} required />
          </Field>
        )}
        <Field label="Domicile of state?">
          <YesNo value={f.isDomicile} onChange={set('isDomicile')} />
        </Field>
        {f.isDomicile && (
          <Field label="Domicile state">
            <input className="input" value={f.domicileState || ''} onChange={set('domicileState')} />
          </Field>
        )}
        <Field label="Identification mark">
          <input className="input" value={f.identificationMark || ''} onChange={set('identificationMark')} />
        </Field>
        <Field label="ID proof type">
          <select className="input" value={f.idProofType || ''} onChange={set('idProofType')}>
            <option value="">Select</option>
            {['Aadhaar', 'PAN', 'Voter ID', 'Driving Licence', 'Passport'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Field label="ID proof number" hint="For Aadhaar, last 4 digits are enough">
          <input className="input" value={f.idProofNumber || ''} onChange={set('idProofNumber')} />
        </Field>
        <Field label="Aadhaar number" hint={f.aadhaarLast4 ? `Saved: XXXX XXXX ${f.aadhaarLast4}. Enter again only to change it.` : 'Optional. Only the last 4 digits are stored.'}>
          <input className="input font-mono" value={aadhaar} onChange={(e) => setAadhaar(e.target.value.replace(/[^\d ]/g, '').slice(0, 14))} inputMode="numeric" placeholder={f.aadhaarLast4 ? `XXXX XXXX ${f.aadhaarLast4}` : '12 digits'} autoComplete="off" />
        </Field>
        <Field label="Alternate mobile">
          <input className="input" value={f.alternateMobile || ''} onChange={set('alternateMobile')} maxLength={10} inputMode="numeric" />
        </Field>
      </div>
      <button className="btn-primary" disabled={st.busy}>
        Save personal details
      </button>
    </form>
  );
}

const ADDR_FIELDS: [string, string, boolean?][] = [
  ['line1', 'House no. / Street', true],
  ['line2', 'Area / Landmark'],
  ['village', 'Village / City'],
  ['taluka', 'Taluka'],
  ['district', 'District', true],
  ['state', 'State', true],
  ['pincode', 'Pincode', true],
];

function AddressFields({ value, onChange }: { value: Form; onChange: (v: Form) => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {ADDR_FIELDS.map(([k, l, req]) => (
        <Field key={k} label={l} required={req} className={k === 'line1' ? 'md:col-span-2' : ''}>
          <input className="input" value={value[k] || ''} onChange={(e) => onChange({ ...value, [k]: e.target.value })} required={req} {...(k === 'pincode' ? { maxLength: 6, inputMode: 'numeric', pattern: '[0-9]{6}' } : {})} />
        </Field>
      ))}
    </div>
  );
}

function AddressTab({ data, setData }: TabProps) {
  const a = data.profile.address || {};
  const [corr, setCorr] = useState<Form>({ state: 'Gujarat', ...a.correspondence });
  const [same, setSame] = useState(a.permanentSameAsCorrespondence ?? true);
  const [perm, setPerm] = useState<Form>({ state: 'Gujarat', ...a.permanent });
  const [st, save] = useSave(setData);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(() => api.put('/profile/address', { correspondence: corr, permanentSameAsCorrespondence: same, permanent: same ? undefined : perm }));
      }}
      className="space-y-4"
    >
      <Alert>{st.error}</Alert>
      <Alert kind="success">{st.ok}</Alert>
      <div className="h2">Correspondence address</div>
      <AddressFields value={corr} onChange={setCorr} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} /> Permanent address is the same as correspondence address
      </label>
      {!same && (
        <>
          <div className="h2">Permanent address</div>
          <AddressFields value={perm} onChange={setPerm} />
        </>
      )}
      <button className="btn-primary" disabled={st.busy}>
        Save address
      </button>
    </form>
  );
}

const emptyEdu = { level: '', courseName: '', subject: '', boardUniversity: '', institute: '', seatNo: '', passingMonth: '', passingYear: '', resultType: 'percentage', marksObtained: '', totalMarks: '', cgpa: '', grade: '', attempts: '' };

function EducationForm({ initial, onCancel, onSubmit, st }: { initial?: Form | null; onCancel: () => void; onSubmit: (f: Form) => void; st: SaveState }) {
  const [f, setF] = useState<Form>({ ...emptyEdu, ...initial });
  const set = (k: string) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const pct = f.resultType === 'percentage' && Number(f.totalMarks) > 0 ? ((Number(f.marksObtained) / Number(f.totalMarks)) * 100).toFixed(2) : null;
  return (
    <form
      className="space-y-4 rounded-lg border border-brand-100 bg-brand-50/40 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(f);
      }}
    >
      <Alert>{st.error}</Alert>
      <div className="grid gap-4 md:grid-cols-4">
        <Field label="Examination" required>
          <select className="input" value={f.level} onChange={set('level')} required>
            <option value="">Select</option>
            {Object.entries(EDU_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Course / Stream" hint="e.g. Science, B.Com, B.E.">
          <input className="input" value={f.courseName} onChange={set('courseName')} />
        </Field>
        <Field label="Main subject">
          <input className="input" value={f.subject} onChange={set('subject')} />
        </Field>
        <Field label="Board / University" required>
          <input className="input" value={f.boardUniversity} onChange={set('boardUniversity')} required />
        </Field>
        <Field label="School / College">
          <input className="input" value={f.institute} onChange={set('institute')} />
        </Field>
        <Field label="Seat no.">
          <input className="input" value={f.seatNo} onChange={set('seatNo')} />
        </Field>
        <Field label="Passing month">
          <select className="input" value={f.passingMonth} onChange={set('passingMonth')}>
            <option value="">—</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {new Date(2000, i, 1).toLocaleString('en', { month: 'short' })}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Passing year" required>
          <input className="input" type="number" min={1950} max={new Date().getFullYear()} value={f.passingYear} onChange={set('passingYear')} required />
        </Field>
        <Field label="Result type" required>
          <select className="input" value={f.resultType} onChange={set('resultType')}>
            <option value="percentage">Marks / Percentage</option>
            <option value="cgpa">CGPA</option>
            <option value="grade">Grade</option>
          </select>
        </Field>
        {f.resultType === 'percentage' && (
          <>
            <Field label="Marks obtained" required>
              <input className="input" type="number" min={0} step="any" value={f.marksObtained} onChange={set('marksObtained')} required />
            </Field>
            <Field label="Total marks" required hint={pct ? `Percentage: ${pct}%` : ''}>
              <input className="input" type="number" min={1} step="any" value={f.totalMarks} onChange={set('totalMarks')} required />
            </Field>
          </>
        )}
        {f.resultType === 'cgpa' && (
          <Field label="CGPA (out of 10)" required>
            <input className="input" type="number" min={0} max={10} step="0.01" value={f.cgpa} onChange={set('cgpa')} required />
          </Field>
        )}
        {f.resultType === 'grade' && (
          <Field label="Grade" required>
            <input className="input" value={f.grade} onChange={set('grade')} required />
          </Field>
        )}
        <Field label="Attempts">
          <input className="input" type="number" min={1} value={f.attempts} onChange={set('attempts')} />
        </Field>
      </div>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={st.busy}>
          Save qualification
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function EducationTab({ data, setData, rules }: TabProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [st, save] = useSave(setData);
  const rows = data.profile.education || [];
  async function submit(f: Form) {
    const ok = await save(() => (editing === 'new' ? api.post('/profile/education', f) : api.put(`/profile/education/${editing}`, f)));
    if (ok) setEditing(null);
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Add every qualification starting from SSC (10th) and upload the marksheet for each (JPG/PNG/PDF up to {rules?.marksheet?.maxKb || 500} KB; large photos are compressed automatically).</p>
      {editing !== 'new' && <Alert>{st.error}</Alert>}
      {rows.length === 0 && editing !== 'new' && <Empty>No qualification added yet.</Empty>}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Exam</th>
                <th>Board / University</th>
                <th>Passing</th>
                <th>Result</th>
                <th>Marksheet</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((e) =>
                editing === e._id ? (
                  <tr key={e._id}>
                    <td colSpan={6}>
                      <EducationForm initial={e} st={st} onCancel={() => setEditing(null)} onSubmit={submit} />
                    </td>
                  </tr>
                ) : (
                  <tr key={e._id}>
                    <td>
                      <div className="font-medium">{EDU_LABELS[e.level ?? '']}</div>
                      <div className="text-xs text-slate-500">{[e.courseName, e.subject].filter(Boolean).join(' – ')}</div>
                    </td>
                    <td>
                      {e.boardUniversity}
                      <div className="text-xs text-slate-500">{e.institute}</div>
                    </td>
                    <td>
                      {e.passingMonth ? `${String(e.passingMonth).padStart(2, '0')}/` : ''}
                      {e.passingYear}
                    </td>
                    <td>{resultText(e)}</td>
                    <td>
                      {e.marksheet && data.documents[e.marksheet] && (
                        <button type="button" className="link mb-1 block text-xs" onClick={() => openFile(e.marksheet!)}>
                          View ({Math.ceil(data.documents[e.marksheet].size / 1024)} KB)
                        </button>
                      )}
                      <MarksheetUploader educationId={e._id!} docMeta={e.marksheet ? data.documents[e.marksheet] : null} rules={rules} onSaved={setData} />
                    </td>
                    <td className="whitespace-nowrap">
                      <button className="btn-secondary btn-sm mr-1" onClick={() => setEditing(e._id ?? null)}>
                        Edit
                      </button>
                      <button className="btn-secondary btn-sm" onClick={() => window.confirm(`Remove ${EDU_LABELS[e.level ?? '']}?`) && save(() => api.delete(`/profile/education/${e._id}`), 'Removed')}>
                        Remove
                      </button>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
      {editing === 'new' ? (
        <EducationForm initial={{ level: rows.length === 0 ? 'SSC' : '' }} st={st} onCancel={() => setEditing(null)} onSubmit={submit} />
      ) : (
        <button className="btn-primary" onClick={() => setEditing('new')}>
          + Add qualification
        </button>
      )}
    </div>
  );
}

const emptyExp = { employer: '', designation: '', employerType: 'private', fromDate: '', toDate: '', currentlyWorking: false, duties: '' };

function ExperienceTab({ data, setData }: TabProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState<Form>(emptyExp);
  const [st, save] = useSave(setData);
  const rows = data.profile.experience || [];
  const set = (k: string) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });
  function edit(row?: Experience) {
    setEditing(row?._id || 'new');
    setF(row ? { ...emptyExp, ...row, fromDate: isoDate(row.fromDate), toDate: isoDate(row.toDate) } : emptyExp);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await save(() => (editing === 'new' ? api.post('/profile/experience', f) : api.put(`/profile/experience/${editing}`, f)));
    if (ok) setEditing(null);
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Optional. Add work experience if the advertisement asks for it.</p>
      <Alert>{st.error}</Alert>
      {rows.length === 0 ? (
        <Empty>No experience added.</Empty>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Employer</th>
              <th>Designation</th>
              <th>Period</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x._id}>
                <td>
                  {x.employer}
                  <div className="text-xs capitalize text-slate-500">{x.employerType?.replace('_', '-')}</div>
                </td>
                <td>{x.designation}</td>
                <td>
                  {fmtDate(x.fromDate)} – {x.currentlyWorking ? 'Till date' : fmtDate(x.toDate)}
                </td>
                <td className="whitespace-nowrap">
                  <button className="btn-secondary btn-sm mr-1" onClick={() => edit(x)}>
                    Edit
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => save(() => api.delete(`/profile/experience/${x._id}`), 'Removed')}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing ? (
        <form onSubmit={submit} className="space-y-4 rounded-lg border border-brand-100 bg-brand-50/40 p-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Employer" required>
              <input className="input" value={f.employer} onChange={set('employer')} required />
            </Field>
            <Field label="Designation" required>
              <input className="input" value={f.designation} onChange={set('designation')} required />
            </Field>
            <Field label="Employer type">
              <select className="input" value={f.employerType} onChange={set('employerType')}>
                <option value="government">Government</option>
                <option value="semi_government">Semi-government</option>
                <option value="private">Private</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="From" required>
              <input className="input" type="date" value={f.fromDate} onChange={set('fromDate')} required />
            </Field>
            <Field label="To">
              <input className="input" type="date" value={f.toDate} onChange={set('toDate')} disabled={f.currentlyWorking} required={!f.currentlyWorking} />
            </Field>
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input type="checkbox" checked={f.currentlyWorking} onChange={set('currentlyWorking')} /> Currently working here
            </label>
            <Field label="Duties" className="md:col-span-3">
              <textarea className="input" rows={2} value={f.duties} onChange={set('duties')} />
            </Field>
          </div>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={st.busy}>
              Save experience
            </button>
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button className="btn-primary" onClick={() => edit()}>
          + Add experience
        </button>
      )}
    </div>
  );
}

function DocumentsTab({ data, setData, rules }: TabProps) {
  const d = data.profile.documents || {};
  const [st, save] = useSave(setData);
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Upload a recent photograph, your signature and your left thumb impression. Pick any JPG/PNG; it is cropped to the right shape and compressed automatically. These appear on your application form and call letter.</p>
      <div className="grid gap-4 md:grid-cols-3">
        {(['photo', 'signature', 'thumb'] as const).map((k) => (
          <ImageUploader key={k} kind={k} docId={d[k]} meta={d[k] ? data.documents[d[k]] : null} rules={rules} onSaved={setData} />
        ))}
      </div>
      <div className="card space-y-2">
        <div className="h2">Declaration</div>
        <Alert>{st.error}</Alert>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={Boolean(data.profile.declarationAccepted)} onChange={(e) => save(() => api.put('/profile/declaration', { accepted: e.target.checked }))} disabled={st.busy} />I hereby declare that the details, photograph, signature, thumb impression and marksheets uploaded by me are my own and true. I understand that my candidature will be cancelled if any of it is found false.
        </label>
      </div>
    </div>
  );
}

export default function Profile() {
  const meta = useMeta();
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [tab, setTab] = useState('personal');
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get('/profile')
      .then((r) => setData(r.data))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  if (error) return <Alert>{error}</Alert>;
  if (!data) return <Spinner />;
  const gapCount = (s: string) => data.gaps.filter((g) => g.section === s).length;
  const Tab = ({ personal: PersonalTab, address: AddressTab, education: EducationTab, experience: ExperienceTab, documents: DocumentsTab } as Record<string, (p: TabProps) => ReactElement>)[tab];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">My profile</h1>
          <p className="text-sm text-slate-600">This profile is used for every application. Confirmed applications keep the details they were confirmed with.</p>
        </div>
        {data.gaps.length === 0 ? (
          <Link to="/" className="btn-success">
            Profile complete – apply for an advertisement
          </Link>
        ) : (
          <span className="text-sm text-amber-700">{data.gaps.length} item(s) pending</span>
        )}
      </div>
      {data.submittedApplications > 0 && <Alert kind="info">You have {data.submittedApplications} confirmed application(s). Changes here apply only to new applications.</Alert>}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px rounded-t-lg border px-4 py-2 text-sm font-medium ${tab === k ? 'border-slate-200 border-b-white bg-white text-brand-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>
            {l}
            {gapCount(k) > 0 ? <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{gapCount(k)}</span> : k !== 'experience' && <span className="ml-1 text-emerald-600">✓</span>}
          </button>
        ))}
      </div>
      <div className="card">
        <Tab key={tab} data={data} setData={setData} rules={meta?.uploadRules} />
      </div>
    </div>
  );
}
