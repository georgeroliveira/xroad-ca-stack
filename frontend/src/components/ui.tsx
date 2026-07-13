/**
 * Minimal shadcn-style UI primitives implemented directly with Tailwind.
 * Kept in one file because each component is small and they share a tone.
 */
import {
  forwardRef, useEffect, useRef,
  type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes,
  type ReactNode, type SelectHTMLAttributes, type TableHTMLAttributes,
  type TdHTMLAttributes, type TextareaHTMLAttributes, type ThHTMLAttributes,
} from 'react';
import { Loader2, X } from 'lucide-react';
import { cn } from '@/lib/cn';

/* -------------------------------------------------------------------------- */
/*  Button                                                                    */
/* -------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'ghost' | 'outline';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const variants: Record<ButtonVariant, string> = {
  primary:     'btn-brand disabled:opacity-60 disabled:active:scale-100',
  secondary:   'bg-brand-100 text-brand-900 hover:bg-brand-200 disabled:opacity-60 dark:bg-brand-800 dark:text-brand-50 dark:hover:bg-brand-700',
  destructive: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/60',
  ghost:       'bg-transparent text-brand-700 hover:bg-brand-100 dark:text-brand-300 dark:hover:bg-brand-800',
  outline:     'border border-brand-200 bg-white text-brand-700 hover:bg-brand-50 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-200 dark:hover:bg-brand-800',
};

const sizes: Record<ButtonSize, string> = {
  sm:   'h-8 px-3 text-sm',
  md:   'h-10 px-4 text-sm',
  lg:   'h-11 px-6 text-base',
  icon: 'h-10 w-10 p-0',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, className, children, disabled, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium',
        'transition-colors duration-150 disabled:cursor-not-allowed',
        variants[variant], sizes[size], className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';

/* -------------------------------------------------------------------------- */
/*  Card                                                                      */
/* -------------------------------------------------------------------------- */

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('surface-card', className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-6 pt-5 pb-3', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3 className={cn('text-base font-semibold tracking-tight text-brand-950 dark:text-brand-50', className)} {...props} />
  );
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('mt-1 text-sm text-brand-500 dark:text-brand-400', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-6 pb-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-b-lg border-t border-brand-200 bg-brand-50/80 px-6 py-4 dark:border-brand-800 dark:bg-brand-950/50', className)}
      {...props}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  Input                                                                     */
/* -------------------------------------------------------------------------- */

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = 'text', ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        'flex h-10 w-full rounded-md border border-brand-200 bg-white px-3 py-2 text-sm',
        'placeholder:text-brand-400 transition-colors',
        'hover:border-brand-300',
        'focus-visible:border-accent-500 focus-visible:ring-2 focus-visible:ring-accent-500/20 focus-visible:outline-none',
        'dark:border-brand-700 dark:bg-brand-900 dark:text-brand-50 dark:placeholder:text-brand-500',
        'dark:hover:border-brand-600',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

/* -------------------------------------------------------------------------- */
/*  Select (native, styled)                                                   */
/* -------------------------------------------------------------------------- */

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-10 w-full rounded-md border border-brand-200 bg-white px-3 py-2 text-sm',
        'transition-colors hover:border-brand-300',
        'focus-visible:border-accent-500 focus-visible:ring-2 focus-visible:ring-accent-500/20 focus-visible:outline-none',
        'dark:border-brand-700 dark:bg-brand-900 dark:text-brand-50',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  ),
);
Select.displayName = 'Select';

/* -------------------------------------------------------------------------- */
/*  Textarea                                                                  */
/* -------------------------------------------------------------------------- */

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[8rem] w-full rounded-md border border-brand-200 bg-white px-3 py-2 text-sm font-mono',
        'placeholder:text-brand-400 transition-colors hover:border-brand-300',
        'focus-visible:border-accent-500 focus-visible:ring-2 focus-visible:ring-accent-500/20 focus-visible:outline-none',
        'dark:border-brand-700 dark:bg-brand-900 dark:text-brand-50 dark:placeholder:text-brand-500',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

/* -------------------------------------------------------------------------- */
/*  Badge                                                                     */
/* -------------------------------------------------------------------------- */

type BadgeTone = 'gray' | 'green' | 'red' | 'yellow' | 'blue';

const badgeTones: Record<BadgeTone, string> = {
  gray:   'bg-brand-100 text-brand-700 dark:bg-brand-800 dark:text-brand-300',
  green:  'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
  red:    'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
  yellow: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-400',
  blue:   'bg-accent-50 text-accent-700 dark:bg-accent-500/10 dark:text-accent-400',
};

export function Badge({
  tone = 'gray',
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium',
        badgeTones[tone], className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  Skeleton                                                                  */
/* -------------------------------------------------------------------------- */

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-md bg-brand-200/70 dark:bg-brand-800', className)} {...props} />;
}

/* -------------------------------------------------------------------------- */
/*  Table                                                                     */
/* -------------------------------------------------------------------------- */

export function Table({ className, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto scrollbar-thin">
      <table className={cn('w-full text-sm', className)} {...props} />
    </div>
  );
}

export function THead(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className="border-b border-brand-200 bg-brand-50 dark:border-brand-800 dark:bg-brand-950/80" {...props} />;
}

export function TBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className="divide-y divide-brand-100 dark:divide-brand-800" {...props} />;
}

export function TR({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('transition-colors hover:bg-brand-50 dark:hover:bg-brand-900/60', className)} {...props} />;
}

export function TH({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn(
        'px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-brand-500 dark:text-brand-400',
        className,
      )}
      {...props}
    />
  );
}

export function TD({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('px-4 py-3 text-brand-900 dark:text-brand-100', className)} {...props} />;
}

/* -------------------------------------------------------------------------- */
/*  Dialog (modal)                                                            */
/* -------------------------------------------------------------------------- */

interface DialogProps {
  open: boolean;
  onClose(): void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
}

export function Dialog({ open, onClose, title, description, children, footer }: DialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  // Close on Escape, lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 px-4 py-6 dark:bg-black/60"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md rounded-lg border border-brand-200 bg-white shadow-xl animate-in dark:border-brand-800 dark:bg-brand-900"
      >
        <div className="flex items-start justify-between gap-4 border-b border-brand-200 px-6 py-4 dark:border-brand-800">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold text-brand-950 dark:text-brand-50">{title}</h2>}
            {description && <p className="mt-1 text-sm text-brand-500 dark:text-brand-400">{description}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="-m-1 rounded-md p-1 text-brand-500 hover:bg-brand-100 hover:text-brand-950 dark:hover:bg-brand-800 dark:hover:text-brand-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children && <div className="px-6 py-4 text-sm text-brand-700 dark:text-brand-300">{children}</div>}
        {footer && (
          <div className="flex justify-end gap-2 border-t border-brand-200 px-6 py-4 dark:border-brand-800">{footer}</div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  StatusBadge — convenience wrapper                                         */
/* -------------------------------------------------------------------------- */

export function StatusBadge({ status }: { status: string }) {
  const tone: BadgeTone =
    status === 'valid'   ? 'green' :
    status === 'revoked' ? 'red'   :
    'gray';
  return <Badge tone={tone}>{status}</Badge>;
}

export function ProfileBadge({ profile }: { profile: string }) {
  const tone: BadgeTone = profile === 'auth' ? 'blue' : 'gray';
  return <Badge tone={tone}>{profile}</Badge>;
}
