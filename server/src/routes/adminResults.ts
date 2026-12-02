import { Router, type Request } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { requirePerm } from '../middleware/auth.js';
import { AnswerKey } from '../models/AnswerKey.js';
import { Application } from '../models/Application.js';
import { CATEGORIES } from '../models/constants.js';
import { Exam } from '../models/Exam.js';
import { Objection } from '../models/Objection.js';
import { Result } from '../models/Result.js';
import { audit, diff } from '../services/audit.js';
import { renderAnswerKey, renderMeritList } from '../services/pdf.js';
import { computeResults, cutoffFor, objectionWindow, parseKey, parseResponses, suggestCutoffs } from '../services/results.js';
import { parseCsv, toCsv } from '../utils/csv.js';
import { HttpError } from '../utils/httpError.js';

/* Answer keys, objections, score upload, normalisation, cut-offs, merit list and result publication. */
const r = Router();
const perm = requirePerm('exams');
const STAGES = ['provisional', 'final'] as const;

async function examOr404(req: Request) {
  const exam = await Exam.findById(req.params.id);
  if (!exam) throw new HttpError(404, 'Exam not found');
  return exam;
}
const stageOf = (req: Request) => z.enum(STAGES).parse(req.params.stage);
const notPublished = (exam: { resultPublished?: boolean }) => {
  if (exam.resultPublished) throw new HttpError(400, 'Result is published. Withdraw it first to make changes.');
};

r.get('/exams/:id/results-setup', perm, async (req, res) => {
  const exam = await examOr404(req);
  const [keys, objections, results] = await Promise.all([
    AnswerKey.find({ exam: exam._id }).lean(),
    Objection.aggregate([{ $match: { exam: exam._id, feeStatus: { $in: ['paid', 'not_required'] } } }, { $group: { _id: { q: '$questionNo', status: '$status' }, n: { $sum: 1 } } }]),
    Result.aggregate([{ $match: { exam: exam._id } }, { $group: { _id: null, uploaded: { $sum: 1 }, absent: { $sum: { $cond: ['$absent', 1, 0] } }, ranked: { $sum: { $cond: [{ $gt: ['$rank', 0] }, 1, 0] } }, qualified: { $sum: { $cond: ['$qualified', 1, 0] } } } }]),
  ]);
  const byQ = new Map<number, Record<string, number>>();
  for (const o of objections) byQ.set(o._id.q, { ...(byQ.get(o._id.q) || { pending: 0, accepted: 0, rejected: 0 }), [o._id.status]: o.n });
  res.json({
    exam,
    keys: Object.fromEntries(keys.map((k) => [k.stage, k])),
    objections: [...byQ].sort((a, b) => a[0] - b[0]).map(([questionNo, c]) => ({ questionNo, ...c })),
    results: results[0] || { uploaded: 0, absent: 0, ranked: 0, qualified: 0 },
    objectionWindowOpen: objectionWindow(exam),
  });
});

const perCat = z.object(Object.fromEntries(CATEGORIES.map((c) => [c, z.coerce.number().min(0).max(100000).optional().default(0)]))).partial();
r.patch('/exams/:id/result-settings', perm, async (req, res) => {
  const exam = await examOr404(req);
  const optDate = z.union([z.coerce.date(), z.literal('').transform(() => undefined), z.null().transform(() => undefined)]).optional();
  const body = z
    .object({
      questionCount: z.coerce.number().int().min(0).max(1000),
      marksPerQuestion: z.coerce.number().min(0).max(100),
      negativeMarks: z.coerce.number().min(0).max(100),
      objectionStart: optDate,
      objectionEnd: optDate,
      objectionFee: z.coerce.number().min(0).max(100000),
      normalisation: z.enum(['none', 'zscore']),
      cutoffs: perCat,
      vacancies: perCat,
    })
    .partial()
    .refine((b) => !b.objectionStart || !b.objectionEnd || b.objectionEnd >= b.objectionStart, { message: 'Objection end must be on or after the start', path: ['objectionEnd'] })
    .parse(req.body);
  if (['questionCount', 'marksPerQuestion', 'negativeMarks', 'normalisation', 'cutoffs'].some((k) => k in body)) notPublished(exam);
  if (body.questionCount !== undefined && body.questionCount !== exam.questionCount) {
    // Drafts can be replaced after the count changes; a published key fixes the count.
    const key = await AnswerKey.findOne({ exam: exam._id, publishedAt: { $exists: true } }).select('answers');
    if (key && key.answers.length !== body.questionCount) throw new HttpError(400, `The published answer key has ${key.answers.length} questions`);
  }
  const before = exam.toObject();
  exam.set(body);
  await exam.save();
  // Ranks from older scoring settings must be computed again before publishing.
  const scoring = ['questionCount', 'marksPerQuestion', 'negativeMarks', 'normalisation', 'cutoffs'] as const;
  const norm = (v: unknown) => (v && typeof v === 'object' ? CATEGORIES.map((c) => Number((v as Record<string, unknown>)[c] || 0)) : (v ?? null));
  const after = exam.toObject();
  if (scoring.some((k) => k in body && JSON.stringify(norm(before[k])) !== JSON.stringify(norm(after[k])))) {
    await Result.updateMany({ exam: exam._id }, { $unset: { rank: 1, categoryRank: 1, qualified: 1, score: 1, normalised: 1 } });
  }
  await audit(req, { action: 'results.settings', entity: 'exam', entityId: exam._id, summary: `Result settings for ${exam.advtNo}`, changes: diff(before, exam.toObject(), Object.keys(body)) });
  res.json({ exam });
});

