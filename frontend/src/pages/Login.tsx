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
    <div className="relative flex min-h-full items-center justify-center overflow-hidden px-4 py-12">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle label="always" />
      </div>
      <div className="pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-brand-300/25 blur-3xl dark:bg-brand-500/20" />
      <div className="pointer-events-none absolute -right-16 bottom-8 h-64 w-64 rounded-full bg-accent-500/15 blur-3xl" />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center justify-center gap-3">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-gradient p-2 shadow-sidebar ring-1 ring-white/20">
            <img src="/ignitek-logo.png" alt="Ignitek" className="h-11 w-11 object-contain" />
          </div>
          <p className="text-sm font-medium text-brand-800/80">Ignitek · X-Road Test CA</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-center text-xl">X-Road CA Console</CardTitle>
            <CardDescription className="text-center">
              Enter your API key to continue.
            </CardDescription>
          </CardHeader>
          <form onSubmit={onSubmit} noValidate>
            <CardContent className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">API Key</span>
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
        <p className="mt-6 text-center text-xs text-gray-500">
          Authenticated against <code className="font-mono">/api/v1/stats</code>. Key stored in <code className="font-mono">sessionStorage</code> for the lifetime of this tab.
        </p>
      </div>
    </div>
  );
}
