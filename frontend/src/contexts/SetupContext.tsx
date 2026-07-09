import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type ReactNode,
} from 'react';
import { api } from '@/lib/api';
import type { CaIdentity, SetupStatus } from '@/types';

interface SetupContextValue {
  loading: boolean;
  initialized: boolean;
  identity: CaIdentity | null;
  refresh(): Promise<void>;
}

const SetupContext = createContext<SetupContextValue | null>(null);

export function SetupProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SetupStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await api.getSetupStatus();
      setStatus(next);
    } catch {
      setStatus({ initialized: false, identity: null });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<SetupContextValue>(() => ({
    loading,
    initialized: status?.initialized ?? false,
    identity: status?.identity ?? null,
    refresh,
  }), [loading, status, refresh]);

  return <SetupContext.Provider value={value}>{children}</SetupContext.Provider>;
}

export function useSetup(): SetupContextValue {
  const ctx = useContext(SetupContext);
  if (!ctx) throw new Error('useSetup must be used inside <SetupProvider>');
  return ctx;
}
