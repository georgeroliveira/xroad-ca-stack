import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import App from './App';
import { AuthProvider } from '@/contexts/AuthContext';
import { SetupProvider } from '@/contexts/SetupContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import SetupGate from '@/components/SetupGate';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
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
  </React.StrictMode>,
);
