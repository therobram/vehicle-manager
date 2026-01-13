import { useAuth, AuthProvider } from './context/AuthContext';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';

function AppContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-primary gap-4">
        <div className="animate-spin w-12 h-12 border-4 border-primary border-t-transparent rounded-full"></div>
        <p className="text-sm tracking-wider text-secondary animate-pulse">CARGANDO SISTEMA...</p>
      </div>
    );
  }

  return user ? <DashboardPage /> : <LoginPage />;
}

import { Toaster } from 'sonner';

export default function App() {
  return (
    <AuthProvider>
      <Toaster richColors theme="dark" position="top-center" />
      <AppContent />
    </AuthProvider>
  );
}
