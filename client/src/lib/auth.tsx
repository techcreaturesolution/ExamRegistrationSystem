import { createContext, useCallback, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { api, TOKEN_KEY } from './api';
import type { AuthResponse, User, Permission } from './types';

interface AuthValue {
  user: User | null;
  setUser: Dispatch<SetStateAction<User | null>>;
  loading: boolean;
  login: (login: string, password: string, extra?: Record<string, string>) => Promise<User>;
  logout: () => void;
  startSession: (data: AuthResponse) => User;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    api
      .get<{ user: User }>('/auth/me')
      .then((r) => setUser(r.data.user))
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setLoading(false));
  }, []);

  const startSession = useCallback((data: AuthResponse) => {
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const login = useCallback(async (login: string, password: string, extra?: Record<string, string>) => startSession((await api.post<AuthResponse>('/auth/login', { login, password, ...extra })).data), [startSession]);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, setUser, loading, login, logout, startSession }), [user, loading, login, logout, startSession]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Whether the signed-in staff member's role grants `perm`. */
// eslint-disable-next-line react-refresh/only-export-components
export function useCan(): (perm: Permission) => boolean {
  const { user } = useAuth();
  return (perm) => Boolean(user?.permissions?.includes(perm));
}
