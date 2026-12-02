import mongoose from 'mongoose';
import { CATEGORIES, EDU_LEVELS, EXAM_STATUS } from './constants.js';

const amount = { type: Number, default: 0, min: 0 };
const perCategory = { GEN: amount, SC: amount, ST: amount, SEBC: amount, EWS: amount } satisfies Record<(typeof CATEGORIES)[number], typeof amount>;
const feeSchema = new mongoose.Schema(perCategory, { _id: false });
const relaxSchema = new mongoose.Schema({ ...perCategory, female: amount, pwd: amount, exServiceman: amount }, { _id: false });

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
    notificationUrl: String,
    status: { type: String, enum: EXAM_STATUS, default: 'draft', index: true },
    callLetterReleased: { type: Boolean, default: false },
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
