import { useNavigate } from 'react-router-dom';
import { LogOut, Menu } from 'lucide-react';
import { Button } from '@/components/ui';
import HealthIndicator from '@/components/HealthIndicator';
import ThemeToggle from '@/components/ThemeToggle';
import { useAuth } from '@/contexts/AuthContext';

interface HeaderProps {
  onOpenSidebar(): void;
}

export default function Header({ onOpenSidebar }: HeaderProps) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const onLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-brand-200 bg-white/80 px-4 backdrop-blur-md dark:border-brand-800 dark:bg-brand-950/80 sm:px-6">
      <button
        onClick={onOpenSidebar}
        className="-ml-2 rounded-md p-2 text-brand-600 transition-colors hover:bg-brand-100 hover:text-brand-950 dark:text-brand-400 dark:hover:bg-brand-900 dark:hover:text-brand-50 lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>
      <div className="flex-1" />
      <HealthIndicator />
      <ThemeToggle />
      <Button variant="outline" size="sm" onClick={onLogout}>
        <LogOut className="h-4 w-4" />
        <span className="hidden sm:inline">Logout</span>
      </Button>
    </header>
  );
}
