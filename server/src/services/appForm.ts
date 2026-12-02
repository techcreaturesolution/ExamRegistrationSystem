import { z } from 'zod';
import type { ExamDoc } from '../models/Exam.js';
import { HttpError } from '../utils/httpError.js';

export const formSchema = z.object({
  preferredCenter: z.string().trim().max(80).optional(),
  postCode: z.string().trim().max(40).optional(),
  medium: z.string().trim().max(40).optional(),
  answers: z.record(z.string(), z.union([z.string().max(500), z.number(), z.boolean()])).optional(),
});
export type FormInput = z.infer<typeof formSchema>;
type Exam = Pick<ExamDoc, 'examCenters' | 'posts' | 'mediums' | 'questions'>;
type Answer = string | number | boolean;

export const endOfDay = (d?: Date | null) => (d ? new Date(new Date(d).setUTCHours(23, 59, 59, 999)) : null);

/** Validates the parts of the form that come from the advertisement (centre, post, medium, extra questions). */
export function cleanForm(exam: Exam, input: FormInput) {
  const out: { preferredCenter?: string; postCode?: string; postName?: string; medium?: string; answers?: Record<string, Answer> } = {};
  if (input.preferredCenter !== undefined) {
    if (input.preferredCenter && exam.examCenters.length && !exam.examCenters.includes(input.preferredCenter)) throw new HttpError(400, 'Choose an exam centre from the list');
    out.preferredCenter = input.preferredCenter;
  }
  if (input.postCode !== undefined) {
    const post = exam.posts.find((p) => p.code === input.postCode);
    if (input.postCode && !post) throw new HttpError(400, 'Choose a post from the list');
    out.postCode = post?.code || '';
    out.postName = post?.name || '';
  } else if (exam.posts.length === 1) {
    out.postCode = exam.posts[0].code;
    out.postName = exam.posts[0].name;
  }
  if (input.medium !== undefined) {
    if (input.medium && !exam.mediums.includes(input.medium)) throw new HttpError(400, 'Choose an exam medium from the list');
    out.medium = input.medium;
  }
  if (input.answers) {
    const answers: Record<string, Answer> = {};
    for (const q of exam.questions) {
      const v = input.answers[q.key];
      if (v === undefined || v === '') continue;
      if (q.type === 'yesno' && typeof v !== 'boolean') throw new HttpError(400, `Answer Yes or No: ${q.label}`);
      if (q.type === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) throw new HttpError(400, `Enter a number: ${q.label}`);
      if (q.type === 'select' && !q.options.includes(String(v))) throw new HttpError(400, `Choose an option: ${q.label}`);
      answers[q.key] = q.type === 'text' ? String(v).trim() : v;
    }
    out.answers = answers;
  }
  return out;
}

/** Missing choices that block confirming or correcting an application. */
export function formGaps(exam: Exam, app: { preferredCenter?: string | null; postCode?: string | null; medium?: string | null; answers?: Record<string, unknown> | null }): string[] {
  const gaps: string[] = [];
  if (exam.examCenters.length && !app.preferredCenter) gaps.push('Select a preferred exam centre');
  if (exam.posts.length > 1 && !app.postCode) gaps.push('Select the post you are applying for');
  if (exam.mediums.length && !app.medium) gaps.push('Select the exam medium');
  for (const q of exam.questions) {
    const v = app.answers?.[q.key];
    if (q.required && (v === undefined || v === '')) gaps.push(`Answer: ${q.label}`);
  }
  return gaps;
}
