import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';

type HealthState = 'unknown' | 'healthy' | 'unhealthy';

const POLL_MS = 30_000;

export default function HealthIndicator() {
  const [state, setState] = useState<HealthState>('unknown');

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const res = await api.health();
        if (!alive) return;
        setState(res?.status === 'healthy' ? 'healthy' : 'unhealthy');
      } catch {
        if (alive) setState('unhealthy');
      }
    };
    tick();
    const id = window.setInterval(tick, POLL_MS);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  const dot = state === 'healthy' ? 'bg-green-500'
            : state === 'unhealthy' ? 'bg-red-500'
            : 'bg-gray-300';
  const label = state === 'healthy' ? 'API healthy'
              : state === 'unhealthy' ? 'API unreachable'
              : 'Checking…';
  const Icon = state === 'unhealthy' ? AlertCircle : CheckCircle2;

  return (
    <div className="flex items-center gap-2 text-sm text-brand-800/80 dark:text-brand-200/80" title={label}>
      <span className="relative flex h-2.5 w-2.5">
        {state === 'healthy' && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-50" />
        )}
        <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', dot)} />
      </span>
      <Icon className="hidden h-4 w-4 sm:inline-block text-gray-400" aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </div>
  );
}
