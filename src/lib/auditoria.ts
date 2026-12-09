import { supabase } from './supabase';

export type TipoEventoAuditoria = 'login' | 'logout' | 'create' | 'update' | 'delete';

export type ModuloAuditoria =
  | 'auth'
  | 'os'
  | 'lojas'
  | 'setores'
  | 'aparelhos'
  | 'equipe'
  | 'agenda'
  | 'insumos'
  | 'checklists';

export const EMAIL_AUDITORIA_EXCLUSIVO = 'mb4571339@gmail.com';

export function isEmailAuditoriaAutorizado(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === EMAIL_AUDITORIA_EXCLUSIVO;
}

interface RegistrarLogParams {
  evento: TipoEventoAuditoria;
  modulo: ModuloAuditoria;
  descricao: string;
  detalhes?: Record<string, unknown>;
  usuarioOverride?: {
    id?: string | null;
    email?: string | null;
    nome?: string | null;
  };
}

export async function registrarLog({
  evento,
  modulo,
  descricao,
  detalhes = {},
  usuarioOverride,
}: RegistrarLogParams): Promise<void> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    let user = sessionData?.session?.user ?? null;

    if (!user && !usuarioOverride?.email) {
      const { data: userData } = await supabase.auth.getUser();
      user = userData?.user ?? null;
    }

    const email = (usuarioOverride?.email || user?.email || '').trim();
    const userId = usuarioOverride?.id || user?.id || null;
    const nome =
      usuarioOverride?.nome ||
      (user?.user_metadata?.nome as string | undefined) ||
      (email ? email.split('@')[0] : 'Usuário');

    if (!email) {
      console.warn('registrarLog ignorado: nenhum e-mail de usuário encontrado na sessão.');
      return;
    }

    const { error } = await supabase.from('auditoria_logs').insert({
      usuario_id: userId,
      usuario_email: email,
      usuario_nome: nome,
      evento,
      modulo,
      descricao,
      detalhes,
    });

    if (error) {
      console.error('Falha ao gravar log de auditoria:', error.message, error);
    }
  } catch (err) {
    console.error('Erro inesperado no registrarLog:', err);
  }
}