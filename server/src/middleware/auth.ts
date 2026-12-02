import type { NextFunction, Request, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ROLE_PERMISSIONS, ROLES, type Permission, type Role } from '../models/constants.js';
import { User, type UserDoc } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';

const passwordVersion = (user: Pick<UserDoc, 'passwordChangedAt'>): number => user.passwordChangedAt?.getTime() || 0;

export function signToken(user: UserDoc): string {
  return jwt.sign({ sub: String(user._id), role: user.role, pwv: passwordVersion(user) }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Authentication required');
  let payload: JwtPayload & { pwv?: number };
  try {
    payload = jwt.verify(token, env.jwtSecret) as JwtPayload & { pwv?: number };
  } catch {
    throw new HttpError(401, 'Invalid or expired session');
  }
  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active') throw new HttpError(401, 'Account not found or disabled');
  if ((payload.pwv || 0) !== passwordVersion(user)) throw new HttpError(401, 'Password changed; please sign in again');
  req.user = user;
  next();
}

/** Staff-only guard: the signed-in admin's staff role must grant `perm`. */
export function requirePerm(perm: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const staff = req.user?.role === ROLES.ADMIN ? req.user.staff() : undefined;
    if (!staff || !ROLE_PERMISSIONS[staff].includes(perm)) throw new HttpError(403, 'Your staff role does not allow this action');
    next();
  };
}

export function requireRoles(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!roles.includes(req.user?.role as Role)) throw new HttpError(403, 'You do not have access to this action');
    next();
  };
}
