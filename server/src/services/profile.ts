import { eduRank } from '../models/constants.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;
export interface Gap {
  section: string;
  field: string;
  message: string;
}

const has = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';

/** Lists missing sections/fields; an application can only be confirmed when this is empty. */
export function profileGaps(profile: Loose | null | undefined): Gap[] {
  const gaps: Gap[] = [];
  const p: Loose = profile?.personal || {};
  for (const [k, label] of [
    ['firstName', 'First name'],
    ['surname', 'Surname'],
    ['fatherName', "Father's / husband's name"],
    ['motherName', "Mother's name"],
    ['gender', 'Gender'],
    ['dob', 'Date of birth'],
    ['maritalStatus', 'Marital status'],
    ['category', 'Category'],
  ]) {
    if (!has(p[k])) gaps.push({ section: 'personal', field: k, message: `${label} is required` });
  }
  if (p.category && p.category !== 'GEN' && !has(p.casteCertificateNo)) gaps.push({ section: 'personal', field: 'casteCertificateNo', message: 'Caste / EWS certificate number is required for reserved category' });
  if (p.isPwD && !has(p.disabilityType)) gaps.push({ section: 'personal', field: 'disabilityType', message: 'Disability type is required for PwD' });
  const a: Loose = profile?.address?.correspondence || {};
  for (const [k, label] of [
    ['line1', 'Address line 1'],
    ['district', 'District'],
    ['state', 'State'],
    ['pincode', 'Pincode'],
  ]) {
    if (!has(a[k])) gaps.push({ section: 'address', field: k, message: `${label} is required` });
  }
  const edu: Loose[] = profile?.education || [];
  if (!edu.some((e) => e.level === 'SSC')) gaps.push({ section: 'education', field: 'SSC', message: 'SSC (10th) details are required' });
  for (const e of edu) {
    if (!e.marksheet) gaps.push({ section: 'education', field: String(e._id), message: `Upload marksheet for ${e.level}` });
    if (!e.passingYear) gaps.push({ section: 'education', field: String(e._id), message: `Passing year missing for ${e.level}` });
  }
  const d: Loose = profile?.documents || {};
  if (!d.photo) gaps.push({ section: 'documents', field: 'photo', message: 'Upload photograph' });
  if (!d.signature) gaps.push({ section: 'documents', field: 'signature', message: 'Upload signature' });
  if (!d.thumb) gaps.push({ section: 'documents', field: 'thumb', message: 'Upload thumb impression' });
  if (!profile?.declarationAccepted) gaps.push({ section: 'documents', field: 'declaration', message: 'Accept the declaration' });
  return gaps;
}

export function computePercentage(e: Loose): number | undefined {
  if (e.resultType === 'percentage' && Number(e.totalMarks) > 0 && Number.isFinite(Number(e.marksObtained))) {
    return Math.round((Number(e.marksObtained) / Number(e.totalMarks)) * 10000) / 100;
  }
  return e.percentage;
}

export function sortEducation<T extends { level?: string | null }>(rows: T[]): T[] {
  return [...rows].sort((x, y) => eduRank(x.level) - eduRank(y.level));
}

export function fullName(p: { surname?: string | null; firstName?: string | null; middleName?: string | null } | null | undefined = {}): string {
  if (!p) return '';
  return [p.surname, p.firstName, p.middleName].filter(Boolean).join(' ');
}
