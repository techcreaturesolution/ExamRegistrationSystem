import { Router } from 'express';
import type { Types } from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../config/env.js';
import { Application } from '../models/Application.js';
import { CATEGORIES, DOC_KINDS, isOneOf, EDU_LEVELS, GENDERS, MARITAL, RESULT_TYPES, SPORTS_LEVELS } from '../models/constants.js';
import { aadhaarHash, isValidAadhaar } from '../utils/aadhaar.js';
import { Document } from '../models/Document.js';
import { Profile, type ProfileDoc } from '../models/Profile.js';
import { inspectUpload } from '../services/files.js';
import { computePercentage, profileGaps, sortEducation } from '../services/profile.js';
import { HttpError } from '../utils/httpError.js';

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: Math.max(...Object.values(env.limits)) * 1024 + 1024, files: 1 } });

const str = (max = 120) => z.string().trim().max(max).optional().default('');
const optDate = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.date().optional());
const optNum = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().optional());

export async function loadProfile(userId: Types.ObjectId | string): Promise<ProfileDoc> {
  return (await Profile.findOne({ user: userId })) ?? (await Profile.create({ user: userId }));
}

async function profilePayload(profile: ProfileDoc) {
  const ids = [profile.documents?.photo, profile.documents?.signature, profile.documents?.thumb, ...profile.education.map((e) => e.marksheet)].filter(Boolean);
  const docs = await Document.find({ _id: { $in: ids } });
  const lockedApps = await Application.countDocuments({ user: profile.user, status: { $ne: 'draft' } });
  return { profile, documents: Object.fromEntries(docs.map((d) => [String(d._id), d.toMeta()])), gaps: profileGaps(profile), submittedApplications: lockedApps };
}

r.get('/', async (req, res) => res.json(await profilePayload(await loadProfile(req.user._id))));

const personalSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  middleName: str(60),
  surname: z.string().trim().min(1).max(60),
  fatherName: str(120),
  motherName: str(120),
  gender: z.enum(GENDERS),
  dob: z.coerce.date(),
  maritalStatus: z.enum(MARITAL),
  nationality: str(40),
  category: z.enum(CATEGORIES),
  casteCertificateNo: str(60).pipe(z.string().regex(/^[A-Za-z0-9/\- ]*$/, 'Certificate number may contain only letters, digits, / and -')),
  casteCertificateDate: optDate,
  nclCertificateNo: str(60).pipe(z.string().regex(/^[A-Za-z0-9/\- ]*$/, 'Certificate number may contain only letters, digits, / and -')),
  nclCertificateDate: optDate,
  isWidow: z.boolean().default(false),
  isGovtEmployee: z.boolean().default(false),
  govtDepartment: str(120),
  isSportsperson: z.boolean().default(false),
  sportsLevel: z.union([z.literal(''), z.enum(SPORTS_LEVELS)]).optional().default(''),
  aadhaar: z.union([z.literal(''), z.string().trim().refine(isValidAadhaar, 'Enter a valid 12-digit Aadhaar number')]).optional(),
  isPwD: z.boolean().default(false),
  disabilityType: str(60),
  disabilityPercent: optNum.pipe(z.number().min(0).max(100).optional()),
  isExServiceman: z.boolean().default(false),
  isDomicile: z.boolean().default(true),
  domicileState: str(60),
  identificationMark: str(120),
  idProofType: str(40),
  idProofNumber: str(40),
  alternateMobile: z.union([z.literal(''), z.string().regex(/^[6-9]\d{9}$/, 'Invalid alternate mobile')]).optional().default(''),
});

