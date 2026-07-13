import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, FileText, PlusCircle, History, Download, Server,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { useSetup } from '@/contexts/SetupContext';

const items: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: '/',             label: 'Dashboard',    icon: LayoutDashboard, end: true },
  { to: '/xroad',        label: 'X-Road',       icon: Server },
  { to: '/sign',         label: 'Assinar CSR',  icon: PlusCircle },
  { to: '/certificates', label: 'Certificados', icon: FileText },
  { to: '/downloads',    label: 'Downloads',    icon: Download },
  { to: '/audit',        label: 'Audit Log',    icon: History },
];

interface SidebarProps {
  onNavigate?: () => void;
}

export default function Sidebar({ onNavigate }: SidebarProps) {
  const { identity } = useSetup();
  const orgLabel = identity?.organization ?? 'X-Road CA';

  return (
    <aside
      className={cn(
        'flex h-full w-60 shrink-0 flex-col border-r',
        'border-brand-200 bg-white',
        'dark:border-brand-800 dark:bg-brand-950',
      )}
    >
      <div className="flex h-14 items-center border-b border-brand-200 px-4 dark:border-brand-800">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold tracking-tight text-brand-950 dark:text-brand-50">
            X-Road CA
          </div>
          <div className="text-xs text-brand-500 dark:text-brand-400">Admin Console</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-2 scrollbar-thin">
        <ul className="space-y-0.5">
          {items.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) => cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'nav-active-light dark:nav-active-dark'
                    : 'nav-idle-light dark:nav-idle-dark',
                )}
              >
                <Icon className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-brand-200 px-4 py-3 dark:border-brand-800">
        <p className="truncate text-xs font-medium text-brand-700 dark:text-brand-300">{orgLabel}</p>
        {identity?.ca_common_name && (
          <p className="mt-0.5 truncate font-mono text-[10px] text-brand-400">
            {identity.ca_common_name}
          </p>
        )}
      </div>
    </aside>
  );
}
