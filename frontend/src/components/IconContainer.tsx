import type { ComponentType, ReactNode } from 'react';
import { cn } from '@/lib/cn';

type IconTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'water';

type IconComponent = ComponentType<{ className?: string }>;

interface IconContainerProps {
  icon?: IconComponent;
  children?: ReactNode;
  tone?: IconTone;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const tones: Record<IconTone, string> = {
  neutral: 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400',
  info: 'bg-sky-500/20 text-sky-600 dark:text-sky-400',
  success: 'bg-green-500/20 text-green-700 dark:text-green-400',
  warning: 'bg-yellow-500/20 text-yellow-700 dark:text-yellow-400',
  danger: 'bg-red-500/20 text-red-700 dark:text-red-400',
  water: 'bg-blue-500/20 text-blue-600 dark:text-blue-400',
};

const sizes = {
  sm: 'h-8 w-8 [&>svg]:h-4 [&>svg]:w-4',
  md: 'h-10 w-10 [&>svg]:h-5 [&>svg]:w-5',
  lg: 'h-12 w-12 [&>svg]:h-6 [&>svg]:w-6',
} as const;

/** Soft semantic icon disc — mosaic KPI style without rainbow clutter. */
export default function IconContainer({
  icon: Icon,
  children,
  tone = 'neutral',
  size = 'md',
  className,
}: IconContainerProps) {
  return (
    <div
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full',
        tones[tone],
        sizes[size],
        className,
      )}
    >
      {Icon ? <Icon className="shrink-0" aria-hidden={true} /> : children}
    </div>
  );
}