r.put('/exams/:id/answer-key/:stage', perm, async (req, res) => {
  const exam = await examOr404(req);
  const stage = stageOf(req);
  const body = z.object({ answers: z.string().min(1).max(20000), notes: z.string().max(2000).optional().default('') }).parse(req.body);
  const answers = parseKey(body.answers, exam.questionCount);
  if (stage === 'provisional' && (await Objection.exists({ exam: exam._id }))) throw new HttpError(400, 'Objections have been received; make changes in the final key instead');
  if (stage === 'final') notPublished(exam);
  const prev = await AnswerKey.findOne({ exam: exam._id, stage });
  const key = await AnswerKey.findOneAndUpdate({ exam: exam._id, stage }, { answers, notes: body.notes }, { upsert: true, returnDocument: 'after' });
  if (!exam.questionCount) await Exam.updateOne({ _id: exam._id }, { questionCount: answers.length });
  const changed = answers.map((a, i) => [i + 1, prev?.answers[i], a] as const).filter(([, a, b]) => a !== b);
  await audit(req, { action: `answerKey.${stage}.save`, entity: 'exam', entityId: exam._id, summary: `${stage} key saved (${answers.length} questions${prev ? `, ${changed.length} changed` : ''})`, changes: prev ? Object.fromEntries(changed.slice(0, 50).map(([q, a, b]) => [`Q${q}`, { from: a, to: b }])) : undefined });
  res.json({ key });
});

r.post('/exams/:id/answer-key/:stage/publish', perm, async (req, res) => {
  const exam = await examOr404(req);
  const stage = stageOf(req);
  const key = await AnswerKey.findOne({ exam: exam._id, stage });
  if (!key?.answers.length) throw new HttpError(400, `Save the ${stage} key first`);
  if (stage === 'final') {
    if (!(await AnswerKey.exists({ exam: exam._id, stage: 'provisional', publishedAt: { $exists: true } }))) throw new HttpError(400, 'Publish the provisional key and take objections first');
    if (objectionWindow(exam)) throw new HttpError(400, 'The objection window is still open');
    if (exam.objectionEnd && new Date() <= exam.objectionEnd) throw new HttpError(400, 'The objection window has not closed yet');
    const open = await Objection.countDocuments({ exam: exam._id, status: 'pending', feeStatus: { $in: ['paid', 'not_required'] } });
    if (open) throw new HttpError(400, `${open} objection(s) are still undecided`);
  }
  if (exam.questionCount && key.answers.length !== exam.questionCount) throw new HttpError(400, `The ${stage} key has ${key.answers.length} answers but the exam has ${exam.questionCount} questions; save it again`);
  key.set({ publishedAt: new Date(), publishedBy: req.user._id });
  await key.save();
  await audit(req, { action: `answerKey.${stage}.publish`, entity: 'exam', entityId: exam._id, summary: `${stage} answer key published for ${exam.advtNo}` });
  res.json({ key });
});

