import { useEffect, useState } from 'react';
import { api } from '../lib/api';

/** Files need the auth header, so fetch as blob and show via an object URL. */
interface Props {
  id?: string | null;
  alt: string;
  className?: string;
  placeholder?: string;
}

export default function SecureImage({ id, alt, className = '', placeholder = 'Not uploaded' }: Props) {
  const [state, setState] = useState<{ id: string | null; url: string | null; failed: boolean }>({ id: null, url: null, failed: false });
  useEffect(() => {
    if (!id) return undefined;
    let url: string | undefined;
    let alive = true;
    api
      .get<Blob>(`/files/${id}`, { responseType: 'blob' })
      .then((r) => {
        url = URL.createObjectURL(r.data);
        if (alive) setState({ id, url: url ?? null, failed: false });
      })
      .catch(() => alive && setState({ id, url: null, failed: true }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  const current = state.id === id ? state : { url: null, failed: false };
  if (!id || current.failed) return <div className={`flex items-center justify-center bg-slate-100 text-center text-[10px] text-slate-400 ${className}`}>{placeholder}</div>;
  if (!current.url) return <div className={`animate-pulse bg-slate-100 ${className}`} />;
  return <img src={current.url} alt={alt} className={`object-contain ${className}`} />;
}
