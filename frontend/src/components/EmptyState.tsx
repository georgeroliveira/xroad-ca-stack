import type { ComponentType, ReactNode } from 'react';
import { cn } from '@/lib/cn';

type EmptyTone = 'neutral' | 'info' | 'warning' | 'success';

type IconComponent = ComponentType<{ className?: string }>;

interface EmptyStateProps {
  icon?: IconComponent;
  title: string;
  description?: string;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  tone?: EmptyTone;
  compact?: boolean;
  className?: string;
}

const toneIcon: Record<EmptyTone, string> = {
  neutral: 'from-gray-200 to-gray-100 dark:from-gray-700 dark:to-gray-800 text-gray-500',
  info: 'from-sky-200 to-sky-100 dark:from-sky-900 dark:to-sky-800 text-sky-600 dark:text-sky-400',
  warning: 'from-yellow-200 to-yellow-100 dark:from-yellow-900 dark:to-yellow-800 text-yellow-700 dark:text-yellow-400',
  success: 'from-green-200 to-green-100 dark:from-green-900 dark:to-green-800 text-green-700 dark:text-green-400',
};

/** Mosaic-inspired empty state: icon disc, title, body, optional CTAs. */
export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  tone = 'neutral',
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'mx-auto flex max-w-md flex-col items-center text-center',
        compact ? 'py-6' : 'py-12',
        className,
      )}
    >
      {Icon && (
        <div
          className={cn(
            'mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-t',
            toneIcon[tone],
          )}
        >
          <Icon className="h-7 w-7" aria-hidden={true} />
        </div>
      )}
      <h2 className="text-lg font-bold text-primary sm:text-xl">{title}</h2>
      {description && (
        <p className="mt-2 text-sm text-muted">{description}</p>
      )}
      {(action || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
