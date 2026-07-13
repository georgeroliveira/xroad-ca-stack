import { useTheme } from '@/contexts/ThemeContext';
import { cn } from '@/lib/cn';
import IgnitekIcon from '@/components/IgnitekIcon';
import type { IgnitekIconName } from '@/lib/ignitek-icons';

type LabelMode = 'always' | 'responsive' | 'never';

interface ThemeToggleProps {
  label?: LabelMode;
  fullWidth?: boolean;
  className?: string;
}

export default function ThemeToggle({
  label = 'responsive',
  fullWidth = false,
  className,
}: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const labelText = isDark ? 'Modo claro' : 'Modo escuro';
  const iconName: IgnitekIconName = isDark ? 'themeLight' : 'themeDark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(
        'group inline-flex items-center justify-center gap-2.5 rounded-xl border font-medium transition-all duration-200',
        'border-brand-200/80 bg-white/95 text-brand-800 shadow-sm',
        'hover:border-brand-300 hover:bg-brand-50 hover:shadow-card',
        'dark:border-brand-600/45 dark:bg-brand-900/55 dark:text-brand-100',
        'dark:hover:border-brand-500/60 dark:hover:bg-brand-800/65 dark:hover:shadow-glow',
        'active:scale-[0.98]',
        fullWidth ? 'h-10 w-full px-3 text-sm' : 'h-9 px-3 text-sm',
        className,
      )}
      aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
      title={labelText}
    >
      <span
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg p-1 transition-transform duration-200',
          'bg-gradient-to-br from-brand-50 to-brand-100/90 ring-1 ring-brand-200/60',
          'group-hover:scale-105',
          'dark:from-brand-800/80 dark:to-brand-900/60 dark:ring-brand-600/40',
        )}
      >
        <IgnitekIcon name={iconName} size="sm" className="h-[18px] w-[18px]" />
      </span>
      {label !== 'never' && (
        <span className={cn(label === 'responsive' && 'hidden sm:inline')}>
          {labelText}
        </span>
      )}
    </button>
  );
}
