import mongoose from 'mongoose';

const otpSchema = new mongoose.Schema(
  {
    purpose: { type: String, enum: ['register', 'reset'], required: true },
    channel: { type: String, enum: ['sms', 'email'], required: true },
    target: { type: String, required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    // Hourly send cap per target: sends since windowStart.
    sentCount: { type: Number, default: 0 },
    windowStart: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
otpSchema.index({ purpose: 1, channel: 1, target: 1 }, { unique: true });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

export const Otp = mongoose.model('Otp', otpSchema);
export type OtpDoc = InstanceType<typeof Otp>;
