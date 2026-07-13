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
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-brand-100/80 bg-white/85 px-4 backdrop-blur-xl dark:border-brand-800/60 dark:bg-brand-950/75 sm:px-6">
      <button
        onClick={onOpenSidebar}
        className="-ml-2 rounded-lg p-2 text-brand-800 transition-colors hover:bg-brand-50 dark:text-white/80 dark:hover:bg-white/10 lg:hidden"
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
