import type { ReactNode } from 'react';
import { STATUS } from '../lib/format';

export function Badge({ status, label }: { status: string; label?: ReactNode }) {
  const s = STATUS[status] || { label: status, cls: 'bg-slate-100 text-slate-700' };
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>{label || s.label}</span>;
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'warn' | 'info'; children?: ReactNode }) {
  if (!children) return null;
  const cls = kind === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : kind === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : kind === 'warn' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-sky-200 bg-sky-50 text-sky-700';
  return <div className={`rounded-lg border px-3 py-2 text-sm ${cls}`}>{children}</div>;
}

export function Stat({ label, value, hint, tone = 'text-slate-900' }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: string }) {
  return (
    <div className="card">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${tone}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</div>;
}

export function Spinner() {
  return <div className="p-8 text-center text-sm text-slate-500">Loading…</div>;
}

export function Field({ label, required, children, hint, className = '' }: { label: ReactNode; required?: boolean; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">
        {label}
        {required && <span className="text-rose-600"> *</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Row({ label, children }: { label: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <div className="text-slate-500">{label}</div>
      <div className="col-span-2 font-medium text-slate-800">{children || '—'}</div>
    </div>
  );
}
