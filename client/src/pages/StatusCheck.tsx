import { useState, type FormEvent } from 'react';
import { Captcha, emptyCaptcha } from '../components/Captcha';
import { useT } from '../lib/i18n';
import { Alert, Badge, Field, Row } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { fmtDate, inr } from '../lib/format';
import type { StatusResult } from '../lib/types';

export default function StatusCheck() {
  const [f, setF] = useState({ number: '', dob: '' });
  const [res, setRes] = useState<StatusResult | null>(null);
  const [error, setError] = useState('');
  const [cap, setCap] = useState(emptyCaptcha);
  const [capKey, setCapKey] = useState(0);
  const t = useT();
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setRes(null);
    try {
      setRes((await api.post('/public/status', { ...f, ...cap })).data.application);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCapKey((k) => k + 1);
    }
  }
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <form onSubmit={submit} className="card space-y-4">
        <h1 className="h1">{t('Application Status')}</h1>
        <Alert>{error && t(error)}</Alert>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={t('Application / Confirmation number')} required>
            <input className="input" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} required />
          </Field>
          <Field label={t('Date of birth')} required>
            <input className="input" type="date" value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} required />
          </Field>
        </div>
        <Captcha value={cap} onChange={setCap} reloadKey={capKey} />
        <button className="btn-primary">{t('Check status')}</button>
      </form>
      {res && (
        <div className="card">
          <div className="mb-2 flex items-center justify-between">
            <div className="h2">{res.candidateName}</div>
            <Badge status={res.status} />
          </div>
          <Row label="Advertisement">
            {res.exam?.advtNo} – {res.exam?.title}
          </Row>
          <Row label="OTR No.">{res.registrationNo}</Row>
          <Row label="Application No.">{res.applicationNo}</Row>
          <Row label="Confirmation No.">{res.confirmationNo}</Row>
          <Row label="Fee">
            {inr(res.feeAmount)} <Badge status={res.feeStatus} />
          </Row>
          {res.rollNo && <Row label="Roll No.">{res.rollNo}</Row>}
          {res.exam?.examDate && <Row label="Exam date">{fmtDate(res.exam.examDate)}</Row>}
          {res.remarks && <Row label="Remarks">{res.remarks}</Row>}
          <p className="mt-3 text-xs text-slate-500">Log in to print the application, fee challan or call letter.</p>
        </div>
      )}
    </div>
  );
}
