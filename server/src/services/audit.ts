import type { Request } from 'express';
import { AuditLog } from '../models/AuditLog.js';

type Plain = Record<string, unknown>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Field-level before/after for the given keys; unchanged keys are left out. */
export function diff(before: Plain, after: Plain, keys: string[]): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of keys) if (!same(before[k], after[k])) out[k] = { from: before[k] ?? null, to: after[k] ?? null };
  return out;
}

export async function audit(req: Request, entry: { action: string; entity: string; entityId?: unknown; summary?: string; changes?: unknown }): Promise<void> {
  await AuditLog.create({
    actor: req.user?._id,
    actorName: req.user ? `${req.user.name} <${req.user.email}>` : undefined,
    actorRole: req.user?.staff?.() ?? req.user?.role,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId === undefined ? undefined : String(entry.entityId),
    summary: entry.summary || '',
    changes: entry.changes,
    ip: req.ip,
  });
}
