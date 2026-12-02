import { useRef, useState } from 'react';
import { api, errorMessage } from '../lib/api.js';
import { prepareImage, prepareMarksheet, TARGETS } from '../lib/image.js';
import SecureImage from './SecureImage.jsx';

/** Photo / signature / thumb uploader: auto crop + resize + compress in the browser, then POST. */
export function ImageUploader({ kind, docId, meta, rules, onSaved }) {
  const t = TARGETS[kind];
  const maxKb = rules?.[kind]?.maxKb || 50;
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const prepared = await prepareImage(file, kind, maxKb);
      const fd = new FormData();
      fd.append('file', prepared);
      onSaved((await api.post(`/profile/documents/${kind}`, fd)).data);
    } catch (err) {
      setError(err.response ? errorMessage(err) : err.message);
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

export function MarksheetUploader({ educationId, docMeta, rules, onSaved }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const maxKb = rules?.marksheet?.maxKb || 500;
  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const prepared = await prepareMarksheet(file, maxKb);
      const fd = new FormData();
      fd.append('file', prepared);
      onSaved((await api.post(`/profile/documents/marksheet?educationId=${educationId}`, fd)).data);
    } catch (err) {
      setError(err.response ? errorMessage(err) : err.message);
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
