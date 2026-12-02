import { Field } from './ui';
import { useT } from '../lib/i18n';
import type { Answer, Exam } from '../lib/types';

export interface Choices {
  preferredCenter?: string;
  postCode?: string;
  medium?: string;
  answers?: Record<string, Answer>;
}

/** Choices that come from the advertisement: post, centre, medium and extra questions. */
export function missingChoices(exam: Exam, c: Choices): string[] {
  const out: string[] = [];
  if (exam.examCenters?.length && !c.preferredCenter) out.push('Select a preferred exam centre');
  if ((exam.posts?.length || 0) > 1 && !c.postCode) out.push('Select the post you are applying for');
  if (exam.mediums?.length && !c.medium) out.push('Select the exam medium');
  for (const q of exam.questions || []) {
    const v = c.answers?.[q.key];
    if (q.required && (v === undefined || v === '')) out.push(`Answer: ${q.label}`);
  }
  return out;
}

export function ApplicationChoices({ exam, value, onChange, disabled }: { exam: Exam; value: Choices; onChange: (patch: Choices) => void; disabled?: boolean }) {
  const t = useT();
  const answers = value.answers || {};
  const setAnswer = (key: string, v: Answer | undefined) => {
    const next = { ...answers };
    if (v === undefined || v === '') delete next[key];
    else next[key] = v;
    onChange({ answers: next });
  };
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {(exam.posts?.length || 0) > 1 && (
        <Field label={t('Post')} required>
          <select className="input" value={value.postCode || ''} disabled={disabled} onChange={(e) => onChange({ postCode: e.target.value })}>
            <option value="">Select</option>
            {exam.posts.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
                {p.vacancies ? ` (${p.vacancies} posts)` : ''}
              </option>
            ))}
          </select>
        </Field>
      )}
      {exam.examCenters?.length > 0 && (
        <Field label={t('Preferred exam centre')} required>
          <select className="input" value={value.preferredCenter || ''} disabled={disabled} onChange={(e) => onChange({ preferredCenter: e.target.value })}>
            <option value="">Select</option>
            {exam.examCenters.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      )}
      {exam.mediums?.length > 0 && (
        <Field label={t('Exam medium')} required>
          <select className="input" value={value.medium || ''} disabled={disabled} onChange={(e) => onChange({ medium: e.target.value })}>
            <option value="">Select</option>
            {exam.mediums.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
      )}
      {(exam.questions || []).map((q) => {
        const v = answers[q.key];
        return (
          <Field key={q.key} label={q.label} required={q.required} className={q.type === 'text' ? 'md:col-span-2' : ''}>
            {q.type === 'yesno' ? (
              <div className="flex gap-4 pt-1 text-sm">
                {([true, false] as const).map((b) => (
                  <label key={String(b)} className="flex items-center gap-1">
                    <input type="radio" name={`q_${q.key}`} checked={v === b} disabled={disabled} onChange={() => setAnswer(q.key, b)} />
                    {b ? 'Yes' : 'No'}
                  </label>
                ))}
              </div>
            ) : q.type === 'select' ? (
              <select className="input" value={String(v ?? '')} disabled={disabled} onChange={(e) => setAnswer(q.key, e.target.value)}>
                <option value="">Select</option>
                {q.options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : q.type === 'number' ? (
              <input className="input" type="number" value={v === undefined ? '' : String(v)} disabled={disabled} onChange={(e) => setAnswer(q.key, e.target.value === '' ? undefined : Number(e.target.value))} />
            ) : (
              <input className="input" value={String(v ?? '')} maxLength={500} disabled={disabled} onChange={(e) => setAnswer(q.key, e.target.value)} />
            )}
          </Field>
        );
      })}
    </div>
  );
}
