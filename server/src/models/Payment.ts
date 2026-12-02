import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const paymentSchema = new mongoose.Schema(
  {
    application: { type: ObjectId, ref: 'Application', required: true, index: true },
    // 'fee' settles the application fee; 'objection' settles the listed answer-key objections.
    purpose: { type: String, enum: ['fee', 'objection'], default: 'fee' },
    objections: [{ type: ObjectId, ref: 'Objection' }],
    user: { type: ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: ['razorpay', 'payu', 'ccavenue', 'demo'], required: true },
    orderId: { type: String, required: true, unique: true },
    paymentId: String,
    amount: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['created', 'paid', 'failed', 'refunded'], default: 'created' },
    error: String,
    paidAt: Date,
    lastCheckedAt: Date,
    refundId: String,
    refundReason: String,
    refundedAt: Date,
    refundedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Payment = mongoose.model('Payment', paymentSchema);
export type PaymentDoc = InstanceType<typeof Payment>;
