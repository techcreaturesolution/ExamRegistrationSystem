import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { CATEGORY_LABELS, EDU_LABELS } from '../models/constants.js';
import { Document } from '../models/Document.js';

// Applications are read through their frozen `snapshot` (schema-less), so the renderers take loose records.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;
type Doc = PDFKit.PDFDocument;
type Img = Record<'photo' | 'signature' | 'thumb', Buffer | null>;
export type PdfKind = 'application' | 'challan' | 'call-letter' | 'hall-ticket' | 'receipt' | 'result';

const M = 36; // page margin (pt)
const W = 595.28 - 2 * M; // A4 content width
const fmtDate = (d: unknown): string => (d ? new Date(d as string).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-');
const inr = (n: unknown): string => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;
const fullName = (p: Loose = {}): string => [p.surname, p.firstName, p.middleName].filter(Boolean).join(' ');
const addr = (a: Loose = {}): string => [a.line1, a.line2, a.village, a.taluka, a.district, a.state, a.pincode].filter(Boolean).join(', ');

/** Short tamper-evident code printed as QR on every document; checked by GET /public/verify/:code. */
export const verifyCode = (app: Loose): string => `${app.applicationNo}-${crypto.createHmac('sha256', env.jwtSecret).update(`verify:${app._id}`).digest('hex').slice(0, 10)}`;
export const verifyUrl = (app: Loose): string => `${env.publicUrl}/verify/${verifyCode(app)}`;

async function images(app: Loose): Promise<Img> {
  const ids = Object.values(app.snapshot?.documents || {}).filter(Boolean);
  const docs = await Document.find({ _id: { $in: ids } }).select('+data mime');
  const byId = Object.fromEntries(docs.map((d) => [String(d._id), d]));
  const pick = (k: string): Buffer | null => {
    const d = byId[app.snapshot?.documents?.[k]];
    return d && ['image/jpeg', 'image/png'].includes(d.mime) ? d.data : null;
  };
  return { photo: pick('photo'), signature: pick('signature'), thumb: pick('thumb') };
}

function newDoc(title: string): Doc {
  return new PDFDocument({ size: 'A4', margin: M, info: { Title: title, Author: env.orgName }, bufferPages: true });
}

function header(doc: Doc, exam: Loose, title: string) {
  doc.font('Helvetica-Bold').fontSize(15).text(env.orgName.toUpperCase(), M, M, { width: W, align: 'center' });
  doc.font('Helvetica').fontSize(10).text(`${exam.title} - Advt. No. ${exam.advtNo}`, { width: W, align: 'center' });
  doc.moveDown(0.3).font('Helvetica-Bold').fontSize(12).text(title, { width: W, align: 'center', underline: true });
  const y = doc.y + 6;
  doc.moveTo(M, y).lineTo(M + W, y).lineWidth(1).stroke();
  doc.y = y + 8;
}

function section(doc: Doc, label: string) {
  ensure(doc, 40);
  doc.x = M;
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#000').text(label, M, doc.y + 4, { width: W });
  doc.moveDown(0.2);
}

function ensure(doc: Doc, h: number) {
  if (doc.y + h > doc.page.height - M - 20) doc.addPage();
}

/** Bordered two-column key/value table; `pairs` per row (1 or 2). */
function kv(doc: Doc, rows: [string, unknown][], { x = M, width = W, pairs = 1, keyW = 0.4 } = {}) {
  const colW = width / pairs;
  const kW = colW * keyW;
  doc.fontSize(8.5);
  for (let i = 0; i < rows.length; i += pairs) {
    const cells = rows.slice(i, i + pairs);
    const h = Math.max(16, ...cells.map(([k, v]) => Math.max(doc.font('Helvetica-Bold').heightOfString(String(k), { width: kW - 8 }), doc.font('Helvetica').heightOfString(String(v ?? '-'), { width: colW - kW - 8 })) + 8));
    ensure(doc, h);
    const y = doc.y;
    cells.forEach(([k, v], j) => {
      const cx = x + j * colW;
      doc.rect(cx, y, kW, h).fillAndStroke('#f1f5f9', '#64748b');
      doc.rect(cx + kW, y, colW - kW, h).stroke('#64748b');
      doc.fillColor('#000').font('Helvetica-Bold').text(String(k), cx + 4, y + 4, { width: kW - 8 });
      doc.font('Helvetica').text(String(v ?? '-'), cx + kW + 4, y + 4, { width: colW - kW - 8 });
    });
    doc.y = y + h;
  }
  doc.x = M;
}

function grid(doc: Doc, head: string[], rows: unknown[][], widths: number[]) {
  const total = widths.reduce((a, b) => a + b, 0);
  const ws = widths.map((w) => (w / total) * W);
  const draw = (cells: unknown[], bold: boolean) => {
    doc.fontSize(8).font(bold ? 'Helvetica-Bold' : 'Helvetica');
    const h = Math.max(15, ...cells.map((c, i) => doc.heightOfString(String(c ?? '-'), { width: ws[i] - 6 }) + 6));
    ensure(doc, h);
    const y = doc.y;
    let cx = M;
    cells.forEach((c, i) => {
      if (bold) doc.rect(cx, y, ws[i], h).fillAndStroke('#f1f5f9', '#64748b');
      else doc.rect(cx, y, ws[i], h).stroke('#64748b');
      doc.fillColor('#000').text(String(c ?? '-'), cx + 3, y + 3, { width: ws[i] - 6 });
      cx += ws[i];
    });
    doc.y = y + h;
  };
  draw(head, true);
  rows.forEach((r) => draw(r, false));
  doc.x = M;
}

function imageBox(doc: Doc, buf: Buffer | null, x: number, y: number, w: number, h: number, label: string) {
  doc.rect(x, y, w, h).stroke('#64748b');
  if (buf) {
    try {
      doc.image(buf, x + 2, y + 2, { fit: [w - 4, h - 4], align: 'center', valign: 'center' });
    } catch {
      /* unreadable image: leave the box empty */
    }
  }
  doc.font('Helvetica').fontSize(7).fillColor('#000').text(label, x, y + h + 2, { width: w, align: 'center' });
}

function toBuffer(doc: Doc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

function applicationBody(doc: Doc, app: Loose, img: Img) {
  const s = app.snapshot || {};
  const p = s.personal || {};
  header(doc, app.exam, 'Application Form');
  const top = doc.y;
  kv(
    doc,
    [
      ['Application No.', app.applicationNo],
      ['Confirmation No.', app.confirmationNo || 'Not confirmed'],
      ['OTR No.', s.user?.registrationNo],
      ['Post', app.postName || app.exam.postName],
      ...(app.medium ? [['Exam medium', app.medium] as [string, string]] : []),
      ['Category', CATEGORY_LABELS[app.category] || app.category],
      ['Preferred centre', app.preferredCenter],
      ['Fee', app.feeStatus === 'not_required' ? 'Exempted' : `${inr(app.feeAmount)} - ${app.feeStatus === 'paid' ? `Paid (${app.paymentRef})` : 'Pending'}`],
      ...(app.lateFee ? [['Late fee (included)', inr(app.lateFee)] as [string, string]] : []),
      ['Status', app.status.toUpperCase()],
      ...(app.corrections ? [['Corrected', `${app.corrections} time(s), last on ${fmtDate(app.correctedAt)}`] as [string, string]] : []),
    ],
    { width: W - 120 },
  );
  const end = doc.y;
  const bx = M + W - 110;
  imageBox(doc, img.photo, bx, top, 110, 130, 'Photograph');
  imageBox(doc, img.signature, bx, top + 145, 110, 40, 'Signature');
  doc.y = Math.max(end, top + 200);

  const answers = ((s.questions || app.exam.questions || []) as Loose[]).filter((q) => app.answers?.[q.key] !== undefined).map((q) => [q.label, typeof app.answers[q.key] === 'boolean' ? (app.answers[q.key] ? 'Yes' : 'No') : String(app.answers[q.key])] as [string, string]);
  if (answers.length) {
    section(doc, 'Advertisement-specific details');
    kv(doc, answers, { keyW: 0.55 });
  }

  section(doc, 'Personal details');
  kv(
    doc,
    [
      ['Full name', fullName(p)],
      ['Date of birth', fmtDate(p.dob)],
      ["Father's / Husband's name", p.fatherName],
      ["Mother's name", p.motherName],
      ['Gender', p.gender],
      ['Marital status', p.maritalStatus],
      ['Mobile', s.user?.mobile],
      ['Email', s.user?.email],
      ['Caste certificate', p.casteCertificateNo || '-'],
      ['PwD', p.isPwD ? `Yes - ${p.disabilityType || ''} ${p.disabilityPercent ? `${p.disabilityPercent}%` : ''}` : 'No'],
      ['Ex-serviceman', p.isExServiceman ? 'Yes' : 'No'],
      ['Domicile', p.isDomicile ? p.domicileState || 'Yes' : 'No'],
      ['Identification mark', p.identificationMark],
      ['ID proof', [p.idProofType, p.idProofNumber].filter(Boolean).join(' ') || '-'],
    ],
    { pairs: 2 },
  );
  section(doc, 'Address');
  kv(doc, [
    ['Correspondence', addr(s.address?.correspondence)],
    ['Permanent', s.address?.permanentSameAsCorrespondence ? 'Same as correspondence' : addr(s.address?.permanent)],
  ], { keyW: 0.2 });
  section(doc, 'Educational qualification');
  grid(
    doc,
    ['Level', 'Course / Subject', 'Board / University', 'Seat No.', 'Passing', 'Result', 'Attempts'],
    (s.education || []).map((e: Loose) => [
      EDU_LABELS[e.level] || e.level,
      [e.courseName, e.subject].filter(Boolean).join(' / '),
      e.boardUniversity,
      e.seatNo,
      [e.passingMonth, e.passingYear].filter(Boolean).join('/'),
      e.resultType === 'cgpa' ? `CGPA ${e.cgpa}` : e.resultType === 'grade' ? `Grade ${e.grade}` : `${e.marksObtained ?? ''}/${e.totalMarks ?? ''} (${e.percentage ?? '-'}%)`,
      e.attempts,
    ]),
    [1.3, 2, 2, 1, 0.9, 1.6, 0.8],
  );
  if (s.experience?.length) {
    section(doc, 'Experience');
    grid(doc, ['Employer', 'Designation', 'From', 'To'], s.experience.map((e: Loose) => [e.employer, e.designation, fmtDate(e.fromDate), e.currentlyWorking ? 'Present' : fmtDate(e.toDate)]), [3, 2, 1, 1]);
  }
  section(doc, 'Declaration');
  doc.font('Helvetica').fontSize(8).text('I hereby declare that all the information given in this application is true, complete and correct to the best of my knowledge and belief. I understand that if any information is found false or incorrect, my candidature is liable to be cancelled.', { width: W });
  ensure(doc, 120);
  const y = doc.y + 8;
  imageBox(doc, img.thumb, M, y, 70, 75, 'Left thumb impression');
  imageBox(doc, img.signature, M + W - 130, y + 30, 130, 45, 'Signature of candidate');
  doc.font('Helvetica').fontSize(8).text(`Confirmed on: ${fmtDate(app.confirmedAt)}`, M + 100, y + 60);
  doc.y = y + 100;
}

function challanBody(doc: Doc, app: Loose) {
  header(doc, app.exam, 'Fee Payment Challan');
  for (const copy of ['Bank copy', 'Office copy', 'Candidate copy']) {
    ensure(doc, 200);
    const top = doc.y;
    doc.font('Helvetica-Bold').fontSize(9).text(copy.toUpperCase(), M, top + 4, { width: W, align: 'center' });
    doc.y = top + 18;
    kv(
      doc,
      [
        ['Challan No.', app.challanNo],
        ['Advt. No.', app.exam.advtNo],
        ['Confirmation No.', app.confirmationNo],
        ['Name', fullName(app.snapshot?.personal)],
        ['Category', CATEGORY_LABELS[app.category] || app.category],
        ['Amount', inr(app.feeAmount)],
        ['Last date', fmtDate(app.exam.feeLastDate || app.exam.applyEnd)],
        ['Bank ref. / Date', ''],
      ],
      { pairs: 2, x: M + 6, width: W - 12, keyW: 0.38 },
    );
    doc.font('Helvetica').fontSize(7).text('Cashier signature & stamp', M, doc.y + 14, { width: W - 10, align: 'right' });
    const bottom = doc.y + 6;
    doc.save().dash(3, { space: 2 }).rect(M, top, W, bottom - top).stroke('#000').undash().restore();
    doc.y = bottom + 10;
  }
  doc.font('Helvetica').fontSize(8).text(`Status: ${app.feeStatus === 'paid' ? `Fee received (${app.paymentMode || 'challan'}, ref. ${app.paymentRef}, ${fmtDate(app.paidAt)})` : 'Fee not received yet.'}`, M, doc.y);
}

function callLetterBody(doc: Doc, app: Loose, img: Img) {
  const p = app.snapshot?.personal || {};
  header(doc, app.exam, 'Hall Ticket / Call Letter');
  const top = doc.y;
  kv(
    doc,
    [
      ['Roll No.', app.rollNo],
      ['Candidate name', fullName(p)],
      ['Date of birth', fmtDate(p.dob)],
      ['Category', CATEGORY_LABELS[app.category] || app.category],
      ['Application No.', app.applicationNo],
      ['Post', app.postName || app.exam.postName],
      ...(app.medium ? ([['Medium', app.medium]] as [string, unknown][]) : []),
      ['Exam date', fmtDate(app.exam.examDate)],
      ...(app.exam.examTime ? ([['Exam time', app.exam.examTime]] as [string, unknown][]) : []),
      ['Reporting time', app.reportingTime || app.exam.reportingTime],
      ...(app.exam.gateCloseTime ? ([['Gate closes at', app.exam.gateCloseTime]] as [string, unknown][]) : []),
      ['Exam centre', app.examCenter],
      ['Centre address', app.examCenterAddress],
      ...(app.seatNo ? ([['Seat No.', app.seatNo]] as [string, unknown][]) : []),
    ],
    { width: W - 120 },
  );
  imageBox(doc, img.photo, M + W - 110, top, 110, 130, 'Photograph');
  imageBox(doc, img.signature, M + W - 110, top + 145, 110, 40, 'Signature');
  imageBox(doc, img.thumb, M + W - 80, top + 200, 50, 60, 'Thumb impression');
  doc.y = Math.max(doc.y, top + 272) + 6;
  section(doc, 'Instructions to the candidate');
  doc.font('Helvetica').fontSize(8.5).list(
    [
      'Bring this call letter and an original photo ID proof. Entry is not allowed without them.',
      `Report at the centre by the reporting time.${app.exam.gateCloseTime ? ` The gate closes at ${app.exam.gateCloseTime};` : ''} Late comers will not be allowed.`,
      'Your identity, photograph and thumb impression will be checked against this hall ticket at the centre.',
      'Mobile phones, calculators, smart watches and other electronic devices are not allowed.',
      'Sign and put your left thumb impression in the presence of the invigilator.',
    ],
    { width: W, bulletRadius: 1.5 },
  );
  ensure(doc, 110);
  const y = doc.y + 16;
  doc.rect(M, y, 120, 50).stroke('#64748b');
  doc.fontSize(7).text("Candidate's signature (at centre)", M, y + 52, { width: 120, align: 'center' });
  doc.rect(M + 140, y, 80, 50).stroke('#64748b');
  doc.text('Left thumb (at centre)', M + 140, y + 52, { width: 80, align: 'center' });
  doc.rect(M + W - 140, y, 140, 50).stroke('#64748b');
  doc.text("Invigilator's signature", M + W - 140, y + 52, { width: 140, align: 'center' });
  doc.y = y + 70;
}

function receiptBody(doc: Doc, app: Loose, payment: Loose | null | undefined) {
  header(doc, app.exam, 'Fee Payment Receipt');
  kv(doc, [
    ['Receipt No.', `R-${app.confirmationNo}`],
    ['Application No.', app.applicationNo],
    ['Confirmation No.', app.confirmationNo],
    ['Candidate name', fullName(app.snapshot?.personal)],
    ['OTR No.', app.snapshot?.user?.registrationNo],
    ['Category', CATEGORY_LABELS[app.category] || app.category],
    ['Amount paid', inr(app.feeAmount)],
    ['Payment mode', app.paymentMode === 'online' ? `Online (${payment?.provider || 'gateway'})` : 'Bank / post office challan'],
    ['Transaction / bank ref.', app.paymentRef],
    ['Gateway order ID', payment?.orderId || '-'],
    ['Paid on', fmtDate(app.paidAt)],
  ]);
  doc.moveDown().font('Helvetica').fontSize(8).text('This is a computer generated receipt and does not require a signature.', { width: W });
}

interface KindSpec {
  title: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: (doc: Doc, app: Loose, extra: any) => void;
  images?: boolean;
}
/** Score card: `app.result` is the Result row plus the `cutoff` that applied. */
function resultBody(doc: Doc, app: Loose, img: Img) {
  const s = app.snapshot || {};
  const r = app.result || {};
  header(doc, app.exam || {}, 'RESULT / SCORE CARD');
  const top = doc.y;
  imageBox(doc, img.photo, M + W - 90, top, 90, 105, 'Photograph');
  kv(
    doc,
    [
      ['Candidate name', fullName(s.personal) || s.user?.name],
      ['Roll No.', app.rollNo],
      ['Application No.', app.applicationNo],
      ['Date of birth', fmtDate(s.personal?.dob)],
      ['Category', CATEGORY_LABELS[app.category as keyof typeof CATEGORY_LABELS] || app.category],
      ['Post', app.postName || app.exam?.postName],
      ['Exam date', fmtDate(app.exam?.examDate)],
    ],
    { width: W - 100 },
  );
  doc.y = Math.max(doc.y, top + 120);
  section(doc, 'Marks');
  const status = r.absent ? 'ABSENT' : r.qualified ? 'QUALIFIED' : 'NOT QUALIFIED';
  kv(
    doc,
    [
      ...(r.absent
        ? []
        : ([
            ...(typeof r.correct === 'number' ? [['Correct / wrong / not attempted', `${r.correct} / ${r.wrong} / ${r.blank}`]] : []),
            ['Raw score', r.raw],
            ...(typeof r.normalised === 'number' ? [['Normalised score', r.normalised]] : []),
            ['Final score', r.score],
            ['Overall rank', r.rank],
            [`Rank in ${app.category || 'GEN'}`, r.categoryRank],
            ['Cut-off for your category', r.cutoff],
          ] as [string, unknown][])),
      ['Result', status],
    ],
    { pairs: 1, keyW: 0.45 },
  );
  doc.moveDown(0.8).font('Helvetica').fontSize(8).text('Ties are broken by date of birth (older candidate first), then roll number. This score card is provisional and subject to document verification; the board may correct errors at any stage.', { width: W });
}

const KINDS: Record<PdfKind, KindSpec> = {
  application: { title: 'Application Form', body: applicationBody, images: true },
  challan: { title: 'Fee Payment Challan', body: challanBody },
  'call-letter': { title: 'Call Letter', body: callLetterBody, images: true },
  'hall-ticket': { title: 'Hall Ticket', body: callLetterBody, images: true },
  receipt: { title: 'Fee Receipt', body: receiptBody },
  result: { title: 'Result / Score Card', body: resultBody, images: true },
};
export const PDF_KINDS = Object.keys(KINDS) as PdfKind[];
export const isPdfKind = (k: string): k is PdfKind => k in KINDS;

/** Renders one or more applications (bulk call letters) into one PDF buffer. */
export async function renderPdf(kind: PdfKind, apps: Loose | Loose[], extra: { payment?: Loose | null } = {}): Promise<Buffer> {
  const k = KINDS[kind];
  const doc = newDoc(k.title);
  const appsArr = Array.isArray(apps) ? apps : [apps];
  for (const [i, app] of appsArr.entries()) {
    if (i > 0) doc.addPage();
    const start = doc.bufferedPageRange().count - 1;
    await k.body(doc, app, k.images ? await images(app) : extra.payment);
    const end = doc.bufferedPageRange().count;
    const qr = await QRCode.toBuffer(verifyUrl(app), { margin: 0, width: 160 });
    for (let pIdx = start; pIdx < end; pIdx += 1) {
      doc.switchToPage(pIdx);
      const y = doc.page.height - M - 52;
      doc.image(qr, M, y, { width: 52 });
      doc.font('Helvetica').fontSize(7).fillColor('#334155');
      doc.text(`Verify: ${verifyUrl(app)}`, M + 60, y + 14, { width: W - 140, lineBreak: false });
      doc.text(`Code ${verifyCode(app)} - Generated ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' })}`, M + 60, y + 26, { width: W - 140, lineBreak: false });
      doc.text(`Page ${pIdx - start + 1} of ${end - start}`, M + W - 80, y + 26, { width: 80, align: 'right', lineBreak: false });
      doc.fillColor('#000');
    }
    doc.switchToPage(end - 1);
  }
  return toBuffer(doc);
}

/** Exam-day attendance sheet for one centre: photo and signature from the application, blank boxes to sign and thumb. */
export async function renderAttendance(exam: Loose, centre: Loose, apps: Loose[]): Promise<Buffer> {
  const doc = newDoc(`Attendance - ${centre.name}`);
  const cols: [string, number][] = [['Sr.', 24], ['Roll No.', 66], ['Seat', 30], ['Candidate', 150], ['Photo', 46], ['Signature', 77], ['Sign at centre', 70], ['Thumb', 60]];
  const rowH = 58;
  const top = () => {
    header(doc, exam, 'Attendance Sheet');
    doc.font('Helvetica').fontSize(9).text(`Centre ${centre.code}: ${centre.name}, ${[centre.address, centre.city, centre.district].filter(Boolean).join(', ')}`, M, doc.y, { width: W });
    doc.text(`Exam date ${fmtDate(exam.examDate)}${exam.examTime ? `, ${exam.examTime}` : ''} - Candidates ${apps.length}`, { width: W });
    let x = M;
    const y = doc.y + 4;
    doc.font('Helvetica-Bold').fontSize(8);
    for (const [h, w] of cols) {
      doc.rect(x, y, w, 16).stroke('#64748b');
      doc.text(h, x + 2, y + 4, { width: w - 4, align: 'center' });
      x += w;
    }
    doc.y = y + 16;
  };
  top();
  for (const [i, app] of apps.entries()) {
    if (doc.y + rowH > doc.page.height - M - 60) {
      doc.addPage();
      top();
    }
    const img = await images(app);
    const p = app.snapshot?.personal || {};
    const y = doc.y;
    let x = M;
    const cell = (w: number, fn?: () => void) => {
      doc.rect(x, y, w, rowH).stroke('#64748b');
      fn?.();
      x += w;
    };
    const txt = (t: string, w: number) => () => doc.font('Helvetica').fontSize(8).text(t, x + 3, y + 4, { width: w - 6, height: rowH - 6 });
    const pic = (buf: Buffer | null, w: number) => () => {
      if (!buf) return;
      try {
        doc.image(buf, x + 2, y + 2, { fit: [w - 4, rowH - 4], align: 'center', valign: 'center' });
      } catch {
        /* unreadable image */
      }
    };
    cell(cols[0][1], txt(String(i + 1), cols[0][1]));
    cell(cols[1][1], txt(app.rollNo || '-', cols[1][1]));
    cell(cols[2][1], txt(app.seatNo ? String(app.seatNo) : '-', cols[2][1]));
    cell(cols[3][1], txt(`${fullName(p)}\nDOB ${fmtDate(p.dob)} - ${app.category || ''}${p.isPwD ? ' - PwD' : ''}`, cols[3][1]));
    cell(cols[4][1], pic(img.photo, cols[4][1]));
    cell(cols[5][1], pic(img.signature, cols[5][1]));
    cell(cols[6][1]);
    cell(cols[7][1]);
    doc.y = y + rowH;
  }
  ensure(doc, 60);
  doc.font('Helvetica').fontSize(9).text('Present: ________    Absent: ________', M, doc.y + 16, { width: W });
  doc.text("Invigilator's name and signature: ______________________    Centre supervisor's signature: ______________________", M, doc.y + 12, { width: W });
  return toBuffer(doc);
}

/** null when the document can be generated, otherwise the reason it can't. */
/** Returns why `kind` cannot be printed for `app`, or null when it can. */
export function pdfAvailable(kind: string, app: Loose): string | null {
  if (!isPdfKind(kind)) return 'Unknown document';
  if (app.status === 'draft' || !app.snapshot) return 'Confirm the application first';
  if (app.status === 'withdrawn' && kind !== 'application' && kind !== 'receipt') return 'Application is withdrawn';
  if (kind === 'challan' && (app.feeStatus === 'not_required' || !app.challanNo)) return 'No fee is payable on this application';
  if (kind === 'receipt' && app.feeStatus !== 'paid') return 'Fee is not paid yet';
  if (kind === 'result' && (!app.exam?.resultPublished || !app.result)) return 'Result is not declared for this application';
  if ((kind === 'call-letter' || kind === 'hall-ticket') && (app.status !== 'verified' || !app.rollNo || !app.exam?.callLetterReleased)) return 'Call letter is not available yet';
  return null;
}

export const pdfFileName = (kind: string, app: { applicationNo: string }): string => `${kind}-${app.applicationNo}.pdf`;

/** Provisional or final answer key, 5 questions per row; final keys list the questions changed after objections. */
export async function renderAnswerKey(exam: Loose, stage: 'provisional' | 'final', answers: string[], changes: { q: number; from: string; to: string }[] = []): Promise<Buffer> {
  const title = stage === 'final' ? 'FINAL ANSWER KEY' : 'PROVISIONAL ANSWER KEY';
  const doc = newDoc(title);
  header(doc, exam, title);
  kv(doc, [['Exam date', fmtDate(exam.examDate)], ['Questions', answers.length], ['Marks per question', exam.marksPerQuestion ?? 1], ['Negative marks per wrong answer', exam.negativeMarks ?? 0]], { pairs: 2 });
  if (stage === 'provisional' && exam.objectionStart) {
    doc.moveDown(0.4).font('Helvetica').fontSize(8.5).text(`Objections may be submitted online from ${fmtDate(exam.objectionStart)} to ${fmtDate(exam.objectionEnd)}${exam.objectionFee ? `, fee ${inr(exam.objectionFee)} per question` : ''}, with supporting reasons. Objections by post or email are not accepted.`, M, doc.y, { width: W });
  }
  section(doc, 'Answers');
  const per = 5;
  const rows: unknown[][] = [];
  for (let i = 0; i < answers.length; i += per) rows.push(answers.slice(i, i + per).flatMap((a, j) => [i + j + 1, a === 'X' ? 'Dropped' : a]));
  grid(doc, Array.from({ length: per }, () => ['Q', 'Ans']).flat(), rows, Array.from({ length: per }, () => [1, 1.4]).flat());
  doc.moveDown(0.4).font('Helvetica').fontSize(8).text('"A/C": either answer is accepted. "Dropped": full marks to all candidates.', { width: W });
  if (stage === 'final' && changes.length) {
    section(doc, 'Changes from the provisional key after objections');
    grid(doc, ['Question', 'Provisional', 'Final'], changes.map((c) => [c.q, c.from, c.to === 'X' ? 'Dropped' : c.to]), [1, 1, 1]);
  }
  return toBuffer(doc);
}

/** Merit list: open merit (all categories) by overall rank, then each reserved category by category rank. Only qualified candidates. */
export async function renderMeritList(exam: Loose, rows: Loose[], cutoffs: Record<string, number>): Promise<Buffer> {
  const doc = newDoc('Merit List');
  header(doc, exam, 'MERIT LIST');
  kv(doc, Object.entries(cutoffs).map(([c, v]) => [`Cut-off ${CATEGORY_LABELS[c as keyof typeof CATEGORY_LABELS] || c}`, v]), { pairs: 3, keyW: 0.6 });
  const head = ['Rank', 'Cat. rank', 'Roll No.', 'Name', 'Category', 'Score'];
  const line = (r: Loose) => [r.rank, r.categoryRank, r.rollNo, r.name, r.category, r.score];
  section(doc, `Open merit (${rows.length} qualified)`);
  grid(doc, head, rows.map(line), [1, 1, 1.6, 4, 1.2, 1.2]);
  for (const c of Object.keys(CATEGORY_LABELS).filter((k) => k !== 'GEN')) {
    const list = rows.filter((r) => r.category === c).sort((a, b) => a.categoryRank - b.categoryRank);
    if (!list.length) continue;
    doc.addPage();
    header(doc, exam, `MERIT LIST - ${CATEGORY_LABELS[c as keyof typeof CATEGORY_LABELS]}`);
    grid(doc, head, list.map(line), [1, 1, 1.6, 4, 1.2, 1.2]);
  }
  doc.moveDown(1).font('Helvetica').fontSize(8).text('Inclusion in the merit list does not confer any right to appointment. Selection is subject to document verification, reservation rules and the number of vacancies.', { width: W });
  return toBuffer(doc);
}
