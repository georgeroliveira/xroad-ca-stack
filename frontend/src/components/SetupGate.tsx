import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useSetup } from '@/contexts/SetupContext';

interface SetupGateProps {
  children: ReactNode;
}

/**
 * Redirects to /setup until the CA is bootstrapped, and blocks /setup once ready.
 */
export default function SetupGate({ children }: SetupGateProps) {
  const { loading, initialized } = useSetup();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-100 text-sm text-muted dark:bg-gray-900">
        Verificando estado da CA…
      </div>
    );
  }

  if (!initialized && location.pathname !== '/setup') {
    return <Navigate to="/setup" replace />;
  }

  if (initialized && location.pathname === '/setup') {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
