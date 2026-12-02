import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Field, Row, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { CATEGORY_LABELS, EDU_LABELS, fmtDate, inr } from '../lib/format';
import type { Application, Exam } from '../lib/types';

export default function ExamDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [exam, setExam] = useState<Exam | null>(null);
  const [error, setError] = useState('');
  const [center, setCenter] = useState('');
  const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState<Application | null>(null);

  useEffect(() => {
    api
      .get(`/public/exams/${id}`)
      .then((r) => setExam(r.data.exam))
      .catch((e) => setError(errorMessage(e)));
    if (user?.role === 'candidate') api.get<{ applications: Application[] }>('/applications').then((r) => setExisting(r.data.applications.find((a) => a.exam?._id === id) || null));
  }, [id, user]);

  async function apply() {
    setBusy(true);
    setError('');
    try {
      const r = await api.post('/applications', { examId: id, preferredCenter: center });
      nav(`/applications/${r.data.application._id}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!exam) return error ? <Alert>{error}</Alert> : <Spinner />;
  const r = exam.ageRelaxation || {};
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="card space-y-4 lg:col-span-2">
        <div>
          <div className="font-mono text-xs text-slate-500">Advt. No. {exam.advtNo}</div>
          <h1 className="h1">{exam.title}</h1>
          <div className="text-sm text-slate-600">{exam.department}</div>
        </div>
        {exam.description && <p className="whitespace-pre-line text-sm text-slate-700">{exam.description}</p>}
        <div>
          <Row label="Post">{exam.posts?.length ? exam.posts.map((p) => `${p.name}${p.vacancies ? ` (${p.vacancies})` : ''}`).join(', ') : exam.postName}</Row>
          <Row label="Total posts">{exam.totalPosts || '—'}</Row>
          <Row label="Online application">
            {fmtDate(exam.applyStart)} to {fmtDate(exam.applyEnd)}
          </Row>
          {exam.feeLastDate && <Row label="Fee last date">{fmtDate(exam.feeLastDate)}</Row>}
          {exam.lateFee > 0 && exam.lateFeeLastDate && <Row label="Late fee">{`${inr(exam.lateFee)} extra, payable until ${fmtDate(exam.lateFeeLastDate)}`}</Row>}
          {exam.correctionEnd && <Row label="Corrections allowed until">{fmtDate(exam.correctionEnd)}</Row>}
          {exam.mediums?.length > 0 && <Row label="Exam medium">{exam.mediums.join(' / ')}</Row>}
          {exam.consentRequired && <Row label="Exam consent">{`Required${exam.consentEnd ? ` by ${fmtDate(exam.consentEnd)}` : ''}; roll numbers only for candidates who consent`}</Row>}
          {exam.examDate && <Row label="Tentative exam date">{fmtDate(exam.examDate)}</Row>}
          <Row label="Age limit">
            {exam.ageMin}–{exam.ageMax} years as on {fmtDate(exam.ageAsOn || exam.applyEnd)}
          </Row>
          <Row label="Minimum qualification">
            {EDU_LABELS[exam.minQualification]}
            {exam.minPercentage ? ` with ${exam.minPercentage}%` : ''}
          </Row>
          {exam.domicileRequired && <Row label="Domicile">Required</Row>}
          {exam.examCenters?.length > 0 && <Row label="Exam centres">{exam.examCenters.join(', ')}</Row>}
          {exam.notificationUrl && (
            <Row label="Notification">
              <a className="link" href={exam.notificationUrl} target="_blank" rel="noreferrer">
                Download advertisement
              </a>
            </Row>
          )}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="label">Application fee</div>
            <table className="table">
              <tbody>
                {Object.entries(CATEGORY_LABELS).map(([k, l]) => (
                  <tr key={k}>
                    <td>{l}</td>
                    <td className="text-right">{inr(exam.fee?.[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-1 text-xs text-slate-500">
              {exam.pwdFeeExempt && 'PwD candidates are exempted. '}
              {exam.femaleFeeExempt && 'Female candidates are exempted.'}
            </div>
          </div>
          <div>
            <div className="label">Upper age relaxation (years)</div>
            <table className="table">
              <tbody>
                {[...Object.entries(CATEGORY_LABELS).filter(([k]) => r[k]), ['female', 'Female'], ['pwd', 'PwD'], ['exServiceman', 'Ex-serviceman']]
                  .filter(([k]) => r[k])
                  .map(([k, l]) => (
                    <tr key={k}>
                      <td>{l}</td>
                      <td className="text-right">{r[k]}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="card h-fit space-y-3">
        <div className="flex items-center justify-between">
          <div className="h2">Apply online</div>
          <Badge status={exam.isOpen ? 'open' : 'closed'} label={exam.isOpen ? 'Open' : 'Not open'} />
        </div>
        <Alert>{error}</Alert>
        {!exam.isOpen ? (
          <p className="text-sm text-slate-600">Online application is not open for this advertisement.</p>
        ) : !user ? (
          <p className="text-sm text-slate-600">
            <Link to="/login" className="link">
              Login
            </Link>{' '}
            with your OTR number, or{' '}
            <Link to="/register" className="link">
              register
            </Link>{' '}
            first.
          </p>
        ) : user.role !== 'candidate' ? (
          <p className="text-sm text-slate-600">Administrators cannot apply.</p>
        ) : existing ? (
          <Link className="btn-primary w-full" to={`/applications/${existing._id}`}>
            View my application ({existing.applicationNo})
          </Link>
        ) : (
          <>
            {exam.examCenters?.length > 0 && (
              <Field label="Preferred exam centre" required>
                <select className="input" value={center} onChange={(e) => setCenter(e.target.value)}>
                  <option value="">Select</option>
                  {exam.examCenters.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            )}
            <p className="text-xs text-slate-500">Your eligibility is checked against your profile. You will review and confirm the application on the next screen.</p>
            <button className="btn-primary w-full" disabled={busy || (exam.examCenters?.length > 0 && !center)} onClick={apply}>
              Apply now
            </button>
          </>
        )}
      </div>
    </div>
  );
}
