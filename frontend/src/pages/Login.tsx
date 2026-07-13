import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Input } from '@/components/ui';
import FormField from '@/components/FormField';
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
    <div className="relative flex min-h-[100dvh] items-center justify-center bg-gray-100 px-4 py-12 dark:bg-gray-900">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle withLabel />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-primary">X-Road CA</h1>
          <p className="mt-1 text-sm text-muted">Console administrativo</p>
        </div>
        <Card>
          <CardHeader className="border-0">
            <CardTitle>Entrar</CardTitle>
            <CardDescription>Informe a API key para continuar.</CardDescription>
          </CardHeader>
          <form onSubmit={onSubmit} noValidate>
            <CardContent className="space-y-4 pt-0">
              <FormField label="API Key" htmlFor="api-key" required>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                  <Input
                    id="api-key"
                    type="password"
                    autoComplete="current-password"
                    autoFocus
                    placeholder="Cole a API key"
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    className="pl-9"
                    disabled={submitting}
                    required
                  />
                </div>
              </FormField>
              {error && (
                <div role="alert" className="rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-700 dark:text-red-400">
                  {error}
                </div>
              )}
            </CardContent>
            <CardFooter className="justify-end border-0 bg-transparent">
              <Button type="submit" loading={submitting} disabled={!key.trim()}>
                Conectar
              </Button>
            </CardFooter>
          </form>
        </Card>
        <p className="mt-6 text-center text-xs text-subtle">
          Autenticado em <code className="font-mono">/api/v1/stats</code>. A chave fica em{' '}
          <code className="font-mono">sessionStorage</code> nesta aba.
        </p>
      </div>
    </div>
  );
}
