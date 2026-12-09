export type TipoServico = 'instalacao' | 'limpeza' | 'corretiva' | 'alteracao';
export type StatusOS = 'concluido' | 'pendente';
export type UserRole = 'admin' | 'tecnico';

export interface Perfil {
  id: string;
  nome: string;
  email: string | null;
  telefone?: string | null;
  role: UserRole;
  ativo: boolean;
  criado_em?: string;
}

export interface Loja {
  id: string;
  nome: string;
  codigo_ou_cnpj?: string;
  endereco: string;
  contato_local?: string;
  criado_em: string;
}

export interface ChecklistTemplate {
  id: string;
  tipo_servico: TipoServico;
  descricao_item: string;
  ordem: number;
  ativo: boolean;
}

export interface ChecklistItemMarcado {
  descricao: string;
  concluido: boolean;
  personalizado?: boolean;
}

export interface PecaUtilizada {
  nome: string;
  quantidade: number;
}

export interface OSFoto {
  id: string;
  os_id: string;
  tipo: 'antes' | 'depois';
  url_publica: string;
}

export interface OrdemServico {
  id: string;
  numero_os: number;
  codigo_os?: string | null;
  loja_id: string;
  setor_id?: string | null;
  aparelho_id?: string | null;
  tecnico_id: string;
  tipo_servico: TipoServico;
  status: StatusOS;
  motivo_pendencia?: string | null;
  inicio_em: string;
  fim_em: string;
  checklist_itens: ChecklistItemMarcado[];
  relatorio_texto: string;
  pecas_usadas: PecaUtilizada[];
  assinante_nome: string;
  assinante_doc: string;
  assinatura_url?: string | null;
  criado_em: string;
  lojas?: Loja;
  perfis?: Perfil;
  os_fotos?: OSFoto[];
}

export interface Agendamento {
  id: string;
  loja_id: string;
  tecnico_id: string | null;
  titulo: string;
  tipo_servico: TipoServico;
  data_agendada: string;
  hora_inicio: string;
  hora_fim?: string | null;
  observacoes?: string | null;
  status: 'agendado' | 'concluido' | 'cancelado';
  criado_em: string;
  lojas?: Loja;
  perfis?: Perfil;
}