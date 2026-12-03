import 'dotenv/config';
import mongoose, { type Types } from 'mongoose';
import { pathToFileURL } from 'node:url';
import { env } from '../src/config/env.js';
import { Application } from '../src/models/Application.js';
import { ROLES } from '../src/models/constants.js';
import { Counter } from '../src/models/Counter.js';
import { Document } from '../src/models/Document.js';
import { Exam } from '../src/models/Exam.js';
import { Profile } from '../src/models/Profile.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Center } from '../src/models/Center.js';
import { SeatLoad } from '../src/models/SeatLoad.js';
import { User } from '../src/models/User.js';
import { newRegistrationNo } from '../src/routes/auth.js';
import { inspectUpload } from '../src/services/files.js';
import { demoImages } from './png.js';

export const DEMO_PASSWORD = 'Demo@1234';
export const ADMIN_EMAIL = 'admin@exam.test';
export const CANDIDATE_EMAIL = 'candidate@exam.test';
export const VERIFIER_EMAIL = 'verifier@exam.test';
export const ACCOUNTS_EMAIL = 'accounts@exam.test';

const day = 24 * 60 * 60 * 1000;

async function saveDoc(owner: Types.ObjectId, kind: keyof typeof demoImages) {
  const buffer = demoImages[kind]();
  return Document.create({ owner, kind, originalName: `${kind}.${kind === 'marksheet' ? 'pdf' : 'png'}`, data: buffer, ...inspectUpload(kind, { buffer }) });
}

