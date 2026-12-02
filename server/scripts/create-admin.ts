import 'dotenv/config';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { ROLES, STAFF_ROLES, type StaffRole } from '../src/models/constants.js';
import { User } from '../src/models/User.js';

const args = process.argv.slice(2);
const roleArg = args.find((a) => a.startsWith('--role='))?.slice(7) || 'super';
const [email, password, ...nameParts] = args.filter((a) => !a.startsWith('--role='));
if (!(STAFF_ROLES as readonly string[]).includes(roleArg)) {
  console.error(`--role must be one of ${STAFF_ROLES.join(', ')}`);
  process.exit(1);
}
if (!email || !password || password.length < 8) {
  console.error('Usage: npm run create:admin -- <email> <password(min 8)> [name] [--role=super|verifier|accounts]');
  process.exit(1);
}
await mongoose.connect(env.mongoUri);
let user = await User.findOne({ email: email.toLowerCase() });
if (user && user.role !== ROLES.ADMIN) {
  console.error('That email belongs to a candidate account');
  process.exit(1);
}
user ||= new User({ role: ROLES.ADMIN, email, name: nameParts.join(' ') || 'Administrator' });
user.staffRole = roleArg as StaffRole;
await user.setPassword(password);
user.passwordChangedAt = new Date();
await user.save();
console.log(`Admin ready: ${user.email} (${roleArg})`);
await mongoose.disconnect();
