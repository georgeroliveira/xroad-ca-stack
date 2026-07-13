import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Input } from '@/components/ui';
import ThemeToggle from '@/components/ThemeToggle';
import { useAuth } from '@/contexts/AuthContext';

interface LocationState { from?: string }

export default function Login() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    const dest = (location.state as LocationState | null)?.from ?? '/';
    return <Navigate to={dest} replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!key.trim()) return;
    setSubmitting(true);
    setError(null);
    const res = await login(key.trim());
    setSubmitting(false);
    if (res.ok) {
      const dest = (location.state as LocationState | null)?.from ?? '/';
      navigate(dest, { replace: true });
    } else {
      setError(res.error);
    }
  };

  return (
    <div className="relative flex min-h-full items-center justify-center px-4 py-12">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle withLabel />
      </div>
      <div className="relative w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-brand-950 dark:text-brand-50">
            X-Road CA
          </h1>
          <p className="mt-1 text-sm text-brand-500 dark:text-brand-400">Admin Console</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-center text-lg">Entrar</CardTitle>
            <CardDescription className="text-center">
              Informe a API key para continuar.
            </CardDescription>
          </CardHeader>
          <form onSubmit={onSubmit} noValidate>
            <CardContent className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-brand-700 dark:text-brand-300">API Key</span>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <Input
                    type="password"
                    autoComplete="current-password"
                    autoFocus
                    placeholder="Paste your API key"
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    className="pl-9"
                    disabled={submitting}
                    required
                  />
                </div>
              </label>
              {error && (
                <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}
            </CardContent>
            <CardFooter className="flex justify-end">
              <Button type="submit" loading={submitting} disabled={!key.trim()}>
                Connect
              </Button>
            </CardFooter>
          </form>
        </Card>
        <p className="mt-6 text-center text-xs text-brand-500 dark:text-brand-400">
          Autenticado em <code className="font-mono">/api/v1/stats</code>. A chave fica em <code className="font-mono">sessionStorage</code> nesta aba.
        </p>
      </div>
    </div>
  );
}
