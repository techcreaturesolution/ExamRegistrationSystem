import { useRef, useState, type ChangeEvent } from 'react';
import { api, errorMessage } from '../lib/api';
import { prepareImage, prepareMarksheet, TARGETS, type ImageKind } from '../lib/image';
import type { DocMeta, DocKind, ProfilePayload, UploadRule } from '../lib/types';
import SecureImage from './SecureImage';

/** Photo / signature / thumb uploader: auto crop + resize + compress in the browser, then POST. */
interface ImageProps {
  kind: ImageKind;
  docId?: string | null;
  meta?: DocMeta | null;
  rules?: Partial<Record<DocKind, UploadRule>> | null;
  onSaved: (data: ProfilePayload) => void;
}

export function ImageUploader({ kind, docId, meta, rules, onSaved }: ImageProps) {
  const t = TARGETS[kind];
  const maxKb = rules?.[kind]?.maxKb || 50;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const prepared = await prepareImage(file, kind, maxKb);
      const fd = new FormData();
      fd.append('file', prepared);
      onSaved((await api.post<ProfilePayload>(`/profile/documents/${kind}`, fd)).data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const box = kind === 'signature' ? 'h-16 w-48' : 'h-36 w-28';
  return (
    <div className="card flex flex-col items-center gap-2 text-center">
      <div className="font-semibold">
        {t.label} <span className="text-rose-600">*</span>
      </div>
      <SecureImage id={docId} alt={t.label} className={`${box} rounded border border-slate-300`} />
      {meta && (
        <div className="text-[11px] text-slate-500">
          {meta.width}×{meta.height}px · {Math.ceil(meta.size / 1024)} KB
        </div>
      )}
      <p className="text-xs text-slate-500">{t.hint}. JPG/PNG; resized automatically to ≤ {maxKb} KB.</p>
      <input ref={input} type="file" accept="image/jpeg,image/png" className="hidden" onChange={pick} />
      <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Uploading…' : docId ? 'Change' : 'Upload'}
      </button>
      {error && <div className="text-xs text-rose-600">{error}</div>}
    </div>
  );
}

interface MarksheetProps {
  educationId: string;
  docMeta?: DocMeta | null;
  rules?: Partial<Record<DocKind, UploadRule>> | null;
  onSaved: (data: ProfilePayload) => void;
}

export function MarksheetUploader({ educationId, docMeta, rules, onSaved }: MarksheetProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const maxKb = rules?.marksheet?.maxKb || 500;
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const prepared = await prepareMarksheet(file, maxKb);
      const fd = new FormData();
      fd.append('file', prepared);
      onSaved((await api.post<ProfilePayload>(`/profile/documents/marksheet?educationId=${educationId}`, fd)).data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <input ref={input} type="file" accept="image/jpeg,image/png,application/pdf" className="hidden" onChange={pick} />
      <button type="button" className={docMeta ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Uploading…' : docMeta ? 'Replace marksheet' : 'Upload marksheet'}
      </button>
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </div>
  );
}
