import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { cn } from '@/lib/cn';

interface ThemeToggleProps {
  className?: string;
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
        'inline-flex items-center justify-center gap-2 rounded-full text-sm font-medium transition-colors',
        'text-gray-500 hover:bg-gray-100 hover:text-gray-800',
        'dark:text-gray-400 dark:hover:bg-gray-700/50 dark:hover:text-gray-100',
        withLabel ? 'h-9 border border-subtle bg-white px-3 dark:bg-gray-800' : 'h-8 w-8',
        className,
      )}
      aria-label={label}
      title={label}
    >
      {isDark ? (
        <Sun className="h-4 w-4 dark:block" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
      {withLabel && <span>{label}</span>}
    </button>
  );
}
