import { useEffect, useRef, useState } from 'react';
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

/** Text input that saves on blur or after a pause, so each keystroke does not trigger a save. */
function LazyInput({ value, onCommit, type = 'text', disabled }: { value: string; onCommit: (v: string) => void; type?: string; disabled?: boolean }) {
  const [v, setV] = useState(value);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!focused.current) setV(value);
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const commit = (x: string) => {
    clearTimeout(timer.current);
    if (x.trim() !== value.trim()) onCommit(x.trim());
  };
  return (
    <input
      className="input"
      type={type}
      maxLength={500}
      value={v}
      disabled={disabled}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        commit(v);
      }}
      onChange={(e) => {
        const x = e.target.value;
        setV(x);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => commit(x), 1000);
      }}
    />
  );
}

export function ApplicationChoices({ exam, value, onChange, disabled }: { exam: Exam; value: Choices; onChange: (patch: Choices) => void; disabled?: boolean }) {
  const t = useT();
  const answers = value.answers || {};
  // Only the changed answer is sent ('' clears it), so a save made from an older render cannot drop other answers.
  const setAnswer = (key: string, v: Answer | undefined) => onChange({ answers: { [key]: v ?? '' } });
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
              <LazyInput type="number" value={v === undefined ? '' : String(v)} disabled={disabled} onCommit={(x) => setAnswer(q.key, x === '' ? undefined : Number(x))} />
            ) : (
              <LazyInput value={String(v ?? '')} disabled={disabled} onCommit={(x) => setAnswer(q.key, x)} />
            )}
          </Field>
        );
      })}
    </div>
  );
}
