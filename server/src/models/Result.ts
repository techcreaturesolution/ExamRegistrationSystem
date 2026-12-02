import mongoose from 'mongoose';
import { CATEGORIES } from './constants.js';

const { ObjectId } = mongoose.Schema.Types;

// One row per candidate per exam: uploaded raw score (or OMR responses), then normalised score, ranks and cut-off outcome.
const resultSchema = new mongoose.Schema(
  {
    exam: { type: ObjectId, ref: 'Exam', required: true, index: true },
    application: { type: ObjectId, ref: 'Application', required: true, unique: true },
    rollNo: { type: String, required: true },
    name: String,
    category: { type: String, enum: CATEGORIES },
    female: Boolean,
    pwd: Boolean,
    dob: Date,
    shift: { type: String, default: '1' },
    absent: { type: Boolean, default: false },
    responses: String,
    correct: Number,
    wrong: Number,
    blank: Number,
    raw: Number,
    normalised: Number,
    score: Number,
    rank: Number,
    categoryRank: Number,
    qualified: Boolean,
  },
  { timestamps: true },
);
resultSchema.index({ exam: 1, rollNo: 1 }, { unique: true });
resultSchema.index({ exam: 1, rank: 1 });

export const Result = mongoose.model('Result', resultSchema);
export type ResultDoc = InstanceType<typeof Result>;
