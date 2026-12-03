import mongoose from 'mongoose';
import { CATEGORIES, EDU_LEVELS, EXAM_STATUS, QUESTION_TYPES } from './constants.js';

const amount = { type: Number, default: 0, min: 0 };
const perCategory = { GEN: amount, SC: amount, ST: amount, SEBC: amount, EWS: amount } satisfies Record<(typeof CATEGORIES)[number], typeof amount>;
const feeSchema = new mongoose.Schema(perCategory, { _id: false });
const relaxSchema = new mongoose.Schema({ ...perCategory, female: amount, pwd: amount, exServiceman: amount, widow: amount, govtEmployee: amount }, { _id: false });
const postSchema = new mongoose.Schema({ code: { type: String, required: true, trim: true }, name: { type: String, required: true, trim: true }, vacancies: { type: Number, default: 0 } }, { _id: false });
// Advertisement-specific questions answered on the application form.
const questionSchema = new mongoose.Schema({ key: { type: String, required: true }, label: { type: String, required: true }, type: { type: String, enum: QUESTION_TYPES, default: 'text' }, options: [String], required: { type: Boolean, default: false } }, { _id: false });

const examSchema = new mongoose.Schema(
  {
    advtNo: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    postName: { type: String, required: true, trim: true },
    description: String,
    totalPosts: { type: Number, default: 0 },
    applyStart: { type: Date, required: true },
    applyEnd: { type: Date, required: true },
    feeLastDate: Date,
    examDate: Date,
    fee: { type: feeSchema, default: () => ({}) },
    pwdFeeExempt: { type: Boolean, default: true },
    femaleFeeExempt: { type: Boolean, default: false },
    ageMin: { type: Number, default: 18 },
    ageMax: { type: Number, default: 35 },
    ageAsOn: Date,
    ageRelaxation: { type: relaxSchema, default: () => ({}) },
    minQualification: { type: String, enum: EDU_LEVELS, default: 'SSC' },
    minPercentage: { type: Number, default: 0 },
    domicileRequired: { type: Boolean, default: false },
    examCenters: [String],
    // Candidates may change their centre city in this window (before hall tickets are released).
    centerChangeStart: Date,
    centerChangeEnd: Date,
    examTime: String,
    reportingTime: String,
    gateCloseTime: String,
    posts: [postSchema],
    questions: [questionSchema],
    mediums: [String],
    // Confirmed applications can be corrected until this date (defaults to the last date to apply).
    correctionEnd: Date,
    // Fee can still be paid after feeLastDate, with this extra amount, until lateFeeLastDate.
    lateFee: { type: Number, default: 0, min: 0 },
    lateFeeLastDate: Date,
    // Reserved-category / NCL certificates must be issued on or after this date.
    certificateValidFrom: Date,
    // Candidates must confirm they will appear before this date; roll numbers go only to those who did.
    consentRequired: { type: Boolean, default: false },
    consentEnd: Date,
    notificationUrl: String,
    status: { type: String, enum: EXAM_STATUS, default: 'draft', index: true },
    callLetterReleased: { type: Boolean, default: false },
    // Answer key, objections and result.
    questionCount: { type: Number, default: 0, min: 0 },
    marksPerQuestion: { type: Number, default: 1, min: 0 },
    negativeMarks: { type: Number, default: 0, min: 0 },
    objectionStart: Date,
    objectionEnd: Date,
    objectionFee: { type: Number, default: 0, min: 0 },
    normalisation: { type: String, enum: ['none', 'zscore'], default: 'none' },
    // Minimum score per category; 0 for a reserved category means the GEN cut-off applies.
    cutoffs: { type: feeSchema, default: () => ({}) },
    // Category-wise vacancies, used to suggest cut-offs.
    vacancies: { type: feeSchema, default: () => ({}) },
    resultPublished: { type: Boolean, default: false },
    resultPublishedAt: Date,
  },
  {
    timestamps: true,
    methods: {
      isOpen(now = new Date()) {
        return this.status === 'published' && now >= this.applyStart && now <= this.applyEnd;
      },
    },
  },
);

export const Exam = mongoose.model('Exam', examSchema);
export type ExamDoc = InstanceType<typeof Exam>;
