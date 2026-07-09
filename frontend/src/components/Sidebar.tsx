import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, FileText, PlusCircle, History, Download, Shield, Server,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { useSetup } from '@/contexts/SetupContext';

const items = [
  { to: '/',             label: 'Dashboard',  icon: LayoutDashboard, end: true },
  { to: '/xroad',        label: 'X-Road',     icon: Server },
  { to: '/sign',         label: 'Assinar CSR', icon: PlusCircle },
  { to: '/certificates', label: 'Certificados', icon: FileText },
  { to: '/downloads',    label: 'Downloads',  icon: Download },
  { to: '/audit',        label: 'Audit Log',  icon: History },
];

interface SidebarProps {
  /** When the sidebar is rendered as a mobile drawer, the parent provides this. */
  onNavigate?: () => void;
}

export default function Sidebar({ onNavigate }: SidebarProps) {
  const { identity } = useSetup();
  const orgLabel = identity?.organization ?? 'X-Road CA';

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col rounded-r-2xl border border-gray-100 bg-white shadow-sidebar lg:rounded-2xl lg:border-gray-100">
      <div className="flex h-16 items-center gap-3 border-b border-gray-100 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 shadow-sm">
          <Shield className="h-5 w-5 text-white" aria-hidden="true" />
        </div>
        <div>
          <div className="text-sm font-semibold tracking-tight text-gray-900">X-Road CA</div>
          <div className="text-xs text-gray-500">Admin Console</div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto p-3 scrollbar-thin">
        <ul className="space-y-1">
          {items.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) => cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150',
                  isActive
                    ? 'bg-brand-50 text-brand-700 shadow-sm ring-1 ring-brand-100'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t border-gray-100 p-4 text-xs text-gray-500">
        <p className="font-medium text-gray-700">{orgLabel}</p>
        {identity?.ca_common_name && (
          <p className="mt-0.5 truncate font-mono text-[10px] text-gray-400">{identity.ca_common_name}</p>
        )}
      </div>
    </aside>
  );
}
