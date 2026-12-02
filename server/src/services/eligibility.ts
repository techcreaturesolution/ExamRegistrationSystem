import { eduRank } from '../models/constants.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

export interface Eligibility {
  eligible: boolean;
  reasons: string[];
  age: number | null;
  relaxation: number;
  maxAgeAllowed: number;
  fee: number;
}

/** Completed years between dob and asOn (calendar-accurate). */
export function ageOn(dob: Date | string, asOn: Date | string): number {
  const d = new Date(dob);
  const a = new Date(asOn);
  let years = a.getUTCFullYear() - d.getUTCFullYear();
  const m = a.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && a.getUTCDate() < d.getUTCDate())) years -= 1;
  return years;
}

export function ageRelaxationFor(exam: Loose, personal: Loose): number {
  const r: Loose = exam.ageRelaxation || {};
  let years = Number(r[personal.category] || 0);
  if (personal.gender === 'female') years += Number(r.female || 0);
  if (personal.isPwD) years += Number(r.pwd || 0);
  if (personal.isExServiceman) years += Number(r.exServiceman || 0);
  if (personal.gender === 'female' && personal.isWidow) years += Number(r.widow || 0);
  if (personal.isGovtEmployee) years += Number(r.govtEmployee || 0);
  return years;
}

export function feeFor(exam: Loose, personal: Loose): number {
  if (exam.pwdFeeExempt && personal.isPwD) return 0;
  if (exam.femaleFeeExempt && personal.gender === 'female') return 0;
  return Number(exam.fee?.[personal.category] || 0);
}

const levelRank = eduRank;

export function bestPercentageAtOrAbove(education: Loose[] | null | undefined, minLevel: string): number | null {
  const rows = (education || []).filter((e: Loose) => levelRank(e.level) >= levelRank(minLevel));
  const vals: number[] = rows.map((e) => (e.resultType === 'cgpa' && e.cgpa ? e.cgpa * 9.5 : e.percentage)).filter((v) => Number.isFinite(v));
  return vals.length ? Math.max(...vals) : null;
}

/** Returns { eligible, reasons[], age, maxAgeAllowed, fee } for a profile against an exam. */
export function checkEligibility(exam: Loose, profile: Loose): Eligibility {
  const reasons: string[] = [];
  const p: Loose = profile.personal || {};
  const asOn = exam.ageAsOn || exam.applyEnd;
  const age = p.dob ? ageOn(p.dob, asOn) : null;
  const relaxation = ageRelaxationFor(exam, p);
  const maxAgeAllowed = Number(exam.ageMax || 0) + relaxation;
  if (age === null) reasons.push('Date of birth missing in profile');
  else {
    if (exam.ageMin && age < exam.ageMin) reasons.push(`Minimum age is ${exam.ageMin} years as on ${new Date(asOn).toISOString().slice(0, 10)} (you are ${age})`);
    if (exam.ageMax && age > maxAgeAllowed) reasons.push(`Maximum age is ${maxAgeAllowed} years incl. ${relaxation} years relaxation (you are ${age})`);
  }
  const hasQualification = (profile.education || []).some((e: Loose) => levelRank(e.level) >= levelRank(exam.minQualification));
  if (!hasQualification) reasons.push(`Minimum qualification required: ${exam.minQualification}`);
  else if (exam.minPercentage) {
    const best = bestPercentageAtOrAbove(profile.education, exam.minQualification);
    if (best === null || best < exam.minPercentage) reasons.push(`Minimum ${exam.minPercentage}% required in ${exam.minQualification} or higher`);
  }
  if (exam.domicileRequired && !p.isDomicile) reasons.push('Domicile of the state is required');
  if (exam.certificateValidFrom) {
    const from = new Date(exam.certificateValidFrom);
    const label = from.toISOString().slice(0, 10);
    if (['SC', 'ST', 'SEBC', 'EWS'].includes(p.category) && (!p.casteCertificateDate || new Date(p.casteCertificateDate) < from)) reasons.push(`${p.category} certificate must be issued on or after ${label}`);
    if (p.category === 'SEBC' && (!p.nclCertificateNo || !p.nclCertificateDate || new Date(p.nclCertificateDate) < from)) reasons.push(`SEBC candidates need a non-creamy-layer certificate issued on or after ${label}`);
  }
  return { eligible: reasons.length === 0, reasons, age, relaxation, maxAgeAllowed, fee: feeFor(exam, p) };
}
