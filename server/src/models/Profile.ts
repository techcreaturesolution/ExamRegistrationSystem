import mongoose from 'mongoose';
import { CATEGORIES, EDU_LEVELS, GENDERS, MARITAL, RESULT_TYPES } from './constants.js';

const { ObjectId } = mongoose.Schema.Types;

const addressSchema = new mongoose.Schema(
  {
    line1: String,
    line2: String,
    village: String,
    taluka: String,
    district: String,
    state: String,
    pincode: String,
  },
  { _id: false },
);

const educationSchema = new mongoose.Schema({
  level: { type: String, enum: EDU_LEVELS, required: true },
  courseName: String,
  subject: String,
  boardUniversity: String,
  institute: String,
  seatNo: String,
  passingMonth: Number,
  passingYear: Number,
  resultType: { type: String, enum: RESULT_TYPES, default: 'percentage' },
  marksObtained: Number,
  totalMarks: Number,
  percentage: Number,
  cgpa: Number,
  grade: String,
  attempts: Number,
  marksheet: { type: ObjectId, ref: 'Document' },
});

const experienceSchema = new mongoose.Schema({
  employer: String,
  designation: String,
  employerType: { type: String, enum: ['government', 'semi_government', 'private', 'other'], default: 'private' },
  fromDate: Date,
  toDate: Date,
  currentlyWorking: { type: Boolean, default: false },
  duties: String,
});

const profileSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true, unique: true },
    personal: {
      firstName: String,
      middleName: String,
      surname: String,
      fatherName: String,
      motherName: String,
      gender: { type: String, enum: GENDERS },
      dob: Date,
      maritalStatus: { type: String, enum: MARITAL },
      nationality: { type: String, default: 'Indian' },
      category: { type: String, enum: CATEGORIES },
      casteCertificateNo: String,
      casteCertificateDate: Date,
      nclCertificateNo: String,
      nclCertificateDate: Date,
      isWidow: { type: Boolean, default: false },
      isGovtEmployee: { type: Boolean, default: false },
      govtDepartment: String,
      isSportsperson: { type: Boolean, default: false },
      sportsLevel: String,
      aadhaarLast4: String,
      isPwD: { type: Boolean, default: false },
      disabilityType: String,
      disabilityPercent: Number,
      isExServiceman: { type: Boolean, default: false },
      isDomicile: { type: Boolean, default: true },
      domicileState: { type: String, default: 'Gujarat' },
      identificationMark: String,
      idProofType: String,
      idProofNumber: String,
      alternateMobile: String,
    },
    address: {
      correspondence: { type: addressSchema, default: () => ({}) },
      permanentSameAsCorrespondence: { type: Boolean, default: true },
      permanent: { type: addressSchema, default: () => ({}) },
    },
    education: [educationSchema],
    experience: [experienceSchema],
    documents: {
      photo: { type: ObjectId, ref: 'Document' },
      signature: { type: ObjectId, ref: 'Document' },
      thumb: { type: ObjectId, ref: 'Document' },
    },
    declarationAccepted: { type: Boolean, default: false },
    // Keyed hash of the Aadhaar number: one profile per Aadhaar, the number itself is never stored.
    aadhaarHash: { type: String, select: false, unique: true, sparse: true },
  },
  { timestamps: true },
);

export const Profile = mongoose.model('Profile', profileSchema);
export type ProfileDoc = InstanceType<typeof Profile>;
