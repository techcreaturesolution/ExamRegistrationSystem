import { useEffect, useState } from 'react';
import { api } from './api';
import type { Meta } from './types';

let cache: Meta | undefined;
export function useMeta(): Meta | null {
  const [meta, setMeta] = useState<Meta | null>(cache || null);
  useEffect(() => {
    if (cache) return;
    api.get<Meta>('/public/meta').then((r) => {
      cache = r.data;
      setMeta(r.data);
    });
  }, []);
  return meta;
}
