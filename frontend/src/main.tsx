import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import App from './App';
import { AuthProvider } from '@/contexts/AuthContext';
import { SetupProvider } from '@/contexts/SetupContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import SetupGate from '@/components/SetupGate';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ThemeProvider>
          <SetupProvider>
            <SetupGate>
              <AuthProvider>
                <App />
                <Toaster position="top-right" richColors closeButton />
              </AuthProvider>
            </SetupGate>
          </SetupProvider>
        </ThemeProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