r.put('/personal', async (req, res) => {
  const body = personalSchema.parse(req.body);
  if (body.dob >= new Date()) throw new HttpError(400, 'Date of birth must be in the past');
  if (body.gender !== 'female') body.isWidow = false;
  if (!body.isGovtEmployee) body.govtDepartment = '';
  if (!body.isSportsperson) body.sportsLevel = '';
  const profile = await loadProfile(req.user._id);
  const { aadhaar: aadhaarField, ...personal } = body;
  // A full Aadhaar typed as the ID proof is treated like the Aadhaar field: hashed, and only the last 4 digits kept.
  const idDigits = (personal.idProofNumber || '').replace(/[\s-]/g, '');
  const idIsAadhaar = /^\d{12}$/.test(idDigits) && (/aadhaar/i.test(personal.idProofType || '') || isValidAadhaar(idDigits));
  if (idIsAadhaar && !isValidAadhaar(idDigits)) throw new HttpError(400, 'Invalid Aadhaar number in ID proof');
  if (idIsAadhaar) personal.idProofNumber = `XXXX XXXX ${idDigits.slice(-4)}`;
  if (aadhaarField && idIsAadhaar && aadhaarField !== idDigits) throw new HttpError(400, 'The Aadhaar number and the ID proof number differ');
  const aadhaar = aadhaarField || (idIsAadhaar ? idDigits : '');
  if (aadhaar && (/aadhaar/i.test(personal.idProofType || '') || /^XXXX XXXX \d{4}$/.test(personal.idProofNumber || ''))) personal.idProofNumber = `XXXX XXXX ${aadhaar.slice(-4)}`;
  if (aadhaar) {
    const h = aadhaarHash(aadhaar);
    if (await Profile.exists({ aadhaarHash: h, _id: { $ne: profile._id } })) throw new HttpError(409, 'This Aadhaar number is already registered with another OTR');
    profile.set('aadhaarHash', h);
    Object.assign(personal, { aadhaarLast4: aadhaar.slice(-4) });
  }
  profile.set('personal', { ...(profile.toObject().personal || {}), ...personal });
  await profile.save();
  req.user.name = [body.firstName, body.middleName, body.surname].filter(Boolean).join(' ');
  req.user.dob = body.dob;
  await req.user.save();
  res.json(await profilePayload(profile));
});

const addressSchema = z.object({
  line1: z.string().trim().min(1, 'Address line 1 is required').max(200),
  line2: str(200),
  village: str(80),
  taluka: str(80),
  district: z.string().trim().min(1, 'District is required').max(80),
  state: z.string().trim().min(1, 'State is required').max(80),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
});

r.put('/address', async (req, res) => {
  const body = z.object({ correspondence: addressSchema, permanentSameAsCorrespondence: z.boolean().default(true), permanent: addressSchema.partial().optional() }).parse(req.body);
  const profile = await loadProfile(req.user._id);
  if (!body.permanentSameAsCorrespondence) addressSchema.parse(body.permanent || {});
  profile.set('address', { correspondence: body.correspondence, permanentSameAsCorrespondence: body.permanentSameAsCorrespondence, permanent: body.permanentSameAsCorrespondence ? body.correspondence : body.permanent });
  await profile.save();
  res.json(await profilePayload(profile));
});

const educationSchema = z
  .object({
    level: z.enum(EDU_LEVELS),
    courseName: str(120),
    subject: str(120),
    boardUniversity: z.string().trim().min(1, 'Board / University is required').max(160),
    institute: str(160),
    seatNo: str(40),
    passingMonth: optNum.pipe(z.number().int().min(1).max(12).optional()),
    passingYear: z.coerce.number().int().min(1950).max(new Date().getFullYear()),
    resultType: z.enum(RESULT_TYPES).default('percentage'),
    marksObtained: optNum,
    totalMarks: optNum,
    percentage: optNum.pipe(z.number().min(0).max(100).optional()),
    cgpa: optNum.pipe(z.number().min(0).max(10).optional()),
    grade: str(10),
    attempts: optNum,
  })
  .superRefine((e, ctx) => {
    if (e.resultType === 'percentage') {
      if (!(Number(e.totalMarks) > 0) || !Number.isFinite(e.marksObtained)) ctx.addIssue({ code: 'custom', path: ['marksObtained'], message: 'Marks obtained and total marks are required' });
      else if (Number(e.marksObtained) > Number(e.totalMarks)) ctx.addIssue({ code: 'custom', path: ['marksObtained'], message: 'Marks obtained cannot exceed total marks' });
    }
    if (e.resultType === 'cgpa' && !Number.isFinite(e.cgpa)) ctx.addIssue({ code: 'custom', path: ['cgpa'], message: 'CGPA is required' });
    if (e.resultType === 'grade' && !e.grade) ctx.addIssue({ code: 'custom', path: ['grade'], message: 'Grade is required' });
  });

r.post('/education', async (req, res) => {
  const body = educationSchema.parse(req.body);
  const profile = await loadProfile(req.user._id);
  if (profile.education.some((e) => e.level === body.level && ['SSC', 'HSC'].includes(body.level))) throw new HttpError(409, `${body.level} is already added; edit the existing row`);
  profile.education.push({ ...body, percentage: computePercentage(body) });
  profile.set('education', sortEducation(profile.education.map((e) => e.toObject())));
  await profile.save();
  res.status(201).json(await profilePayload(profile));
});

