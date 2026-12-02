import mongoose from 'mongoose';
import { CATEGORIES, EDU_LEVELS, EXAM_STATUS } from './constants.js';

const feeSchema = new mongoose.Schema(Object.fromEntries(CATEGORIES.map((c) => [c, { type: Number, default: 0, min: 0 }])), { _id: false });
const relaxSchema = new mongoose.Schema(
  { ...Object.fromEntries(CATEGORIES.map((c) => [c, { type: Number, default: 0, min: 0 }])), female: { type: Number, default: 0 }, pwd: { type: Number, default: 0 }, exServiceman: { type: Number, default: 0 } },
  { _id: false },
);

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
  { timestamps: true },
);

examSchema.methods.isOpen = function isOpen(now = new Date()) {
  return this.status === 'published' && now >= this.applyStart && now <= this.applyEnd;
};

export const Exam = mongoose.model('Exam', examSchema);
