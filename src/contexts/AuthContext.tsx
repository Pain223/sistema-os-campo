import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { Perfil } from '../types/database';
import { registrarLog } from '../lib/auditoria';

interface AuthContextType {
  session: Session | null;
  perfil: Perfil | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  perfil: null,
  loading: true,
  signOut: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [loading, setLoading] = useState(true);
  const ultimoLoginRegistradoRef = useRef<string | null>(null);

  const carregarPerfil = async (userId: string) => {
    const { data, error } = await supabase
      .from('perfis')
      .select('*')
      .eq('id', userId)
      .single();

    if (!error && data) {
      setPerfil(data as Perfil);
      return data as Perfil;
    }
    setLoading(false);
    return null;
  };

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session);
      if (session?.user) {
        await carregarPerfil(session.user.id);
        setLoading(false);
      } else {
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      setSession(session);
      if (session?.user) {
        const perfilCarregado = await carregarPerfil(session.user.id);
        setLoading(false);

        if (event === 'SIGNED_IN') {
          const chaveUnica = `${session.user.id}_${session.access_token.slice(-12)}`;
          if (ultimoLoginRegistradoRef.current !== chaveUnica) {
            ultimoLoginRegistradoRef.current = chaveUnica;
            const nomeUsuario =
              perfilCarregado?.nome ||
              (session.user.user_metadata?.nome as string | undefined) ||
              session.user.email ||
              'Usuário';

            registrarLog({
              evento: 'login',
              modulo: 'auth',
              descricao: `${nomeUsuario} (${session.user.email}) entrou no sistema.`,
              detalhes: {
                role: perfilCarregado?.role || null,
              },
              usuarioOverride: {
                id: session.user.id,
                email: session.user.email,
                nome: nomeUsuario,
              },
            });
          }
        }
      } else {
        setPerfil(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    if (session?.user) {
      const nomeUsuario = perfil?.nome || session.user.email || 'Usuário';
      await registrarLog({
        evento: 'logout',
        modulo: 'auth',
        descricao: `${nomeUsuario} (${session.user.email}) saiu do sistema.`,
        usuarioOverride: {
          id: session.user.id,
          email: session.user.email,
          nome: nomeUsuario,
        },
      });
    }
    ultimoLoginRegistradoRef.current = null;
    await supabase.auth.signOut();
    setPerfil(null);
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{ session, perfil, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);