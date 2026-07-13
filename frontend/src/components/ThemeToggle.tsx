import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { cn } from '@/lib/cn';

interface ThemeToggleProps {
  className?: string;
  /** Show text label (login/setup) */
  withLabel?: boolean;
}

export default function ThemeToggle({ className, withLabel = false }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Modo claro' : 'Modo escuro';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md border text-sm font-medium transition-colors',
        'border-brand-200 bg-white text-brand-700',
        'hover:bg-brand-50 hover:text-brand-950',
        'dark:border-brand-700 dark:bg-brand-900 dark:text-brand-300',
        'dark:hover:bg-brand-800 dark:hover:text-brand-50',
        withLabel ? 'h-9 px-3' : 'h-8 w-8',
        className,
      )}
      aria-label={label}
      title={label}
    >
      {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
      {withLabel && <span>{label}</span>}
    </button>
  );
}
