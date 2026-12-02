import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const paymentSchema = new mongoose.Schema(
  {
    application: { type: ObjectId, ref: 'Application', required: true, index: true },
    user: { type: ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: ['razorpay', 'demo'], required: true },
    orderId: { type: String, required: true, unique: true },
    paymentId: String,
    amount: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['created', 'paid', 'failed', 'refunded'], default: 'created' },
    error: String,
    paidAt: Date,
  },
  { timestamps: true },
);

export const Payment = mongoose.model('Payment', paymentSchema);
