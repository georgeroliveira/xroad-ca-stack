import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { useSetup } from '@/contexts/SetupContext';
import { useTheme } from '@/contexts/ThemeContext';
import ThemeToggle from '@/components/ThemeToggle';
import IgnitekIcon from '@/components/IgnitekIcon';
import type { IgnitekIconName } from '@/lib/ignitek-icons';

const items: { to: string; label: string; icon: IgnitekIconName; end?: boolean }[] = [
  { to: '/',             label: 'Dashboard',    icon: 'dashboard',    end: true },
  { to: '/xroad',        label: 'X-Road',       icon: 'xroad' },
  { to: '/sign',         label: 'Assinar CSR',  icon: 'sign' },
  { to: '/certificates', label: 'Certificados', icon: 'certificates' },
  { to: '/downloads',    label: 'Downloads',    icon: 'downloads' },
  { to: '/audit',        label: 'Audit Log',    icon: 'audit' },
];

interface SidebarProps {
  onNavigate?: () => void;
}

export default function Sidebar({ onNavigate }: SidebarProps) {
  const { identity } = useSetup();
  const { theme } = useTheme();
  const orgLabel = identity?.organization ?? 'X-Road CA';
  const isDark = theme === 'dark';

  return (
    <aside
      className={cn(
        'flex h-full w-64 shrink-0 flex-col overflow-hidden rounded-r-2xl lg:rounded-2xl',
        'border border-brand-100/90 bg-white/95 shadow-card backdrop-blur-sm',
        'dark:border-transparent dark:bg-brand-gradient dark:shadow-sidebar',
      )}
    >
      <div
        className={cn(
          'flex h-16 items-center gap-3 border-b px-5',
          'border-brand-100 dark:border-white/10',
        )}
      >
        <div
          className={cn(
            'relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl',
            'bg-brand-50 ring-1 ring-brand-200/80',
            'dark:bg-white/10 dark:ring-white/20',
          )}
        >
          <img src="/ignitek-logo.png" alt="Ignitek" className="h-8 w-8 object-contain" />
          <span className="absolute bottom-0 left-0 top-0 w-0.5 bg-accent-gradient" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold tracking-tight text-brand-950 dark:text-white">
            X-Road CA
          </div>
          <div className="text-xs text-brand-600/70 dark:text-white/55">Admin Console</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 scrollbar-thin">
        <ul className="space-y-1">
          {items.map(({ to, label, icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) => cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150',
                  isActive
                    ? 'nav-active-light dark:nav-active-dark'
                    : 'nav-idle-light dark:nav-idle-dark',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-md p-1',
                    'bg-white/80 ring-1 ring-brand-100/80 shadow-sm',
                    'dark:bg-white/10 dark:ring-white/15',
                  )}
                >
                  <IgnitekIcon
                    name={icon}
                    darkBg={icon === 'xroad' && isDark}
                    size="sm"
                    className="h-[18px] w-[18px]"
                  />
                </span>
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div
        className={cn(
          'space-y-3 border-t p-4',
          'border-brand-100 bg-brand-50/40',
          'dark:border-white/10 dark:bg-black/10',
        )}
      >
        <ThemeToggle label="always" fullWidth />
        <div className="text-xs text-brand-700 dark:text-white/55">
          <p className="font-medium text-brand-900 dark:text-white/90">{orgLabel}</p>
          {identity?.ca_common_name && (
            <p className="mt-0.5 truncate font-mono text-[10px] text-brand-500 dark:text-white/45">
              {identity.ca_common_name}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
