import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, FileText, PlusCircle, History, Download, Server,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { useSetup } from '@/contexts/SetupContext';

const items: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: '/',             label: 'Dashboard',              icon: LayoutDashboard, end: true },
  { to: '/xroad',        label: 'X-Road',                 icon: Server },
  { to: '/sign',         label: 'Assinar certificado',    icon: PlusCircle },
  { to: '/certificates', label: 'Certificados',           icon: FileText },
  { to: '/downloads',    label: 'Downloads',              icon: Download },
  { to: '/audit',        label: 'Registro de auditoria',  icon: History },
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
        'flex h-full w-64 shrink-0 flex-col overflow-y-auto rounded-r-2xl bg-white p-4 shadow-xs',
        'dark:bg-gray-800',
      )}
    >
      <div className="mb-8 pr-3 sm:px-2">
        <div className="truncate text-sm font-bold text-primary">X-Road CA</div>
        <div className="text-xs text-muted">Console administrativo</div>
      </div>

      <nav className="flex-1">
        <ul className="space-y-0.5">
          {items.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) => cn(
                  'flex items-center py-2 pl-4 pr-3 text-sm font-medium transition-colors',
                  isActive
                    ? 'nav-active-light dark:nav-active-dark'
                    : 'nav-idle-light dark:nav-idle-dark',
                )}
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive ? 'text-blue-500' : 'text-gray-400 dark:text-gray-500',
                      )}
                      aria-hidden="true"
                    />
                    <span className="ml-4">{label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-4 border-t border-subtle pt-4">
        <p className="truncate text-xs font-semibold text-primary">{orgLabel}</p>
        {identity?.ca_common_name && (
          <p className="mt-0.5 truncate font-mono text-[10px] text-subtle">
            {identity.ca_common_name}
          </p>
        )}
      </div>
    </aside>
  );
}
