import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';

const passwordVersion = (user) => user.passwordChangedAt?.getTime() || 0;

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role, pwv: passwordVersion(user) }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Authentication required');
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new HttpError(401, 'Invalid or expired session');
  }
  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active') throw new HttpError(401, 'Account not found or disabled');
  if ((payload.pwv || 0) !== passwordVersion(user)) throw new HttpError(401, 'Password changed; please sign in again');
  req.user = user;
  next();
}

export function requireRoles(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user?.role)) throw new HttpError(403, 'You do not have access to this action');
    next();
  };
}