r.get('/exams/:id/answer-key/:stage.pdf', perm, async (req, res) => {
  const exam = await examOr404(req);
  const stage = stageOf(req);
  const [key, prov] = await Promise.all([AnswerKey.findOne({ exam: exam._id, stage }), AnswerKey.findOne({ exam: exam._id, stage: 'provisional' })]);
  if (!key) throw new HttpError(404, 'No key saved');
  res.type('application/pdf').attachment(`${stage}-answer-key-${exam.advtNo.replace(/[^A-Za-z0-9]/g, '')}.pdf`).send(await renderAnswerKey(exam.toObject(), stage, key.answers, keyChanges(prov?.answers, key.answers, stage)));
});

export function keyChanges(prov: string[] | undefined, final: string[], stage: string) {
  if (stage !== 'final' || !prov) return [];
  return final.map((to, i) => ({ q: i + 1, from: prov[i] ?? '-', to })).filter((c) => c.from !== c.to);
}

r.get('/exams/:id/objections', perm, async (req, res) => {
  const exam = await examOr404(req);
  const q = req.query.questionNo ? Number(req.query.questionNo) : undefined;
  const list = await Objection.find({ exam: exam._id, ...(q ? { questionNo: q } : {}), feeStatus: { $in: ['paid', 'not_required', 'refunded'] } })
    .sort({ questionNo: 1, createdAt: 1 })
    .limit(500)
    .populate('application', 'applicationNo rollNo')
    .lean();
  res.json({ objections: list });
});

// Decides every received objection on one question; accepting can revise that question in the final key.
r.post('/exams/:id/objections/decide', perm, async (req, res) => {
  const exam = await examOr404(req);
  notPublished(exam);
  const body = z.object({ questionNo: z.coerce.number().int().min(1), status: z.enum(['accepted', 'rejected']), response: z.string().trim().min(3).max(1000), revisedAnswer: z.string().trim().toUpperCase().optional() }).parse(req.body);
  if (await AnswerKey.exists({ exam: exam._id, stage: 'final', publishedAt: { $exists: true } })) throw new HttpError(400, 'The final key is already published');
  const prov = await AnswerKey.findOne({ exam: exam._id, stage: 'provisional' });
  if (!prov || body.questionNo > prov.answers.length) throw new HttpError(400, 'No such question in the provisional key');
  let revised: string | undefined;
  if (body.status === 'accepted' && body.revisedAnswer) [revised] = parseKey(body.revisedAnswer, 1);
  // Without a revision (or on rejection) the question goes back to the provisional answer, undoing an earlier acceptance.
  const final = await AnswerKey.findOne({ exam: exam._id, stage: 'final' });
  if (revised || final) {
    const k = final || new AnswerKey({ exam: exam._id, stage: 'final', answers: [...prov.answers] });
    k.answers = k.answers.map((a, i) => (i === body.questionNo - 1 ? (revised ?? prov.answers[i]) : a));
    await k.save();
  }
  const out = await Objection.updateMany(
    { exam: exam._id, questionNo: body.questionNo, feeStatus: { $in: ['paid', 'not_required'] } },
    { status: body.status, response: body.response, decidedBy: req.user._id, decidedAt: new Date() },
  );
  await audit(req, { action: 'objection.decide', entity: 'exam', entityId: exam._id, summary: `Q${body.questionNo} objections ${body.status} (${out.modifiedCount})${revised ? `; final key answer ${prov.answers[body.questionNo - 1]} → ${revised}` : ''}` });
  res.json({ updated: out.modifiedCount, revised });
});

