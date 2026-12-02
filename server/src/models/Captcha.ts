import mongoose from 'mongoose';

const captchaSchema = new mongoose.Schema({
  answerHash: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

export const Captcha = mongoose.model('Captcha', captchaSchema);
