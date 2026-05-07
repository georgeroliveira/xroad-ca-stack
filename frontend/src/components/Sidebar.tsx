import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, FileText, PlusCircle, History, Download, Shield,
} from 'lucide-react';
import { cn } from '@/lib/cn';

const items = [
  { to: '/',             label: 'Dashboard',  icon: LayoutDashboard, end: true },
  { to: '/certificates', label: 'Certificates', icon: FileText },
  { to: '/sign',         label: 'Sign New',   icon: PlusCircle },
  { to: '/audit',        label: 'Audit Log',  icon: History },
  { to: '/downloads',    label: 'Downloads',  icon: Download },
];

interface SidebarProps {
  /** When the sidebar is rendered as a mobile drawer, the parent provides this. */
  onNavigate?: () => void;
}

export default function Sidebar({ onNavigate }: SidebarProps) {
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-gray-200 bg-white">
      <div className="flex h-16 items-center gap-2 border-b border-gray-200 px-6">
        <Shield className="h-6 w-6 text-brand-600" aria-hidden="true" />
        <div>
          <div className="text-sm font-semibold text-gray-900">X-Road CA</div>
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
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-gray-700 hover:bg-gray-100',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t border-gray-200 p-4 text-xs text-gray-500">
        <p className="font-medium text-gray-700">Test CA</p>
        <p className="mt-0.5">Not for production use.</p>
      </div>
    </aside>
  );
}