// CSV: rollNo plus score or responses; optional shift and absent (Y/N).
r.post('/exams/:id/scores', perm, async (req, res) => {
  const exam = await examOr404(req);
  notPublished(exam);
  const body = z.object({ csv: z.string().min(1).max(20_000_000), dryRun: z.boolean().optional().default(false) }).parse(req.body);
  const [head, ...rows] = parseCsv(body.csv).filter((x) => x.some((c) => c.trim()));
  const cols = (head || []).map((h) => h.trim().toLowerCase().replace(/[^a-z]/g, ''));
  const at = (n: string) => cols.indexOf(n);
  const [iRoll, iScore, iResp, iShift, iAbsent] = [at('rollno'), at('score'), at('responses'), at('shift'), at('absent')];
  if (iRoll < 0 || (iScore < 0 && iResp < 0 && iAbsent < 0)) throw new HttpError(400, 'CSV needs a rollNo column and a score or responses column (optional: shift, absent)');
  const typed = rows.map((x) => x[iRoll]?.trim()).filter(Boolean) as string[];
  const apps = await Application.find({ exam: exam._id, rollNo: { $in: [...new Set([...typed, ...typed.map((t) => t.toUpperCase())])] } }).select('rollNo category snapshot.personal snapshot.user').lean();
  // Match roll numbers case-insensitively but store them exactly as issued.
  const byRoll = new Map(apps.map((a) => [String(a.rollNo).toUpperCase(), a]));
  const errors: string[] = [];
  const ops = [];
  const seen = new Set<string>();
  const kept: typeof apps = [];
  for (const [n, row] of rows.entries()) {
    const roll = row[iRoll]?.trim().toUpperCase();
    const app = roll ? byRoll.get(roll) : undefined;
    if (!app) {
      errors.push(`Line ${n + 2}: roll number ${roll || '(blank)'} not found in this exam`);
      continue;
    }
    if (seen.has(roll)) {
      errors.push(`Line ${n + 2}: roll number ${roll} repeated`);
      continue;
    }
    seen.add(roll);
    const absent = iAbsent >= 0 && /^(y|yes|1|true|a|absent)$/i.test(row[iAbsent]?.trim() || '');
    const scoreText = iScore >= 0 ? row[iScore]?.trim() : '';
    const responses = iResp >= 0 ? row[iResp]?.trim() : '';
    const raw = scoreText ? Number(scoreText) : undefined;
    if (!absent && scoreText && !Number.isFinite(raw)) {
      errors.push(`Line ${n + 2}: score "${scoreText}" is not a number`);
      continue;
    }
    if (!absent && !scoreText && !responses) {
      errors.push(`Line ${n + 2}: no score or responses (mark absent=Y if the candidate did not appear)`);
      continue;
    }
    if (responses && exam.questionCount && parseResponses(responses).length !== exam.questionCount) {
      errors.push(`Line ${n + 2}: ${roll} responses do not have ${exam.questionCount} answers`);
      continue;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p: any = (app as any).snapshot?.personal || {};
    const set = {
      exam: exam._id,
      rollNo: app.rollNo,
      name: [p.surname, p.firstName, p.middleName].filter(Boolean).join(' ') || (app as { snapshot?: { user?: { name?: string } } }).snapshot?.user?.name,
      category: app.category,
      female: p.gender === 'female',
      pwd: Boolean(p.isPwD),
      dob: p.dob,
      shift: (iShift >= 0 && row[iShift]?.trim()) || '1',
      absent,
      ...(responses ? { responses } : {}),
      raw: absent ? undefined : raw,
    };
    kept.push(app);
    ops.push({ updateOne: { filter: { application: app._id }, update: { $set: set, $unset: { rank: 1, categoryRank: 1, qualified: 1, score: 1, normalised: 1, ...(responses ? {} : { responses: 1, correct: 1, wrong: 1, blank: 1 }) } }, upsert: true } });
  }
  if (!body.dryRun && ops.length) {
    // A roll number reassigned to another application leaves the old holder's row behind; drop it.
    await Result.deleteMany({ exam: exam._id, rollNo: { $in: kept.map((a) => String(a.rollNo)) }, application: { $nin: kept.map((a) => a._id) } });
    await Result.bulkWrite(ops);
    // Any change (e.g. a candidate now absent) shifts everyone's ranks; compute again before publishing.
    await Result.updateMany({ exam: exam._id }, { $unset: { rank: 1, categoryRank: 1, qualified: 1, score: 1, normalised: 1 } });
    await audit(req, { action: 'results.upload', entity: 'exam', entityId: exam._id, summary: `Uploaded ${ops.length} score row(s) for ${exam.advtNo}${errors.length ? `, ${errors.length} rejected` : ''}` });
  }
  res.json({ saved: body.dryRun ? 0 : ops.length, valid: ops.length, errors: errors.slice(0, 200), errorCount: errors.length });
});

r.post('/exams/:id/results/compute', perm, async (req, res) => {
  const exam = await examOr404(req);
  notPublished(exam);
  const out = await computeResults(exam);
  await audit(req, { action: 'results.compute', entity: 'exam', entityId: exam._id, summary: `Results computed: ${out.present} present, ${out.qualified} qualified (${exam.normalisation === 'zscore' ? 'z-score normalised' : 'raw scores'})` });
  res.json(out);
});

r.get('/exams/:id/cutoff-suggestion', perm, async (req, res) => {
  const exam = await examOr404(req);
  const ratio = z.coerce.number().min(0.1).max(50).default(1).parse(req.query.ratio ?? 1);
  res.json({ ratio, suggestion: await suggestCutoffs(exam, ratio) });
});

r.post('/exams/:id/results/publish', perm, async (req, res) => {
  const exam = await examOr404(req);
  const { published } = z.object({ published: z.boolean() }).parse(req.body);
  if (published && !(await Result.exists({ exam: exam._id, rank: { $gt: 0 } }))) throw new HttpError(400, 'Upload scores and compute results first');
  if (published) {
    const [rolled, scored] = await Promise.all([Application.find({ exam: exam._id, rollNo: { $type: 'string' } }).distinct('_id'), Result.find({ exam: exam._id }).distinct('application')]);
    const have = new Set(scored.map(String));
    const missing = rolled.filter((id) => !have.has(String(id))).length;
    if (missing) throw new HttpError(400, `${missing} candidate(s) with a roll number have no score row; upload them (absent=Y if they did not appear) first`);
  }
  if (published && (await Result.exists({ exam: exam._id, absent: false, rank: { $exists: false } }))) throw new HttpError(400, 'Some scores were uploaded or settings changed after the last computation; compute results again first');
  exam.set({ resultPublished: published, resultPublishedAt: published ? new Date() : undefined });
  await exam.save();
  await audit(req, { action: published ? 'results.publish' : 'results.withdraw', entity: 'exam', entityId: exam._id, summary: `Result ${published ? 'published' : 'withdrawn'} for ${exam.advtNo}` });
  res.json({ exam });
});

const resultFilter = (examId: Types.ObjectId, q: Request['query']) => ({
  exam: examId,
  ...(q.category ? { category: z.enum(CATEGORIES).parse(q.category) } : {}),
  ...(q.qualified === 'true' ? { qualified: true } : q.qualified === 'false' ? { qualified: { $ne: true } } : {}),
  ...(q.q ? { rollNo: String(q.q).toUpperCase() } : {}),
});

r.get('/exams/:id/results', perm, async (req, res) => {
  const exam = await examOr404(req);
  const page = Math.max(1, Number(req.query.page) || 1);
  const filter = resultFilter(exam._id, req.query);
  const [rows, total] = await Promise.all([
    Result.find(filter).sort({ absent: 1, rank: 1, rollNo: 1 }).skip((page - 1) * 50).limit(50).select('-responses').lean(),
    Result.countDocuments(filter),
  ]);
  res.json({ results: rows, total, page, pages: Math.ceil(total / 50) });
});

r.get('/exams/:id/results.csv', perm, async (req, res) => {
  const exam = await examOr404(req);
  const rows = await Result.find(resultFilter(exam._id, req.query)).sort({ absent: 1, rank: 1, rollNo: 1 }).lean();
  const csv = toCsv(
    ['Rank', 'Category rank', 'Roll No.', 'Name', 'Category', 'Female', 'PwD', 'Shift', 'Absent', 'Correct', 'Wrong', 'Not attempted', 'Raw', 'Normalised', 'Score', 'Cut-off', 'Qualified'],
    rows.map((x) => [x.rank, x.categoryRank, x.rollNo, x.name, x.category, x.female ? 'Y' : '', x.pwd ? 'Y' : '', x.shift, x.absent ? 'Y' : '', x.correct, x.wrong, x.blank, x.raw, x.normalised, x.score, cutoffFor(exam, x.category), x.qualified ? 'Y' : 'N']),
  );
  res.type('text/csv').attachment(`results-${exam.advtNo.replace(/[^A-Za-z0-9]/g, '')}.csv`).send(csv);
});

export async function meritListPdf(exam: InstanceType<typeof Exam>) {
  const rows = await Result.find({ exam: exam._id, qualified: true }).sort({ rank: 1 }).limit(50000).lean();
  const cutoffs = Object.fromEntries(CATEGORIES.map((c) => [c, cutoffFor(exam, c)]));
  return renderMeritList(exam.toObject(), rows, cutoffs);
}

r.get('/exams/:id/merit-list.pdf', perm, async (req, res) => {
  const exam = await examOr404(req);
  res.type('application/pdf').attachment(`merit-list-${exam.advtNo.replace(/[^A-Za-z0-9]/g, '')}.pdf`).send(await meritListPdf(exam));
});

export default r;