/** Wipes and recreates demo data: 3 staff (super, verifier, accounts), 1 candidate with a complete profile, 3 advertisements. */
export async function seedDemo() {
  await Promise.all([User.deleteMany({}), Profile.deleteMany({}), Document.deleteMany({}), Exam.deleteMany({}), Application.deleteMany({}), Counter.deleteMany({}), AuditLog.deleteMany({}), Center.deleteMany({}), SeatLoad.deleteMany({})]);
  await Center.create([
    { code: 'AMD01', name: 'Government Polytechnic', address: 'Ambawadi', city: 'Ahmedabad', district: 'Ahmedabad', capacity: 300, order: 1 },
    { code: 'AMD02', name: 'L.D. College of Engineering', address: 'Navrangpura', city: 'Ahmedabad', district: 'Ahmedabad', capacity: 240, order: 2 },
    { code: 'GNR01', name: 'Government Engineering College', address: 'Sector 28', city: 'Gandhinagar', district: 'Gandhinagar', capacity: 200, order: 1 },
    { code: 'BRD01', name: 'M.S. University Exam Hall', address: 'Pratapgunj', city: 'Vadodara', district: 'Vadodara', capacity: 250, order: 1 },
    { code: 'SRT01', name: 'Sardar Vallabhbhai NIT', address: 'Ichchhanath', city: 'Surat', district: 'Surat', capacity: 250, order: 1 },
    { code: 'RJT01', name: 'Government Engineering College', address: 'Kalawad Road', city: 'Rajkot', district: 'Rajkot', capacity: 200, order: 1 },
  ]);
  const admin = new User({ role: ROLES.ADMIN, staffRole: 'super', name: 'Recruitment Admin', email: ADMIN_EMAIL, mobile: '9000000001' });
  await admin.setPassword(DEMO_PASSWORD);
  await admin.save();
  for (const [staffRole, name, email] of [['verifier', 'Document Verifier', VERIFIER_EMAIL], ['accounts', 'Accounts Officer', ACCOUNTS_EMAIL]] as const) {
    const u = new User({ role: ROLES.ADMIN, staffRole, name, email });
    await u.setPassword(DEMO_PASSWORD);
    await u.save();
  }

  const dob = new Date('1998-06-15');
  const cand = new User({ role: ROLES.CANDIDATE, registrationNo: await newRegistrationNo(), name: 'Rahul Kumar Patel', email: CANDIDATE_EMAIL, mobile: '9876543210', dob });
  await cand.setPassword(DEMO_PASSWORD);
  await cand.save();
  const [photo, signature, thumb, ssc, hsc, grad] = await Promise.all((['photo', 'signature', 'thumb', 'marksheet', 'marksheet', 'marksheet'] as const).map((k) => saveDoc(cand._id, k)));
  const addr = { line1: '12, Shanti Nagar Society', line2: 'Near Bus Stand', village: 'Kalol', taluka: 'Kalol', district: 'Gandhinagar', state: 'Gujarat', pincode: '382721' };
  await Profile.create({
    user: cand._id,
    personal: { firstName: 'Rahul', middleName: 'Kumar', surname: 'Patel', fatherName: 'Kumar Patel', motherName: 'Sita Patel', gender: 'male', dob, maritalStatus: 'unmarried', category: 'SEBC', casteCertificateNo: 'SEBC/GNR/2021/4471', isPwD: false, isExServiceman: false, isDomicile: true, domicileState: 'Gujarat', identificationMark: 'Mole on right cheek', idProofType: 'Aadhaar', idProofNumber: 'XXXX-XXXX-4321' },
    address: { correspondence: addr, permanentSameAsCorrespondence: true, permanent: addr },
    education: [
      { level: 'SSC', boardUniversity: 'GSHSEB', institute: 'Sarvajanik High School', seatNo: 'B123456', passingMonth: 3, passingYear: 2014, resultType: 'percentage', marksObtained: 512, totalMarks: 600, percentage: 85.33, marksheet: ssc._id },
      { level: 'HSC', courseName: 'Science', boardUniversity: 'GSHSEB', institute: 'Sarvajanik Higher Secondary', seatNo: 'H654321', passingMonth: 3, passingYear: 2016, resultType: 'percentage', marksObtained: 455, totalMarks: 650, percentage: 70, marksheet: hsc._id },
      { level: 'GRADUATION', courseName: 'B.Sc.', subject: 'Mathematics', boardUniversity: 'Gujarat University', institute: 'M.G. Science Institute', passingMonth: 5, passingYear: 2019, resultType: 'cgpa', cgpa: 7.8, marksheet: grad._id },
    ],
    experience: [{ employer: 'ABC Infotech Pvt Ltd', designation: 'Data Entry Operator', employerType: 'private', fromDate: new Date('2019-08-01'), currentlyWorking: true }],
    documents: { photo: photo._id, signature: signature._id, thumb: thumb._id },
    declarationAccepted: true,
  });

  const now = Date.now();
  const relax = { GEN: 0, SC: 5, ST: 5, SEBC: 5, EWS: 0, female: 5, pwd: 10, exServiceman: 5 };
  await Exam.create([
    { advtNo: 'GSSSB/202627/101', title: 'Junior Clerk (Class-3) Recruitment', department: 'Revenue Department', postName: 'Junior Clerk', totalPosts: 1200, description: 'Competitive written examination for Junior Clerk posts in various district offices.', applyStart: new Date(now - 5 * day), applyEnd: new Date(now + 25 * day), feeLastDate: new Date(now + 28 * day), examDate: new Date(now + 60 * day), fee: { GEN: 500, SC: 0, ST: 0, SEBC: 400, EWS: 400 }, ageMin: 18, ageMax: 33, ageRelaxation: relax, minQualification: 'HSC', minPercentage: 0, examCenters: ['Ahmedabad', 'Gandhinagar', 'Vadodara', 'Surat', 'Rajkot'], centerChangeStart: new Date(now - day), centerChangeEnd: new Date(now + 30 * day), examTime: '11:00 AM to 1:00 PM', reportingTime: '09:30 AM', gateCloseTime: '10:30 AM', status: 'published' },
    { advtNo: 'GPSC/202627/12', title: 'Statistical Assistant (Class-3)', department: 'General Administration Department', postName: 'Statistical Assistant', totalPosts: 85, description: 'Graduates with Mathematics / Statistics.', applyStart: new Date(now - 2 * day), applyEnd: new Date(now + 15 * day), fee: { GEN: 300, SC: 0, ST: 0, SEBC: 300, EWS: 300 }, ageMin: 20, ageMax: 35, ageRelaxation: relax, minQualification: 'GRADUATION', minPercentage: 50, examCenters: ['Ahmedabad', 'Rajkot'], status: 'published' },
    {
      advtNo: 'GSSSB/202627/115', title: 'Office Assistant & Data Entry Operator (Class-3)', department: 'General Administration Department', postName: 'Office Assistant', totalPosts: 450,
      description: 'Choose one post. Answer the advertisement-specific questions on the application form.',
      applyStart: new Date(now - 3 * day), applyEnd: new Date(now + 20 * day), feeLastDate: new Date(now + 22 * day), lateFee: 100, lateFeeLastDate: new Date(now + 30 * day), examDate: new Date(now + 50 * day),
      fee: { GEN: 500, SC: 0, ST: 0, SEBC: 250, EWS: 250 }, ageMin: 18, ageMax: 35, ageRelaxation: { ...relax, widow: 5, govtEmployee: 5 }, minQualification: 'HSC', examCenters: ['Ahmedabad', 'Surat', 'Rajkot'],
      posts: [{ code: 'OA', name: 'Office Assistant', vacancies: 300 }, { code: 'DEO', name: 'Data Entry Operator', vacancies: 150 }],
      questions: [
        { key: 'ccc', label: 'Have you passed the CCC / CCC+ computer exam?', type: 'yesno', required: true },
        { key: 'gujarati_typing', label: 'Gujarati typing speed (words per minute)', type: 'number', required: false },
        { key: 'home_district', label: 'Home district', type: 'select', options: ['Ahmedabad', 'Surat', 'Rajkot', 'Vadodara', 'Other'], required: true },
      ],
      mediums: ['Gujarati', 'English'], consentRequired: true, consentEnd: new Date(now + 40 * day), status: 'published',
    },
    { advtNo: 'POLICE/202526/7', title: 'Lok Rakshak Recruitment 2025', department: 'Home Department', postName: 'Lok Rakshak', totalPosts: 6000, applyStart: new Date(now - 90 * day), applyEnd: new Date(now - 30 * day), fee: { GEN: 100, SC: 0, ST: 0, SEBC: 100, EWS: 100 }, ageMin: 18, ageMax: 33, ageRelaxation: relax, minQualification: 'HSC', examCenters: ['Ahmedabad'], status: 'closed' },
  ]);
  return { admin, candidate: cand };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await mongoose.connect(env.mongoUri);
  await seedDemo();
  console.log(`Seeded. Admin ${ADMIN_EMAIL} / Candidate ${CANDIDATE_EMAIL}, password ${DEMO_PASSWORD}`);
  await mongoose.disconnect();
}
