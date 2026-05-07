import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type ReactNode,
} from 'react';
import { api, ApiError, UnauthorizedError } from '@/lib/api';

interface AuthContextValue {
  apiKey: string | null;
  isAuthenticated: boolean;
  /** Verifies the key against /api/v1/stats; persists it on success. */
  login(key: string): Promise<{ ok: true } | { ok: false; error: string }>;
  logout(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const STORAGE_KEY = 'apiKey';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [apiKey, setApiKey] = useState<string | null>(
    () => sessionStorage.getItem(STORAGE_KEY),
  );

  // Cross-tab logout sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setApiKey(e.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const login = useCallback<AuthContextValue['login']>(async (key) => {
    sessionStorage.setItem(STORAGE_KEY, key);
    try {
      await api.getStats();
      setApiKey(key);
      return { ok: true };
    } catch (err) {
      sessionStorage.removeItem(STORAGE_KEY);
      setApiKey(null);
      if (err instanceof UnauthorizedError) {
        return { ok: false, error: 'Invalid API key' };
      }
      if (err instanceof ApiError) {
        return { ok: false, error: err.message };
      }
      return { ok: false, error: 'Could not reach the API. Is the backend running?' };
    }
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY);
    setApiKey(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    apiKey,
    isAuthenticated: apiKey !== null,
    login,
    logout,
  }), [apiKey, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
