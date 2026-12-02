import { CATEGORIES } from '../models/constants.js';
import { AnswerKey } from '../models/AnswerKey.js';
import type { ExamDoc } from '../models/Exam.js';
import { Result } from '../models/Result.js';
import { HttpError } from '../utils/httpError.js';

type Category = (typeof CATEGORIES)[number];
const OPTIONS = /^[A-E](\/[A-E])*$/;
const BLANK = new Set(['', '-', '*', '.', '0', ' ']);

/** "ABCD…" or "A, B, A/C, X". Entries: one or more accepted options, or X for a dropped question. */
export function parseKey(text: string, count: number): string[] {
  const t = String(text).toUpperCase().trim();
  // Compact form "AB/CD" = A, B/C, D.
  const parts = /[,\n;\s]/.test(t) ? t.split(/[,\n;\s]+/).filter(Boolean) : t.match(/[A-E](?:\/[A-E])*|./g) || [];
  if (count && parts.length !== count) throw new HttpError(400, `The key has ${parts.length} answers but the exam has ${count} questions`);
  parts.forEach((p, i) => {
    if (p !== 'X' && !OPTIONS.test(p)) throw new HttpError(400, `Question ${i + 1}: "${p}" is not an option (A–E, A/C for more than one, X to drop)`);
  });
  return parts;
}

/** OMR responses, same layout as the key; '-' or blank for not attempted. */
export function parseResponses(text: string): string[] {
  const t = String(text).toUpperCase().trim();
  if (/[,;]/.test(t)) return t.split(/[,;]/).map((s) => s.trim());
  return /\s/.test(t) ? t.split(/\s+/) : t.split('');
}

export function scoreResponses(responses: string[], key: string[], marks: number, negative: number) {
  let correct = 0;
  let wrong = 0;
  let blank = 0;
  let raw = 0;
  key.forEach((k, i) => {
    const a = (responses[i] ?? '').trim();
    if (k === 'X') {
      // Dropped question: full marks to everyone.
      raw += marks;
      if (BLANK.has(a)) blank += 1;
      return;
    }
    if (BLANK.has(a)) blank += 1;
    else if (k.split('/').includes(a)) {
      correct += 1;
      raw += marks;
    } else {
      wrong += 1;
      raw -= negative;
    }
  });
  return { correct, wrong, blank, raw: round(raw) };
}

const round = (n: number) => Math.round(n * 100) / 100;
const stats = (xs: number[]) => {
  const mean = xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length || 1));
  return { mean, sd };
};

/** Z-score normalisation across shifts: each shift is rescaled to the mean and spread of all candidates. */
export function normalise(rows: { shift: string; raw: number }[]): number[] {
  const all = stats(rows.map((r) => r.raw));
  const byShift = new Map<string, number[]>();
  rows.forEach((r) => byShift.set(r.shift, [...(byShift.get(r.shift) || []), r.raw]));
  const s = new Map([...byShift].map(([k, v]) => [k, stats(v)]));
  return rows.map((r) => {
    const { mean, sd } = s.get(r.shift)!;
    return round(sd > 0 ? all.mean + (all.sd * (r.raw - mean)) / sd : r.raw - mean + all.mean);
  });
}

/** Cut-off that applies to a category: its own if set, else GEN. A reserved candidate also qualifies at the GEN cut-off. */
export function cutoffFor(exam: Pick<ExamDoc, 'cutoffs'>, category: string | null | undefined): number {
  const c = (exam.cutoffs || {}) as Partial<Record<Category, number>>;
  const gen = Number(c.GEN || 0);
  const own = category && category !== 'GEN' ? Number(c[category as Category] || 0) : 0;
  return own ? Math.min(own, gen || own) : gen;
}

type Row = { _id: unknown; shift: string; raw: number; dob?: Date | null; rollNo: string; category?: string | null };
const byMerit = (a: Row & { score: number }, b: Row & { score: number }) =>
  b.score - a.score || (a.dob ? new Date(a.dob).getTime() : Infinity) - (b.dob ? new Date(b.dob).getTime() : Infinity) || a.rollNo.localeCompare(b.rollNo);

/** Scores responses against the final key, normalises, ranks (score, then older candidate first) and applies cut-offs. */
export async function computeResults(exam: ExamDoc) {
  const results = await Result.find({ exam: exam._id });
  const needsKey = results.some((r) => r.responses && !r.absent);
  const key = needsKey ? await AnswerKey.findOne({ exam: exam._id, stage: 'final', publishedAt: { $exists: true } }) : null;
  if (needsKey && !key) throw new HttpError(400, 'Publish the final answer key before computing results from responses');
  const short = key ? results.filter((r) => !r.absent && r.responses && parseResponses(r.responses).length !== key.answers.length) : [];
  if (short.length) throw new HttpError(400, `${short.length} candidate(s) have responses that do not match the ${key!.answers.length}-question key (e.g. ${short[0].rollNo}); upload them again`);
  for (const r of results) {
    if (r.absent || !r.responses || !key) continue;
    r.set(scoreResponses(parseResponses(r.responses), key.answers, exam.marksPerQuestion ?? 1, exam.negativeMarks ?? 0));
  }
  const present = results.filter((r) => !r.absent && typeof r.raw === 'number') as unknown as (Row & { set: (v: object) => void })[];
  const norm = exam.normalisation === 'zscore' ? normalise(present) : present.map((p) => p.raw);
  const scored = present.map((p, i) => Object.assign(p, { score: norm[i] }));
  scored.sort(byMerit);
  const catRank = new Map<string, number>();
  scored.forEach((p, i) => {
    const cat = p.category || 'GEN';
    catRank.set(cat, (catRank.get(cat) || 0) + 1);
    p.set({ normalised: exam.normalisation === 'zscore' ? p.score : undefined, score: p.score, rank: i + 1, categoryRank: catRank.get(cat), qualified: p.score >= cutoffFor(exam, cat) });
  });
  for (const r of results) {
    if (r.absent || typeof r.raw !== 'number') r.set({ normalised: undefined, score: undefined, rank: undefined, categoryRank: undefined, qualified: false });
  }
  await Result.bulkSave(results);
  return {
    total: results.length,
    present: scored.length,
    absent: results.length - scored.length,
    qualified: scored.filter((p) => (p as unknown as { qualified: boolean }).qualified).length,
  };
}

/** Suggested cut-off per category: the score of the last candidate within vacancies × ratio (GEN counts the open merit list). */
export async function suggestCutoffs(exam: ExamDoc, ratio: number) {
  const rows = await Result.find({ exam: exam._id, absent: false, score: { $ne: null } }).sort({ score: -1 }).select('score category').lean();
  const vac = (exam.vacancies || {}) as Partial<Record<Category, number>>;
  return Object.fromEntries(
    CATEGORIES.map((c) => {
      const n = Math.ceil(Number(vac[c] || 0) * ratio);
      const list = c === 'GEN' ? rows : rows.filter((r) => r.category === c);
      return [c, n && list.length ? list[Math.min(n, list.length) - 1].score : null];
    }),
  );
}

export function objectionWindow(exam: Pick<ExamDoc, 'objectionStart' | 'objectionEnd'>, now = new Date()): boolean {
  return Boolean(exam.objectionStart && exam.objectionEnd && now >= exam.objectionStart && now <= exam.objectionEnd);
}
