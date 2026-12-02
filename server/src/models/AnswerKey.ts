import mongoose from 'mongoose';

// One key per exam and stage. Each entry is the accepted option(s) for that question, e.g. 'B', 'A/C', or 'X' (dropped: marks to all).
const answerKeySchema = new mongoose.Schema(
  {
    exam: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true },
    stage: { type: String, enum: ['provisional', 'final'], required: true },
    answers: { type: [String], default: [] },
    notes: { type: String, default: '' },
    publishedAt: Date,
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
answerKeySchema.index({ exam: 1, stage: 1 }, { unique: true });

export const AnswerKey = mongoose.model('AnswerKey', answerKeySchema);
export type AnswerKeyDoc = InstanceType<typeof AnswerKey>;
