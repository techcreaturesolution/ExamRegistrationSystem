/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requirePerm } from '../middleware/auth.js';
import { AuditLog } from '../models/AuditLog.js';
import { ROLES, STAFF_ROLES } from '../models/constants.js';
import { User } from '../models/User.js';
import { audit, diff } from '../services/audit.js';
import { HttpError } from '../utils/httpError.js';

/* Super admin: staff accounts and the audit log. Mounted inside /admin. */
const r = Router();
const password = z.string().min(8, 'Password must be at least 8 characters').max(72);
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

r.get('/staff', requirePerm('staff'), async (_req, res) => {
  const staff = await User.find({ role: ROLES.ADMIN }).sort({ createdAt: 1 });
  res.json({ staff: staff.map((u) => ({ ...u.toSafe(), lastLoginAt: u.lastLoginAt })) });
});

r.post('/staff', requirePerm('staff'), async (req, res) => {
  const body = z.object({ name: z.string().trim().min(2).max(100), email: z.string().trim().toLowerCase().email(), mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number').optional().or(z.literal('')), staffRole: z.enum(STAFF_ROLES), password }).parse(req.body);
  if (await User.exists({ email: body.email })) throw new HttpError(409, 'An account with this email already exists');
  if (body.mobile && (await User.exists({ mobile: body.mobile }))) throw new HttpError(409, 'An account with this mobile number already exists');
  const user = new User({ role: ROLES.ADMIN, staffRole: body.staffRole, name: body.name, email: body.email, mobile: body.mobile || undefined });
  await user.setPassword(body.password);
  user.passwordChangedAt = new Date();
  await user.save();
  await audit(req, { action: 'staff.create', entity: 'user', entityId: user._id, summary: `${user.email} as ${body.staffRole}` });
  res.status(201).json({ user: user.toSafe() });
});

r.patch('/staff/:id', requirePerm('staff'), async (req, res) => {
  const body = z.object({ staffRole: z.enum(STAFF_ROLES).optional(), status: z.enum(['active', 'disabled']).optional(), password: password.optional() }).parse(req.body);
  const user = await User.findOne({ _id: req.params.id, role: ROLES.ADMIN });
  if (!user) throw new HttpError(404, 'Staff account not found');
  const self = String(user._id) === String(req.user._id);
  if (self && ((body.staffRole && body.staffRole !== 'super') || body.status === 'disabled')) throw new HttpError(400, 'You cannot remove your own super admin access');
  const losingSuper = user.staff() === 'super' && ((body.staffRole && body.staffRole !== 'super') || body.status === 'disabled');
  if (losingSuper) {
    const supers = await User.countDocuments({ role: ROLES.ADMIN, status: 'active', $or: [{ staffRole: 'super' }, { staffRole: { $exists: false } }] });
    if (supers <= 1) throw new HttpError(400, 'At least one active super admin is required');
  }
  const before = { staffRole: user.staff(), status: user.status };
  if (body.staffRole) user.staffRole = body.staffRole;
  if (body.status) user.status = body.status;
  if (body.password) {
    await user.setPassword(body.password);
    user.passwordChangedAt = new Date();
    user.failedLogins = 0;
    user.lockedUntil = undefined;
  }
  await user.save();
  // Two concurrent demotions can each see another super admin; undo this one if none is left.
  if (losingSuper && !(await User.exists({ role: ROLES.ADMIN, status: 'active', $or: [{ staffRole: 'super' }, { staffRole: { $exists: false } }] }))) {
    await User.updateOne({ _id: user._id }, { staffRole: before.staffRole, status: before.status });
    throw new HttpError(400, 'At least one active super admin is required');
  }
  const changes = diff(before, { staffRole: user.staff(), status: user.status }, ['staffRole', 'status']);
  await audit(req, { action: 'staff.update', entity: 'user', entityId: user._id, summary: `${user.email}${body.password ? ' (password reset)' : ''}`, changes });
  res.json({ user: user.toSafe() });
});

r.get('/audit', requirePerm('audit'), async (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  const page = Math.max(1, Number(q.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
  const filter: Record<string, any> = {};
  if (q.entityId) filter.entityId = q.entityId;
  if (q.entity) filter.entity = q.entity;
  if (q.action) filter.action = new RegExp(`^${escapeRe(q.action)}`);
  if (q.actor && mongoose.isValidObjectId(q.actor)) filter.actor = q.actor;
  if (q.q) filter.summary = new RegExp(escapeRe(q.q.trim()), 'i');
  const [total, logs] = await Promise.all([AuditLog.countDocuments(filter), AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean()]);
  res.json({ total, page, limit, logs });
});

export default r;
