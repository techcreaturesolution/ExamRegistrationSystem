import 'dotenv/config';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { ROLES } from '../src/models/constants.js';
import { User } from '../src/models/User.js';

const [email, password, ...nameParts] = process.argv.slice(2);
if (!email || !password || password.length < 8) {
  console.error('Usage: npm run create:admin -- <email> <password(min 8)> [name]');
  process.exit(1);
}
await mongoose.connect(env.mongoUri);
let user = await User.findOne({ email: email.toLowerCase() });
if (user && user.role !== ROLES.ADMIN) {
  console.error('That email belongs to a candidate account');
  process.exit(1);
}
user ||= new User({ role: ROLES.ADMIN, email, name: nameParts.join(' ') || 'Administrator' });
await user.setPassword(password);
user.passwordChangedAt = new Date();
await user.save();
console.log(`Admin ready: ${user.email}`);
await mongoose.disconnect();
