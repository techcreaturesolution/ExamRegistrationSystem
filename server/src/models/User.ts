import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { ROLE_PERMISSIONS, ROLES, STAFF_ROLES, type StaffRole } from './constants.js';

const userSchema = new mongoose.Schema(
  {
    role: { type: String, enum: Object.values(ROLES), default: ROLES.CANDIDATE, index: true },
    staffRole: { type: String, enum: STAFF_ROLES },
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
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date },
  },
  {
    timestamps: true,
    methods: {
      async setPassword(pw: string) {
        this.passwordHash = await bcrypt.hash(pw, 10);
      },
      checkPassword(pw: string) {
        return bcrypt.compare(pw, this.passwordHash);
      },
      staff(): StaffRole | undefined {
        return this.role === ROLES.ADMIN ? ((this.staffRole as StaffRole | undefined) ?? 'super') : undefined;
      },
      toSafe() {
        const staffRole = this.role === ROLES.ADMIN ? ((this.staffRole as StaffRole | undefined) ?? 'super') : undefined;
        return {
          id: String(this._id),
          role: this.role,
          ...(staffRole ? { staffRole, permissions: ROLE_PERMISSIONS[staffRole] } : {}),
          registrationNo: this.registrationNo,
          name: this.name,
          email: this.email,
          mobile: this.mobile,
          dob: this.dob,
          status: this.status,
          mobileVerified: Boolean(this.mobileVerifiedAt),
          emailVerified: Boolean(this.emailVerifiedAt),
          createdAt: this.get('createdAt') as Date,
        };
      },
    },
  },
);

export const User = mongoose.model('User', userSchema);
export type UserDoc = InstanceType<typeof User>;
