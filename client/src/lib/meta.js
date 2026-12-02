import { useEffect, useState } from 'react';
import { api } from './api.js';

let cache;
export function useMeta() {
  const [meta, setMeta] = useState(cache || null);
  useEffect(() => {
    if (cache) return;
    api.get('/public/meta').then((r) => {
      cache = r.data;
      setMeta(r.data);
    });
  }, []);
  return meta;
}
