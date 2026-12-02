import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { ROLES } from './constants.js';

const userSchema = new mongoose.Schema(
  {
    role: { type: String, enum: Object.values(ROLES), default: ROLES.CANDIDATE, index: true },
    registrationNo: { type: String, unique: true, sparse: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    mobile: { type: String, trim: true, index: true },
    dob: { type: Date },
    passwordHash: { type: String, required: true },
    passwordChangedAt: { type: Date },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    mobileVerifiedAt: Date,
    emailVerifiedAt: Date,
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.methods.setPassword = async function setPassword(pw) {
  this.passwordHash = await bcrypt.hash(pw, 10);
};
userSchema.methods.checkPassword = function checkPassword(pw) {
  return bcrypt.compare(pw, this.passwordHash);
};
userSchema.methods.toSafe = function toSafe() {
  return {
    id: String(this._id),
    role: this.role,
    registrationNo: this.registrationNo,
    name: this.name,
    email: this.email,
    mobile: this.mobile,
    dob: this.dob,
    status: this.status,
    mobileVerified: Boolean(this.mobileVerifiedAt),
    emailVerified: Boolean(this.emailVerifiedAt),
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model('User', userSchema);
