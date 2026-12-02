import crypto from 'node:crypto';
import { Application } from '../models/Application.js';
import { nextSeq } from '../models/Counter.js';
import type { ExamDoc } from '../models/Exam.js';
import type { ProfileDoc } from '../models/Profile.js';
import type { UserDoc } from '../models/User.js';

export async function newApplicationNo(exam: Pick<ExamDoc, '_id' | 'advtNo'>): Promise<string> {
  const prefix = exam.advtNo.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  return `${prefix}${String(await nextSeq(`app:${exam._id}`)).padStart(5, '0')}`;
}

export async function newConfirmationNo(): Promise<string> {
  for (let i = 0; i < 5; i += 1) {
    const n = String(crypto.randomInt(10000000, 99999999));
    if (!(await Application.exists({ confirmationNo: n }))) return n;
  }
  throw new Error('Could not allocate a confirmation number');
}

export function buildSnapshot(user: UserDoc, profile: ProfileDoc) {
  const p = profile.toObject({ depopulate: true });
  const docIds = [p.documents?.photo, p.documents?.signature, p.documents?.thumb, ...(p.education || []).map((e) => e.marksheet)].filter(Boolean).map(String);
  return {
    user: { registrationNo: user.registrationNo, name: user.name, email: user.email, mobile: user.mobile },
    personal: p.personal,
    address: p.address,
    education: (p.education || []).map((e) => ({ ...e, _id: String(e._id), marksheet: e.marksheet ? String(e.marksheet) : null })),
    experience: (p.experience || []).map((e) => ({ ...e, _id: String(e._id) })),
    documents: { photo: String(p.documents?.photo), signature: String(p.documents?.signature), thumb: String(p.documents?.thumb) },
    docIds,
    takenAt: new Date(),
  };
}
