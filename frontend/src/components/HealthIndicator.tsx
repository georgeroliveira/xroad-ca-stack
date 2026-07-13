import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';

const POLL_MS = 30_000;

export default function HealthIndicator() {
  const { data, isError, isLoading } = useQuery({
    queryKey: ['health'],
    queryFn: () => api.health(),
    refetchInterval: POLL_MS,
    retry: 1,
  });

  const healthy = !isError && data?.status === 'healthy';
  const unknown = isLoading && !data;
  const label = healthy ? 'API saudável'
    : unknown ? 'Verificando…'
    : 'API inacessível';
  const Icon = healthy || unknown ? CheckCircle2 : AlertCircle;

  return (
    <div className="flex items-center gap-2 text-sm text-muted" title={label}>
      <span className="relative flex h-2.5 w-2.5">
        {healthy && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-40 motion-reduce:animate-none" />
        )}
        <span
          className={cn(
            'relative inline-flex h-2.5 w-2.5 rounded-full',
            healthy ? 'bg-green-500' : unknown ? 'bg-gray-300' : 'bg-red-500',
          )}
        />
      </span>
      <Icon
        className={cn(
          'hidden h-4 w-4 sm:inline-block',
          healthy ? 'text-green-500' : 'text-gray-400',
        )}
        aria-hidden="true"
      />
      <span className="hidden sm:inline">{label}</span>
    </div>
  );
}
