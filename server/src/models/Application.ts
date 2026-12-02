import mongoose from 'mongoose';
import { APP_STATUS, CATEGORIES, FEE_STATUS } from './constants.js';

const { ObjectId, Mixed } = mongoose.Schema.Types;

const applicationSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true, index: true },
    exam: { type: ObjectId, ref: 'Exam', required: true, index: true },
    applicationNo: { type: String, required: true, unique: true },
    confirmationNo: { type: String, unique: true, sparse: true },
    status: { type: String, enum: APP_STATUS, default: 'draft', index: true },
    category: { type: String, enum: CATEGORIES },
    preferredCenter: String,
    postCode: String,
    postName: String,
    medium: String,
    answers: { type: Mixed, default: () => ({}) },
    consent: { given: Boolean, at: Date },
    corrections: { type: Number, default: 0 },
    correctedAt: Date,
    withdrawnAt: Date,
    withdrawReason: String,
    lateFee: { type: Number, default: 0 },
    feeAmount: { type: Number, default: 0 },
    feeStatus: { type: String, enum: FEE_STATUS, default: 'pending', index: true },
    challanNo: String,
    paymentMode: { type: String, enum: ['online', 'challan'] },
    paymentRef: String,
    paidAt: Date,
    // Frozen copy of the profile (incl. document ids) taken at confirmation; later profile edits don't change it.
    snapshot: { type: Mixed },
    eligibility: { type: Mixed },
    confirmedAt: Date,
    verifiedAt: Date,
    verifiedBy: { type: ObjectId, ref: 'User' },
    remarks: String,
    rollNo: { type: String, sparse: true },
    center: { type: ObjectId, ref: 'Center' },
    seatNo: Number,
    // Seat is outside the candidate's preferred city because it was full.
    centerOverflow: Boolean,
    centerChanges: { type: Number, default: 0 },
    examCenter: String,
    examCenterAddress: String,
    reportingTime: String,
  },
  { timestamps: true },
);

applicationSchema.index({ user: 1, exam: 1 }, { unique: true });
applicationSchema.index({ exam: 1, rollNo: 1 }, { unique: true, partialFilterExpression: { rollNo: { $type: 'string' } } });

export const Application = mongoose.model('Application', applicationSchema);
export type ApplicationDoc = InstanceType<typeof Application>;