r.put('/education/:rowId', async (req, res) => {
  const body = educationSchema.parse(req.body);
  const profile = await loadProfile(req.user._id);
  const row = profile.education.id(req.params.rowId);
  if (!row) throw new HttpError(404, 'Education row not found');
  if (body.level !== row.level && ['SSC', 'HSC'].includes(body.level) && profile.education.some((e) => e.level === body.level)) throw new HttpError(409, `${body.level} is already added`);
  row.set({ ...body, percentage: computePercentage(body) });
  profile.set('education', sortEducation(profile.education.map((e) => e.toObject())));
  await profile.save();
  res.json(await profilePayload(profile));
});

r.delete('/education/:rowId', async (req, res) => {
  const profile = await loadProfile(req.user._id);
  const row = profile.education.id(req.params.rowId);
  if (!row) throw new HttpError(404, 'Education row not found');
  const marksheet = row.marksheet;
  row.deleteOne();
  await profile.save();
  await dropIfUnused(marksheet);
  res.json(await profilePayload(profile));
});

const experienceSchema = z
  .object({
    employer: z.string().trim().min(1).max(160),
    designation: z.string().trim().min(1).max(120),
    employerType: z.enum(['government', 'semi_government', 'private', 'other']).default('private'),
    fromDate: z.coerce.date(),
    toDate: optDate,
    currentlyWorking: z.boolean().default(false),
    duties: str(500),
  })
  .refine((e) => e.currentlyWorking || (e.toDate && e.toDate >= e.fromDate), { path: ['toDate'], message: 'To date is required and must be after from date' });

r.post('/experience', async (req, res) => {
  const body = experienceSchema.parse(req.body);
  const profile = await loadProfile(req.user._id);
  profile.experience.push({ ...body, toDate: body.currentlyWorking ? undefined : body.toDate });
  await profile.save();
  res.status(201).json(await profilePayload(profile));
});

r.put('/experience/:rowId', async (req, res) => {
  const body = experienceSchema.parse(req.body);
  const profile = await loadProfile(req.user._id);
  const row = profile.experience.id(req.params.rowId);
  if (!row) throw new HttpError(404, 'Experience row not found');
  row.set({ ...body, toDate: body.currentlyWorking ? undefined : body.toDate });
  await profile.save();
  res.json(await profilePayload(profile));
});

r.delete('/experience/:rowId', async (req, res) => {
  const profile = await loadProfile(req.user._id);
  const row = profile.experience.id(req.params.rowId);
  if (!row) throw new HttpError(404, 'Experience row not found');
  row.deleteOne();
  await profile.save();
  res.json(await profilePayload(profile));
});

r.put('/declaration', async (req, res) => {
  const { accepted } = z.object({ accepted: z.boolean() }).parse(req.body);
  const profile = await loadProfile(req.user._id);
  profile.declarationAccepted = accepted;
  await profile.save();
  res.json(await profilePayload(profile));
});

/** Old files stay if a submitted application's snapshot still points at them. */
async function dropIfUnused(docId: unknown) {
  if (!docId) return;
  if (await Application.exists({ 'snapshot.docIds': String(docId) })) return;
  await Document.deleteOne({ _id: docId });
}

// POST /profile/documents/:kind  (multipart field "file"); marksheet also needs ?educationId=
r.post('/documents/:kind', upload.single('file'), async (req, res) => {
  const kind = String(req.params.kind);
  if (!isOneOf(DOC_KINDS, kind) || kind === 'certificate') throw new HttpError(400, 'Unknown document type');
  const meta = inspectUpload(kind, req.file);
  const profile = await loadProfile(req.user._id);
  let row: ProfileDoc['education'][number] | null | undefined;
  if (kind === 'marksheet') {
    row = profile.education.id(String(req.query.educationId || ''));
    if (!row) throw new HttpError(400, 'Add the education row first, then upload its marksheet');
  }
  const doc = await Document.create({ owner: req.user._id, kind, originalName: req.file?.originalname?.slice(0, 120), data: req.file!.buffer, ...meta });
  let previous: unknown;
  if (row) {
    previous = row.marksheet;
    row.marksheet = doc._id;
  } else {
    previous = profile.get(`documents.${kind}`);
    profile.set(`documents.${kind}`, doc._id);
  }
  await profile.save();
  await dropIfUnused(previous);
  res.status(201).json(await profilePayload(profile));
});

export default r;
