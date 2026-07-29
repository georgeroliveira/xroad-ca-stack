/**
 * UI primitives — Mosaic structure + X-Road semantic tones.
 */
import {
  forwardRef, useEffect, useRef,
  type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes,
  type ReactNode, type SelectHTMLAttributes, type TableHTMLAttributes,
  type TdHTMLAttributes, type TextareaHTMLAttributes, type ThHTMLAttributes,
} from 'react';
import { Loader2, X } from 'lucide-react';
import { cn } from '@/lib/cn';

type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'ghost' | 'outline';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const variants: Record<ButtonVariant, string> = {
  primary: 'action-primary shadow-xs disabled:opacity-60',
  secondary: 'action-secondary shadow-xs disabled:opacity-60',
  destructive: 'bg-red-500 text-white shadow-xs hover:bg-red-600 disabled:opacity-60',
  ghost: 'bg-transparent text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700/50',
  outline: 'action-secondary disabled:opacity-60',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'px-2 py-1 text-sm',
  md: 'px-3 py-2 text-sm',
  lg: 'px-4 py-3 text-sm',
  icon: 'h-8 w-8 p-0',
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
        'inline-flex items-center justify-center gap-2 rounded-lg border border-transparent',
        'font-medium leading-5 transition-colors duration-150',
        'disabled:cursor-not-allowed',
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

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('surface-card', className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('border-b border-subtle px-5 py-4', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('text-lg font-semibold text-primary', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('mt-1 text-sm text-muted', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 py-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-b-xl border-t border-subtle bg-gray-50 px-5 py-4 dark:bg-gray-900/40', className)}
      {...props}
    />
  );
}

const fieldBase = cn(
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm shadow-xs',
  'text-gray-800 placeholder:text-gray-400',
  'hover:border-gray-300 focus:border-gray-300 focus:outline-none',
  'focus-visible:ring-2 focus-visible:ring-blue-500/20',
  'dark:border-gray-700/60 dark:bg-gray-900/30 dark:text-gray-100',
  'dark:placeholder:text-gray-500 dark:hover:border-gray-600',
  'disabled:cursor-not-allowed disabled:opacity-60',
);

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = 'text', ...props }, ref) => (
    <input ref={ref} type={type} className={cn(fieldBase, className)} {...props} />
  ),
);
Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select ref={ref} className={cn(fieldBase, className)} {...props} />
  ),
);
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(fieldBase, 'min-h-[8rem] font-mono', className)}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

type BadgeTone = 'gray' | 'green' | 'red' | 'yellow' | 'blue' | 'sky';

const badgeTones: Record<BadgeTone, string> = {
  gray: 'bg-gray-400/20 text-gray-600 dark:text-gray-300',
  green: 'status-success',
  red: 'status-danger',
  yellow: 'status-warning',
  blue: 'bg-blue-500/20 text-blue-700 dark:text-blue-400',
  sky: 'status-info',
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
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-center text-xs font-medium',
        badgeTones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-lg bg-gray-200 dark:bg-gray-700', className)} {...props} />;
}

export function Table({ className, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto scrollbar-thin">
      <table className={cn('w-full text-sm', className)} {...props} />
    </div>
  );
}

export function THead(props: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className="border-b border-subtle bg-gray-50 text-xs uppercase text-gray-400 dark:bg-gray-700/50 dark:text-gray-500"
      {...props}
    />
  );
}

export function TBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60" {...props} />;
}

export function TR({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/30', className)} {...props} />;
}

export function TH({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn('px-2 py-3 text-left font-semibold first:pl-5 last:pr-5', className)}
      {...props}
    />
  );
}

export function TD({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn('whitespace-nowrap px-2 py-3 text-gray-800 first:pl-5 last:pr-5 dark:text-gray-100', className)}
      {...props}
    />
  );
}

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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/30 px-4 py-6"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-lg rounded-lg bg-white shadow-lg outline-none dark:bg-gray-800"
      >
        <div className="flex items-start justify-between gap-4 border-b border-subtle px-5 py-3">
          <div className="min-w-0">
            {title && <h2 className="font-semibold text-primary">{title}</h2>}
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="-m-1 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children && <div className="px-5 pt-4 text-sm text-secondary">{children}</div>}
        {footer && (
          <div className="flex justify-end gap-2 px-5 py-4">{footer}</div>
        )}
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  valid: 'Válido',
  revoked: 'Revogado',
  hold: 'Suspenso',
  expiring: 'Expirando',
};

export function StatusBadge({ status }: { status: string }) {
  const tone: BadgeTone =
    status === 'valid' ? 'green' :
    status === 'revoked' ? 'red' :
    // Suspenso é reversível — amarelo, não vermelho.
    status === 'hold' ? 'yellow' :
    status === 'expiring' ? 'yellow' :
    'gray';
  return <Badge tone={tone}>{STATUS_LABEL[status] ?? status}</Badge>;
}

export function ProfileBadge({ profile }: { profile: string }) {
  const tone: BadgeTone = profile === 'auth' ? 'blue' : 'sky';
  return <Badge tone={tone}>{profile === 'auth' ? 'Auth' : profile === 'sign' ? 'Sign' : profile}</Badge>;
}
