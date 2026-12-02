import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// A candidate's challenge to one question of the provisional answer key.
const objectionSchema = new mongoose.Schema(
  {
    exam: { type: ObjectId, ref: 'Exam', required: true, index: true },
    application: { type: ObjectId, ref: 'Application', required: true },
    user: { type: ObjectId, ref: 'User', required: true },
    questionNo: { type: Number, required: true, min: 1 },
    keyAnswer: String,
    claimed: { type: String, required: true },
    reason: { type: String, required: true },
    fee: { type: Number, default: 0 },
    feeStatus: { type: String, enum: ['pending', 'paid', 'not_required', 'refunded'], default: 'pending', index: true },
    paymentRef: String,
    paidAt: Date,
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending', index: true },
    response: String,
    decidedBy: { type: ObjectId, ref: 'User' },
    decidedAt: Date,
  },
  { timestamps: true },
);
objectionSchema.index({ application: 1, questionNo: 1 }, { unique: true });

export const Objection = mongoose.model('Objection', objectionSchema);
export type ObjectionDoc = InstanceType<typeof Objection>;
