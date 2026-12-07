import React from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Login } from './pages/Login';
import { TecnicoDashboard } from './pages/TecnicoDashboard';
import { AdminDashboard } from './pages/AdminDashboard';

const AppRoutes: React.FC = () => {
  const { session, perfil, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white text-sm font-semibold">
        Carregando sistema...
      </div>
    );
  }

  if (!session || !perfil) {
    return <Login />;
  }

  if (!perfil.ativo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4 text-center">
        <div className="bg-white p-6 rounded-2xl shadow max-w-sm">
          <h2 className="font-bold text-red-600">Acesso Desativado</h2>
          <p className="text-xs text-slate-500 mt-1">
            Entre em contato com a administração para reativar seu usuário.
          </p>
        </div>
      </div>
    );
  }

  return perfil.role === 'admin' ? <AdminDashboard /> : <TecnicoDashboard />;
};

export function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}

export default App;
