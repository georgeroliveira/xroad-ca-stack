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
    <header className="sticky top-0 z-30">
      <div className="flex h-16 items-center gap-3 border-b border-subtle bg-white/90 px-4 backdrop-blur-md dark:bg-gray-900/90 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="-ml-1 flex h-8 w-8 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700/50 lg:hidden"
          aria-label="Abrir menu"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="flex-1" />
        <div className="flex items-center gap-3">
          <HealthIndicator />
          <ThemeToggle />
          <div className="hidden h-6 w-px bg-gray-200 dark:bg-gray-700 sm:block" aria-hidden="true" />
          <Button variant="outline" size="sm" onClick={onLogout}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sair</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
