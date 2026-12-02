import axios, { isAxiosError } from 'axios';

export const TOKEN_KEY = 'er_token';
export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && localStorage.getItem(TOKEN_KEY) && !err.config?.url?.startsWith('/auth/')) {
      localStorage.removeItem(TOKEN_KEY);
      if (!location.pathname.startsWith('/login')) location.href = '/login';
    }
    return Promise.reject(err);
  },
);

interface ApiErrorBody {
  error?: string;
  details?: (string | { path?: (string | number)[]; message: string })[];
}

export function errorMessage(err: unknown): string {
  const d: ApiErrorBody | Blob | undefined = isAxiosError(err) ? err.response?.data : undefined;
  if (d instanceof Blob) return 'Request failed';
  if (!d) return (err instanceof Error && err.message) || 'Something went wrong';
  if (Array.isArray(d.details) && d.details.length) {
    const items = d.details.map((x) => (typeof x === 'string' ? x : `${(x.path || []).join('.')} ${x.message}`.trim()));
    return `${d.error}: ${items.slice(0, 6).join('; ')}`;
  }
  return d.error || 'Something went wrong';
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const r = await api.get<Blob>(path, { responseType: 'blob' });
  const url = URL.createObjectURL(r.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openFile(id: string): Promise<void> {
  const r = await api.get<Blob>(`/files/${id}`, { responseType: 'blob' });
  window.open(URL.createObjectURL(r.data), '_blank', 'noopener');
}
