import React, { useEffect, useState } from 'react';
import {
  LogOut,
  FileText,
  Store,
  ListChecks,
  Search,
  Eye,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Download,
  MapPin,
  BarChart3,
  Package,
  Cpu,
  Layers,
  Phone,
  Building2,
  ExternalLink,
  RefreshCw,
  Pencil,
  Copy,
  Calendar,
  Users,
  ShieldCheck,
  FileSpreadsheet,
  X,
  CheckSquare,
  Square,
  Camera,
  Clock,
  Send,
  AlertCircle,
  Sun,
  Moon,
  BookmarkCheck,
  Check,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  OrdemServico,
  Loja,
  ChecklistTemplate,
  TipoServico,
  Perfil,
  ChecklistItemMarcado,
  PecaUtilizada,
  StatusOS,
  LojaSetor as LojaSetorDB,
  LojaAparelho as LojaAparelhoDB,
  AparelhoCatalogo,
} from '../types/database';
import {
  SERVICO_LABELS,
  formatarDataHora,
  calcularDuracao,
  dataUrlToBlob,
} from '../lib/utils';
import {
  isEmailAuditoriaAutorizado,
  registrarLog,
  TipoEventoAuditoria,
} from '../lib/auditoria';
import { isEmailPlanilhasRoseli } from '../lib/permissoes';
import { ModalComprovanteOS } from '../components/shared/ModalComprovanteOS';
import { ModalEditarOS, OrdemServicoEditavel } from '../components/shared/ModalEditarOS';
import { SignaturePad } from '../components/shared/SignaturePad';
import { SeletorFotosEtapaOS } from '../components/shared/SeletorFotosEtapaOS';
import { AgendaAdmin } from '../components/admin/AgendaAdmin';
import { EquipeAdmin } from '../components/admin/EquipeAdmin';
import { PlanilhasClientesRoseli } from '../components/admin/PlanilhasClientesRoseli';

interface LojaExpandida extends Loja {
  razao_social?: string | null;
  cnpj_cpf?: string | null;
  telefone?: string | null;
  email_contato?: string | null;
  observacoes?: string | null;
}

interface OrdemServicoExpandida extends OrdemServico {
  codigo_os?: string | null;
  setor_id?: string | null;
  aparelho_id?: string | null;
}

type LojaSetor = LojaSetorDB;
type LojaAparelho = LojaAparelhoDB;

interface TecnicoLocalizacao {
  tecnico_id: string;
  latitude: number;
  longitude: number;
  precisao_metros?: number | null;
  em_atendimento: boolean;
  loja_atual_nome?: string | null;
  atualizado_em: string;
}

interface InsumoItem {
  id: string;
  nome: string;
  categoria: string;
  unidade: string;
  ativo: boolean;
}

interface AuditoriaLogItem {
  id: string;
  usuario_id: string | null;
  usuario_email: string;
  usuario_nome: string | null;
  evento: TipoEventoAuditoria;
  modulo: string;
  descricao: string;
  detalhes: Record<string, unknown> | null;
  criado_em: string;
}

const EVENTO_BADGE: Record<TipoEventoAuditoria, { label: string; badgeClass: string }> = {
  login: { label: 'Entrada', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  logout: { label: 'Saída', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  create: { label: 'Criação', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  update: { label: 'Alteração', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  delete: { label: 'Exclusão', badgeClass: 'bg-red-50 text-red-700 border-red-200' },
};

const EMAILS_PLANILHAS_AUTORIZADOS = [
  'roseli@arconvenience.com',
  'mb4571339@gmail.com',
];

const SUGESTOES_BTUS = [
  '9.000 BTUs',
  '12.000 BTUs',
  '18.000 BTUs',
  '24.000 BTUs',
  '36.000 BTUs',
  '60.000 BTUs',
];

const FRASES_RAPIDAS = [
  'Equipamento testado e aprovado.',
  'Peça defeituosa substituída.',
  'Limpeza e organização concluídas.',
  'Validado junto ao gerente da loja.',
];

export const AdminDashboard: React.FC = () => {
  const { session, perfil, signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const isAdmin = perfil?.role === 'admin';
  const emailLogado = (session?.user?.email || '').trim().toLowerCase();
  const podeVerAuditoria = isEmailAuditoriaAutorizado(session?.user?.email);
  const podeUsarPlanilhasRoseli =
    isEmailPlanilhasRoseli(session?.user?.email) ||
    EMAILS_PLANILHAS_AUTORIZADOS.includes(emailLogado);

  const [abaAtiva, setAbaAtiva] = useState<
    | 'relatorios'
    | 'agenda'
    | 'lojas'
    | 'equipe'
    | 'mapa'
    | 'graficos'
    | 'insumos'
    | 'checklists'
    | 'auditoria'
    | 'planilhas_roseli'
  >('relatorios');

  const [ordens, setOrdens] = useState<OrdemServicoExpandida[]>([]);
  const [lojas, setLojas] = useState<LojaExpandida[]>([]);
  const [tecnicos, setTecnicos] = useState<Perfil[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [setores, setSetores] = useState<LojaSetor[]>([]);
  const [aparelhos, setAparelhos] = useState<LojaAparelho[]>([]);
  const [catalogoAparelhos, setCatalogoAparelhos] = useState<AparelhoCatalogo[]>([]);
  const [localizacoes, setLocalizacoes] = useState<TecnicoLocalizacao[]>([]);
  const [insumos, setInsumos] = useState<InsumoItem[]>([]);

  // Logs de Auditoria (exclusivo mb4571339@gmail.com)
  const [logsAuditoria, setLogsAuditoria] = useState<AuditoriaLogItem[]>([]);
  const [carregandoLogs, setCarregandoLogs] = useState(false);
  const [buscaLog, setBuscaLog] = useState('');
  const [filtroEventoLog, setFiltroEventoLog] = useState<string>('todos');
  const [filtroModuloLog, setFiltroModuloLog] = useState<string>('todos');

  // Filtros de OS
  const [busca, setBusca] = useState('');
  const [filtroServico, setFiltroServico] = useState<string>('todos');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [filtroTecnico, setFiltroTecnico] = useState<string>('todos');

  // Pesquisa de Clientes / Lojas
  const [buscaCliente, setBuscaCliente] = useState('');
  const [mostrarBuscaCliente, setMostrarBuscaCliente] = useState(false);

  // Modais e seleções
  const [osSelecionada, setOsSelecionada] = useState<OrdemServicoExpandida | null>(null);
  const [tecnicoModalOS, setTecnicoModalOS] = useState<Perfil | null>(null);
  const [osParaEditar, setOsParaEditar] = useState<OrdemServicoEditavel | null>(null);
  const [excluindoOsId, setExcluindoOsId] = useState<string | null>(null);
  const [lojaProntuario, setLojaProntuario] = useState<LojaExpandida | null>(null);
  const [filtroAparelhoHistorico, setFiltroAparelhoHistorico] = useState<string>('todos');

  // --- ESTADO DO MODAL DE NOVA ORDEM DE SERVIÇO ---
  const [mostrarNovaOS, setMostrarNovaOS] = useState(false);
  const [novaOsLojaId, setNovaOsLojaId] = useState('');
  const [novaOsSetorId, setNovaOsSetorId] = useState('');
  const [novaOsAparelhoId, setNovaOsAparelhoId] = useState('');
  const [novaOsTecnicoId, setNovaOsTecnicoId] = useState('');
  const [novaOsInicioEm, setNovaOsInicioEm] = useState('');
  const [novaOsTipoServico, setNovaOsTipoServico] = useState<TipoServico>('instalacao');
  const [novaOsChecklist, setNovaOsChecklist] = useState<ChecklistItemMarcado[]>([]);
  const [novaOsItemExtra, setNovaOsItemExtra] = useState('');
  const [novaOsRelatorio, setNovaOsRelatorio] = useState('');
  const [novaOsPecas, setNovaOsPecas] = useState<PecaUtilizada[]>([]);
  const [novaOsPecaNome, setNovaOsPecaNome] = useState('');
  const [novaOsCategoriaInsumo, setNovaOsCategoriaInsumo] = useState('Todas');
  const [novaOsFotosAntes, setNovaOsFotosAntes] = useState<File[]>([]);
  const [novaOsFotosDepois, setNovaOsFotosDepois] = useState<File[]>([]);
  const [novaOsStatus, setNovaOsStatus] = useState<StatusOS>('concluido');
  const [novaOsMotivoPendencia, setNovaOsMotivoPendencia] = useState('');
  const [novaOsAssinanteNome, setNovaOsAssinanteNome] = useState('');
  const [novaOsAssinanteDoc, setNovaOsAssinanteDoc] = useState('');
  const [novaOsAssinaturaUrl, setNovaOsAssinaturaUrl] = useState<string | null>(null);
  const [salvandoNovaOS, setSalvandoNovaOS] = useState(false);

  // Formulário Nova Loja / Cliente
  const [mostrarFormLoja, setMostrarFormLoja] = useState(false);
  const [novaLojaNome, setNovaLojaNome] = useState('');
  const [novaLojaRazao, setNovaLojaRazao] = useState('');
  const [novaLojaCnpj, setNovaLojaCnpj] = useState('');
  const [novaLojaTelefone, setNovaLojaTelefone] = useState('');
  const [novaLojaEndereco, setNovaLojaEndereco] = useState('');
  const [novaLojaObs, setNovaLojaObs] = useState('');

  // Edição de Cliente / Loja (somente admin)
  const [editandoLojaId, setEditandoLojaId] = useState<string | null>(null);
  const [editLojaNome, setEditLojaNome] = useState('');
  const [editLojaRazao, setEditLojaRazao] = useState('');
  const [editLojaCnpj, setEditLojaCnpj] = useState('');
  const [editLojaTelefone, setEditLojaTelefone] = useState('');
  const [editLojaEndereco, setEditLojaEndereco] = useState('');
  const [editLojaObs, setEditLojaObs] = useState('');
  const [salvandoLoja, setSalvandoLoja] = useState(false);

  // Formulário Novo Setor
  const [novoSetorNome, setNovoSetorNome] = useState('');
  const [novoSetorDesc, setNovoSetorDesc] = useState('');

  // Formulário Novo Aparelho / Equipamento (Memorização + Modelo + BTUs + Obs)
  const [novoAparelhoNome, setNovoAparelhoNome] = useState('');
  const [novoAparelhoModelo, setNovoAparelhoModelo] = useState('');
  const [novoAparelhoBtus, setNovoAparelhoBtus] = useState('');
  const [novoAparelhoQtd, setNovoAparelhoQtd] = useState<number>(1);
  const [novoAparelhoSerie, setNovoAparelhoSerie] = useState('');
  const [novoAparelhoSetorId, setNovoAparelhoSetorId] = useState('');
  const [novoAparelhoObs, setNovoAparelhoObs] = useState('');
  const [catalogoSelecionadoId, setCatalogoSelecionadoId] = useState('');

  // Edição rápida de Aparelho (corretiva / limpeza / atualização)
  const [aparelhoEditandoId, setAparelhoEditandoId] = useState<string | null>(null);
  const [editApNome, setEditApNome] = useState('');
  const [editApModelo, setEditApModelo] = useState('');
  const [editApBtus, setEditApBtus] = useState('');
  const [editApQtd, setEditApQtd] = useState<number>(1);
  const [editApSerie, setEditApSerie] = useState('');
  const [editApSetorId, setEditApSetorId] = useState('');
  const [editApObs, setEditApObs] = useState('');
  const [editApServico, setEditApServico] = useState<TipoServico | ''>('');

  // Cópia / Duplicação de Aparelho Memorizado (mesma loja, lote ou outra unidade)
  const [aparelhoParaCopiar, setAparelhoParaCopiar] = useState<LojaAparelho | null>(null);
  const [copiarLojaDestinoId, setCopiarLojaDestinoId] = useState('');
  const [copiarSetorDestinoId, setCopiarSetorDestinoId] = useState('');
  const [copiarQuantidade, setCopiarQuantidade] = useState<number>(1);
  const [copiarLimparSerie, setCopiarLimparSerie] = useState<boolean>(true);
  const [copiandoAparelho, setCopiandoAparelho] = useState<boolean>(false);

  // Formulário Insumos
  const [novoInsumoNome, setNovoInsumoNome] = useState('');
  const [novoInsumoCategoria, setNovoInsumoCategoria] = useState('Rede e Dados');
  const [novoInsumoUnidade, setNovoInsumoUnidade] = useState('un');

  // Formulário Checklists
  const [tipoChecklistEdit, setTipoChecklistEdit] = useState<TipoServico>('instalacao');
  const [novoItemTexto, setNovoItemTexto] = useState('');

  const formatarCodigoOS = (os: OrdemServicoExpandida) =>
    os.codigo_os || `OS-${String(os.numero_os).padStart(4, '0')}`;

  const formatarDescricaoEquipamento = (ap: LojaAparelho) => {
    const partes = [ap.marca_modelo, ap.potencia_btus].filter(Boolean);
    return partes.join(' • ');
  };

  const normalizarBtus = (valor?: string | null) => {
    const limpo = (valor || '').trim();
    if (!limpo) return null;
    return !/btu/i.test(limpo) ? `${limpo} BTUs` : limpo;
  };

  const pertenceAoTecnico = (os: OrdemServicoExpandida, tec: Perfil) => {
    const nomeTec = (tec.nome || '').trim().toLowerCase();
    const nomeOs = (os.perfis?.nome || '').trim().toLowerCase();
    return (
      os.tecnico_id === tec.id ||
      os.perfis?.id === tec.id ||
      (Boolean(nomeTec) && nomeOs === nomeTec)
    );
  };

  const excluirOS = async (os: OrdemServicoExpandida) => {
    if (!isAdmin) {
      alert('Apenas usuários com perfil de administrador podem excluir Ordens de Serviço.');
      return;
    }

    const codigo = formatarCodigoOS(os);
    const confirmou = window.confirm(
      `Deseja realmente excluir a ${codigo} (${os.lojas?.nome || 'Cliente'})? Essa ação não pode ser desfeita.`
    );
    if (!confirmou) return;

    setExcluindoOsId(os.id);
    const { error } = await supabase.from('ordens_servico').delete().eq('id', os.id);
    setExcluindoOsId(null);

    if (error) {
      alert(`Não foi possível excluir a OS: ${error.message}`);
      return;
    }

    setOrdens((prev) => prev.filter((item) => item.id !== os.id));
    if (osSelecionada?.id === os.id) setOsSelecionada(null);
    if (osParaEditar?.id === os.id) setOsParaEditar(null);

    registrarLog({
      evento: 'delete',
      modulo: 'os',
      descricao: `Excluiu a ${codigo} (${os.lojas?.nome || 'Cliente'}).`,
      detalhes: {
        os_id: os.id,
        codigo_os: codigo,
        loja_id: os.loja_id,
      },
    });
  };

  const carregarLogsAuditoria = async () => {
    if (!podeVerAuditoria) return;
    setCarregandoLogs(true);
    const { data, error } = await supabase
      .from('auditoria_logs')
      .select('*')
      .order('criado_em', { ascending: false })
      .limit(200);

    if (!error && data) {
      setLogsAuditoria(data as AuditoriaLogItem[]);
    }
    setCarregandoLogs(false);
  };

  const carregarTudo = async () => {
    const [
      { data: osData },
      { data: lojasData },
      { data: perfisData },
      { data: templatesData },
      { data: setoresData },
      { data: aparelhosData },
      { data: catalogoData },
      { data: locData },
      { data: insumosData },
    ] = await Promise.all([
      supabase
        .from('ordens_servico')
        .select('*, lojas(*), perfis(*), os_fotos(*)')
        .order('criado_em', { ascending: false }),
      supabase.from('lojas').select('*').order('nome'),
      supabase.from('perfis').select('*').order('nome'),
      supabase.from('checklist_templates').select('*').order('ordem'),
      supabase.from('loja_setores').select('*').order('nome'),
      supabase.from('loja_aparelhos').select('*').order('nome'),
      supabase.from('aparelhos_catalogo').select('*').order('nome'),
      supabase.from('tecnicos_localizacao').select('*'),
      supabase.from('insumos_catalogo').select('*').order('categoria').order('nome'),
    ]);

    if (osData) setOrdens(osData as OrdemServicoExpandida[]);
    if (lojasData) setLojas(lojasData as LojaExpandida[]);
    if (perfisData) setTecnicos(perfisData);
    if (templatesData) setTemplates(templatesData);
    if (setoresData) setSetores(setoresData as LojaSetor[]);
    if (aparelhosData) setAparelhos(aparelhosData as LojaAparelho[]);
    if (catalogoData) setCatalogoAparelhos(catalogoData as AparelhoCatalogo[]);
    if (locData) setLocalizacoes(locData as TecnicoLocalizacao[]);
    if (insumosData) setInsumos(insumosData as InsumoItem[]);

    if (podeVerAuditoria) {
      carregarLogsAuditoria();
    }
  };

  useEffect(() => {
    carregarTudo();

    const canalLoc = supabase
      .channel('realtime-localizacao-tecnicos')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tecnicos_localizacao' },
        (payload) => {
          const registro = payload.new as TecnicoLocalizacao;
          if (!registro?.tecnico_id) return;
          setLocalizacoes((prev) => {
            const existe = prev.some((l) => l.tecnico_id === registro.tecnico_id);
            if (existe) {
              return prev.map((l) => (l.tecnico_id === registro.tecnico_id ? registro : l));
            }
            return [...prev, registro];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(canalLoc);
    };
  }, [podeVerAuditoria]);

  useEffect(() => {
    if (abaAtiva === 'auditoria' && podeVerAuditoria) {
      carregarLogsAuditoria();
    }
  }, [abaAtiva, podeVerAuditoria]);

  useEffect(() => {
    if (abaAtiva === 'planilhas_roseli' && !podeUsarPlanilhasRoseli) {
      setAbaAtiva('relatorios');
    }
  }, [abaAtiva, podeUsarPlanilhasRoseli]);

  useEffect(() => {
    const itensPadrao = templates
      .filter((t) => t.tipo_servico === novaOsTipoServico)
      .map((t) => ({
        descricao: t.descricao_item,
        concluido: false,
        personalizado: false,
      }));
    setNovaOsChecklist(itensPadrao);
  }, [novaOsTipoServico, templates]);

  const abrirModalNovaOS = (lojaPreSelecionadaId = '') => {
    const primeiroTecnico =
      tecnicos.find((t) => t.role === 'tecnico')?.id || perfil?.id || '';
    const lojaInicial = lojaPreSelecionadaId || lojas[0]?.id || '';

    setNovaOsLojaId(lojaInicial);
    setNovaOsSetorId('');
    setNovaOsAparelhoId('');
    setNovaOsTecnicoId(primeiroTecnico);
    setNovaOsInicioEm(new Date().toISOString());
    setNovaOsTipoServico('instalacao');
    setNovaOsItemExtra('');
    setNovaOsRelatorio('');
    setNovaOsPecas([]);
    setNovaOsPecaNome('');
    setNovaOsCategoriaInsumo('Todas');
    setNovaOsFotosAntes([]);
    setNovaOsFotosDepois([]);
    setNovaOsStatus('concluido');
    setNovaOsMotivoPendencia('');
    setNovaOsAssinanteNome('');
    setNovaOsAssinanteDoc('');
    setNovaOsAssinaturaUrl(null);
    setMostrarNovaOS(true);
  };

  const novaOsAssinaturaValida = Boolean(
    novaOsAssinaturaUrl &&
      novaOsAssinaturaUrl.trim().startsWith('data:image/') &&
      novaOsAssinaturaUrl.length > 100
  );

  const novaOsPodeEnviar = Boolean(
    novaOsLojaId &&
      novaOsTecnicoId &&
      novaOsRelatorio.trim() &&
      novaOsAssinanteNome.trim() &&
      novaOsAssinanteDoc.trim() &&
      novaOsAssinaturaValida
  );

  const adicionarNovaOsPeca = (nome: string) => {
    if (!nome.trim()) return;
    setNovaOsPecas((prev) => {
      const existente = prev.find((p) => p.nome.toLowerCase() === nome.trim().toLowerCase());
      if (existente) {
        return prev.map((p) =>
          p.nome.toLowerCase() === nome.trim().toLowerCase()
            ? { ...p, quantidade: p.quantidade + 1 }
            : p
        );
      }
      return [...prev, { nome: nome.trim(), quantidade: 1 }];
    });
    setNovaOsPecaNome('');
  };

  const alterarQtdNovaOsPeca = (index: number, delta: number) => {
    setNovaOsPecas((prev) =>
      prev
        .map((p, i) => (i === index ? { ...p, quantidade: p.quantidade + delta } : p))
        .filter((p) => p.quantidade > 0)
    );
  };

  const salvarNovaOS = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novaOsLojaId) {
      alert('Selecione o cliente / loja.');
      return;
    }
    if (!novaOsTecnicoId) {
      alert('Selecione o técnico responsável.');
      return;
    }
    if (!novaOsRelatorio.trim()) {
      alert('Preencha o relatório descritivo da Ordem de Serviço.');
      return;
    }
    if (!novaOsAssinanteNome.trim() || !novaOsAssinanteDoc.trim()) {
      alert('Informe o nome e cargo/documento de quem recebeu o serviço.');
      return;
    }
    if (!novaOsAssinaturaValida || !novaOsAssinaturaUrl) {
      alert('A assinatura do responsável é obrigatória para lançar a OS.');
      return;
    }

    setSalvandoNovaOS(true);
    try {
      let assinaturaUrl: string | null = null;
      const blob = await dataUrlToBlob(novaOsAssinaturaUrl);
      const fileName = `assinaturas/${Date.now()}_${novaOsTecnicoId}.png`;
      const { error: upErr } = await supabase.storage
        .from('evidencias-os')
        .upload(fileName, blob, { contentType: 'image/png' });

      if (upErr) throw upErr;

      const { data: pubData } = supabase.storage
        .from('evidencias-os')
        .getPublicUrl(fileName);
      assinaturaUrl = pubData.publicUrl;

      const { data: osCriada, error: osErr } = await supabase
        .from('ordens_servico')
        .insert({
          loja_id: novaOsLojaId,
          setor_id: novaOsSetorId || null,
          aparelho_id: novaOsAparelhoId || null,
          tecnico_id: novaOsTecnicoId,
          tipo_servico: novaOsTipoServico,
          status: novaOsStatus,
          motivo_pendencia: novaOsStatus === 'pendente' ? novaOsMotivoPendencia : null,
          inicio_em: novaOsInicioEm || new Date().toISOString(),
          fim_em: new Date().toISOString(),
          checklist_itens: novaOsChecklist,
          relatorio_texto: novaOsRelatorio.trim(),
          pecas_usadas: novaOsPecas,
          assinante_nome: novaOsAssinanteNome.trim(),
          assinante_doc: novaOsAssinanteDoc.trim(),
          assinatura_url: assinaturaUrl,
        })
        .select()
        .single();

      if (osErr || !osCriada) throw osErr;

      if (novaOsAparelhoId) {
        const agoraIso = new Date().toISOString();
        await supabase
          .from('loja_aparelhos')
          .update({
            ultima_manutencao_em: agoraIso,
            ultimo_tipo_servico: novaOsTipoServico,
          })
          .eq('id', novaOsAparelhoId);
      }

      const uploadFotos = async (arquivos: File[], tipo: 'antes' | 'depois') => {
        for (const file of arquivos) {
          const ext = file.name.split('.').pop() || 'jpg';
          const path = `fotos/${osCriada.id}/${tipo}_${Date.now()}_${Math.random()
            .toString(36)
            .slice(2, 6)}.${ext}`;
          const { error: fotoUpErr } = await supabase.storage
            .from('evidencias-os')
            .upload(path, file);

          if (!fotoUpErr) {
            const { data: pubUrl } = supabase.storage.from('evidencias-os').getPublicUrl(path);
            await supabase.from('os_fotos').insert({
              os_id: osCriada.id,
              tipo,
              url_publica: pubUrl.publicUrl,
            });
          }
        }
      };

      await uploadFotos(novaOsFotosAntes, 'antes');
      await uploadFotos(novaOsFotosDepois, 'depois');

      const lojaNome = lojas.find((l) => l.id === novaOsLojaId)?.nome || 'Cliente';
      const codigoGerado =
        (osCriada as { codigo_os?: string }).codigo_os ||
        `OS-${String(osCriada.numero_os).padStart(4, '0')}`;

      registrarLog({
        evento: 'create',
        modulo: 'os',
        descricao: `Abriu pelo painel a ${codigoGerado} (${
          SERVICO_LABELS[novaOsTipoServico].label
        } • ${novaOsStatus === 'concluido' ? 'Concluído' : 'Pendente'}) para "${lojaNome}".`,
        detalhes: {
          os_id: osCriada.id,
          codigo_os: codigoGerado,
          loja_id: novaOsLojaId,
          aparelho_id: novaOsAparelhoId || null,
          tecnico_id: novaOsTecnicoId,
          status: novaOsStatus,
        },
      });

      setMostrarNovaOS(false);
      await carregarTudo();
      alert(`Ordem de Serviço ${codigoGerado} criada com sucesso!`);
    } catch (err) {
      console.error(err);
      alert(
        `Erro ao criar a Ordem de Serviço: ${
          err instanceof Error ? err.message : 'verifique os dados e a conexão.'
        }`
      );
    } finally {
      setSalvandoNovaOS(false);
    }
  };

  // --- AÇÕES DE LOJAS / CLIENTES ---
  const cadastrarLoja = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novaLojaNome.trim() || !novaLojaEndereco.trim()) return;

    const { data, error } = await supabase
      .from('lojas')
      .insert({
        nome: novaLojaNome.trim(),
        endereco: novaLojaEndereco.trim(),
        razao_social: novaLojaRazao.trim() || null,
        cnpj_cpf: novaLojaCnpj.trim() || null,
        telefone: novaLojaTelefone.trim() || null,
        observacoes: novaLojaObs.trim() || null,
      })
      .select()
      .single();

    if (error) {
      alert(`Não foi possível cadastrar o cliente: ${error.message}`);
      return;
    }

    if (data) {
      const nova = data as LojaExpandida;
      setLojas((prev) => [...prev, nova].sort((a, b) => a.nome.localeCompare(b.nome)));
      setLojaProntuario(nova);
      registrarLog({
        evento: 'create',
        modulo: 'lojas',
        descricao: `Cadastrou o cliente/loja "${nova.nome}".`,
        detalhes: { loja_id: nova.id, endereco: nova.endereco },
      });
      setNovaLojaNome('');
      setNovaLojaRazao('');
      setNovaLojaCnpj('');
      setNovaLojaTelefone('');
      setNovaLojaEndereco('');
      setNovaLojaObs('');
      setMostrarFormLoja(false);
    }
  };

  const iniciarEdicaoLoja = (loja: LojaExpandida) => {
    if (!isAdmin) return;
    setEditandoLojaId(loja.id);
    setEditLojaNome(loja.nome || '');
    setEditLojaRazao(loja.razao_social || '');
    setEditLojaCnpj(loja.cnpj_cpf || '');
    setEditLojaTelefone(loja.telefone || '');
    setEditLojaEndereco(loja.endereco || '');
    setEditLojaObs(loja.observacoes || '');
  };

  const cancelarEdicaoLoja = () => {
    setEditandoLojaId(null);
    setEditLojaNome('');
    setEditLojaRazao('');
    setEditLojaCnpj('');
    setEditLojaTelefone('');
    setEditLojaEndereco('');
    setEditLojaObs('');
  };

  const salvarEdicaoLoja = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      alert('Apenas administradores podem editar os dados do cliente.');
      return;
    }
    if (!editandoLojaId || !editLojaNome.trim() || !editLojaEndereco.trim()) return;

    setSalvandoLoja(true);
    const payload = {
      nome: editLojaNome.trim(),
      razao_social: editLojaRazao.trim() || null,
      cnpj_cpf: editLojaCnpj.trim() || null,
      telefone: editLojaTelefone.trim() || null,
      endereco: editLojaEndereco.trim(),
      observacoes: editLojaObs.trim() || null,
    };

    const { data, error } = await supabase
      .from('lojas')
      .update(payload)
      .eq('id', editandoLojaId)
      .select()
      .single();

    setSalvandoLoja(false);

    if (error) {
      alert(`Não foi possível atualizar o cliente: ${error.message}`);
      return;
    }

    const atualizada = (data || {
      ...(lojas.find((l) => l.id === editandoLojaId) || {}),
      ...payload,
    }) as LojaExpandida;

    setLojas((prev) =>
      prev
        .map((l) => (l.id === editandoLojaId ? atualizada : l))
        .sort((a, b) => a.nome.localeCompare(b.nome))
    );
    if (lojaProntuario?.id === editandoLojaId) {
      setLojaProntuario(atualizada);
    }

    registrarLog({
      evento: 'update',
      modulo: 'lojas',
      descricao: `Editou os dados do cliente/loja "${atualizada.nome}".`,
      detalhes: { loja_id: atualizada.id, endereco: atualizada.endereco },
    });

    cancelarEdicaoLoja();
  };

  const removerLoja = async (loja: LojaExpandida) => {
    const confirmou = window.confirm(
      `Deseja realmente excluir o cliente "${loja.nome}"? Todas as OS, setores e equipamentos vinculados a esta unidade serão apagados.`
    );
    if (!confirmou) return;

    const { error } = await supabase.from('lojas').delete().eq('id', loja.id);
    if (error) {
      alert(`Não foi possível excluir o cliente: ${error.message}`);
      return;
    }

    setLojas((prev) => prev.filter((l) => l.id !== loja.id));
    setOrdens((prev) => prev.filter((o) => o.loja_id !== loja.id));
    if (lojaProntuario?.id === loja.id) {
      setLojaProntuario(null);
      cancelarEdicaoLoja();
    }
    registrarLog({
      evento: 'delete',
      modulo: 'lojas',
      descricao: `Excluiu o cliente/loja "${loja.nome}".`,
      detalhes: { loja_id: loja.id },
    });
  };

  // --- AÇÕES DE SETORES ---
  const cadastrarSetor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lojaProntuario || !novoSetorNome.trim()) return;

    const { data, error } = await supabase
      .from('loja_setores')
      .insert({
        loja_id: lojaProntuario.id,
        nome: novoSetorNome.trim(),
        descricao: novoSetorDesc.trim() || null,
      })
      .select()
      .single();

    if (error) {
      alert(`Não foi possível criar o setor: ${error.message}`);
      return;
    }

    if (data) {
      const novoSetor = data as LojaSetor;
      setSetores((prev) => [...prev, novoSetor]);
      registrarLog({
        evento: 'create',
        modulo: 'setores',
        descricao: `Criou o setor "${novoSetor.nome}" na loja "${lojaProntuario.nome}".`,
        detalhes: { setor_id: novoSetor.id, loja_id: lojaProntuario.id },
      });
      setNovoSetorNome('');
      setNovoSetorDesc('');
    }
  };

  const removerSetor = async (id: string) => {
    const setorAlvo = setores.find((s) => s.id === id);
    const { error } = await supabase.from('loja_setores').delete().eq('id', id);
    if (error) {
      alert(`Não foi possível remover o setor: ${error.message}`);
      return;
    }
    setSetores((prev) => prev.filter((s) => s.id !== id));
    registrarLog({
      evento: 'delete',
      modulo: 'setores',
      descricao: `Removeu o setor "${setorAlvo?.nome || id}"${
        lojaProntuario ? ` da loja "${lojaProntuario.nome}"` : ''
      }.`,
      detalhes: { setor_id: id },
    });
  };

  // --- AÇÕES DE APARELHOS / EQUIPAMENTOS ---
  const preencherDoCatalogoMemorizado = (catalogoId: string) => {
    setCatalogoSelecionadoId(catalogoId);
    if (!catalogoId) return;
    const item = catalogoAparelhos.find((c) => c.id === catalogoId);
    if (!item) return;
    setNovoAparelhoNome(item.nome);
    setNovoAparelhoModelo(item.marca_modelo || '');
    setNovoAparelhoBtus(item.potencia_btus || '');
    if (item.observacoes_padrao && !novoAparelhoObs.trim()) {
      setNovoAparelhoObs(item.observacoes_padrao);
    }
  };

  const memorizarNoCatalogo = async (payload: {
    nome: string;
    marca_modelo: string | null;
    potencia_btus: string | null;
    observacoes_padrao?: string | null;
  }) => {
    const { data: catData } = await supabase
      .from('aparelhos_catalogo')
      .upsert(
        {
          nome: payload.nome,
          marca_modelo: payload.marca_modelo,
          potencia_btus: payload.potencia_btus,
          observacoes_padrao: payload.observacoes_padrao || null,
        },
        {
          onConflict: 'nome,marca_modelo,potencia_btus',
          ignoreDuplicates: false,
        }
      )
      .select()
      .maybeSingle();

    if (catData) {
      setCatalogoAparelhos((prev) => {
        const existe = prev.some((c) => c.id === (catData as AparelhoCatalogo).id);
        const lista = existe
          ? prev.map((c) =>
              c.id === (catData as AparelhoCatalogo).id ? (catData as AparelhoCatalogo) : c
            )
          : [...prev, catData as AparelhoCatalogo];
        return lista.sort((a, b) => a.nome.localeCompare(b.nome));
      });
    } else {
      const { data: recarregado } = await supabase
        .from('aparelhos_catalogo')
        .select('*')
        .order('nome');
      if (recarregado) setCatalogoAparelhos(recarregado as AparelhoCatalogo[]);
    }
  };

  const cadastrarAparelho = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lojaProntuario || !novoAparelhoNome.trim()) return;

    const btusFormatado = normalizarBtus(novoAparelhoBtus);
    const modeloLimpo = novoAparelhoModelo.trim() || null;
    const obsLimpa = novoAparelhoObs.trim() || null;

    const { data, error } = await supabase
      .from('loja_aparelhos')
      .insert({
        loja_id: lojaProntuario.id,
        setor_id: novoAparelhoSetorId || null,
        nome: novoAparelhoNome.trim(),
        marca_modelo: modeloLimpo,
        potencia_btus: btusFormatado,
        quantidade: Math.max(1, Number(novoAparelhoQtd) || 1),
        numero_serie: novoAparelhoSerie.trim() || null,
        observacoes: obsLimpa,
      })
      .select()
      .single();

    if (error) {
      alert(`Não foi possível cadastrar o equipamento: ${error.message}`);
      return;
    }

    if (data) {
      const novoAp = data as LojaAparelho;
      setAparelhos((prev) => [...prev, novoAp]);

      await memorizarNoCatalogo({
        nome: novoAp.nome,
        marca_modelo: novoAp.marca_modelo || null,
        potencia_btus: novoAp.potencia_btus || null,
        observacoes_padrao: novoAp.observacoes || null,
      });

      registrarLog({
        evento: 'create',
        modulo: 'aparelhos',
        descricao: `Cadastrou e memorizou ${novoAp.quantidade}x "${novoAp.nome}"${
          novoAp.marca_modelo ? ` (${novoAp.marca_modelo})` : ''
        }${novoAp.potencia_btus ? ` • ${novoAp.potencia_btus}` : ''} na loja "${lojaProntuario.nome}".`,
        detalhes: {
          aparelho_id: novoAp.id,
          loja_id: lojaProntuario.id,
          potencia_btus: novoAp.potencia_btus,
        },
      });
      setNovoAparelhoNome('');
      setNovoAparelhoModelo('');
      setNovoAparelhoBtus('');
      setNovoAparelhoQtd(1);
      setNovoAparelhoSerie('');
      setNovoAparelhoSetorId('');
      setNovoAparelhoObs('');
      setCatalogoSelecionadoId('');
    }
  };

  const abrirModalCopiarAparelho = (ap: LojaAparelho) => {
    const lojaDefault = lojaProntuario?.id || ap.loja_id;
    const setorDefault = lojaDefault === ap.loja_id ? ap.setor_id || '' : '';
    setAparelhoParaCopiar(ap);
    setCopiarLojaDestinoId(lojaDefault);
    setCopiarSetorDestinoId(setorDefault);
    setCopiarQuantidade(1);
    setCopiarLimparSerie(true);
  };

  const fecharModalCopiarAparelho = () => {
    setAparelhoParaCopiar(null);
    setCopiarLojaDestinoId('');
    setCopiarSetorDestinoId('');
    setCopiarQuantidade(1);
    setCopiarLimparSerie(true);
  };

  const confirmarCopiaAparelho = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aparelhoParaCopiar || !copiarLojaDestinoId) return;

    const qtdLote = Math.max(1, Number(copiarQuantidade) || 1);
    const lojaDestinoNome =
      lojas.find((l) => l.id === copiarLojaDestinoId)?.nome || 'Unidade';

    setCopiandoAparelho(true);
    try {
      const { data, error } = await supabase
        .from('loja_aparelhos')
        .insert({
          loja_id: copiarLojaDestinoId,
          setor_id: copiarSetorDestinoId || null,
          nome: aparelhoParaCopiar.nome,
          marca_modelo: aparelhoParaCopiar.marca_modelo || null,
          potencia_btus: aparelhoParaCopiar.potencia_btus || null,
          quantidade: qtdLote,
          numero_serie: copiarLimparSerie ? null : aparelhoParaCopiar.numero_serie || null,
          observacoes: aparelhoParaCopiar.observacoes || null,
        })
        .select()
        .single();

      if (error) {
        alert(`Não foi possível copiar o equipamento: ${error.message}`);
        return;
      }

      if (data) {
        const novoAp = data as LojaAparelho;
        setAparelhos((prev) => [...prev, novoAp]);

        await memorizarNoCatalogo({
          nome: novoAp.nome,
          marca_modelo: novoAp.marca_modelo || null,
          potencia_btus: novoAp.potencia_btus || null,
          observacoes_padrao: novoAp.observacoes || null,
        });

        registrarLog({
          evento: 'create',
          modulo: 'aparelhos',
          descricao: `Copiou ${qtdLote}x "${novoAp.nome}" (baseado em ${aparelhoParaCopiar.nome}) para a loja "${lojaDestinoNome}".`,
          detalhes: {
            origem_id: aparelhoParaCopiar.id,
            novo_id: novoAp.id,
            loja_destino_id: copiarLojaDestinoId,
            setor_destino_id: copiarSetorDestinoId || null,
            quantidade: qtdLote,
            limpou_serie: copiarLimparSerie,
          },
        });
      }

      fecharModalCopiarAparelho();
    } finally {
      setCopiandoAparelho(false);
    }
  };

  const iniciarEdicaoAparelho = (ap: LojaAparelho) => {
    setAparelhoEditandoId(ap.id);
    setEditApNome(ap.nome);
    setEditApModelo(ap.marca_modelo || '');
    setEditApBtus(ap.potencia_btus || '');
    setEditApQtd(ap.quantidade || 1);
    setEditApSerie(ap.numero_serie || '');
    setEditApSetorId(ap.setor_id || '');
    setEditApObs(ap.observacoes || '');
    setEditApServico(ap.ultimo_tipo_servico || '');
  };

  const cancelarEdicaoAparelho = () => {
    setAparelhoEditandoId(null);
    setEditApNome('');
    setEditApModelo('');
    setEditApBtus('');
    setEditApQtd(1);
    setEditApSerie('');
    setEditApSetorId('');
    setEditApObs('');
    setEditApServico('');
  };

  const salvarEdicaoAparelho = async (apOriginal: LojaAparelho) => {
    if (!editApNome.trim()) return;

    const btusFormatado = normalizarBtus(editApBtus);
    const modeloLimpo = editApModelo.trim() || null;
    const obsLimpa = editApObs.trim() || null;
    const qtdLimpa = Math.max(1, Number(editApQtd) || 1);

    const payloadUpdate: Partial<LojaAparelho> = {
      nome: editApNome.trim(),
      marca_modelo: modeloLimpo,
      potencia_btus: btusFormatado,
      quantidade: qtdLimpa,
      numero_serie: editApSerie.trim() || null,
      setor_id: editApSetorId || null,
      observacoes: obsLimpa,
    };

    if (editApServico) {
      payloadUpdate.ultimo_tipo_servico = editApServico;
      payloadUpdate.ultima_manutencao_em = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('loja_aparelhos')
      .update(payloadUpdate)
      .eq('id', apOriginal.id)
      .select()
      .single();

    if (error) {
      alert(`Não foi possível atualizar o equipamento: ${error.message}`);
      return;
    }

    const atualizado = (data || { ...apOriginal, ...payloadUpdate }) as LojaAparelho;
    setAparelhos((prev) => prev.map((item) => (item.id === apOriginal.id ? atualizado : item)));

    await memorizarNoCatalogo({
      nome: atualizado.nome,
      marca_modelo: atualizado.marca_modelo || null,
      potencia_btus: atualizado.potencia_btus || null,
      observacoes_padrao: atualizado.observacoes || null,
    });

    registrarLog({
      evento: 'update',
      modulo: 'aparelhos',
      descricao: `Atualizou o equipamento "${atualizado.nome}"${
        atualizado.ultimo_tipo_servico
          ? ` (${SERVICO_LABELS[atualizado.ultimo_tipo_servico].label})`
          : ''
      }${lojaProntuario ? ` na loja "${lojaProntuario.nome}"` : ''}.`,
      detalhes: {
        aparelho_id: atualizado.id,
        ultimo_tipo_servico: atualizado.ultimo_tipo_servico || null,
      },
    });

    cancelarEdicaoAparelho();
  };

  const alterarQuantidadeAparelho = async (ap: LojaAparelho, delta: number) => {
    const novaQtd = Math.max(1, (ap.quantidade || 1) + delta);
    const { error } = await supabase
      .from('loja_aparelhos')
      .update({ quantidade: novaQtd })
      .eq('id', ap.id);

    if (error) {
      alert(`Não foi possível atualizar a quantidade: ${error.message}`);
      return;
    }

    setAparelhos((prev) =>
      prev.map((item) => (item.id === ap.id ? { ...item, quantidade: novaQtd } : item))
    );
    registrarLog({
      evento: 'update',
      modulo: 'aparelhos',
      descricao: `Alterou quantidade de "${ap.nome}" para ${novaQtd}x${
        lojaProntuario ? ` na loja "${lojaProntuario.nome}"` : ''
      }.`,
      detalhes: { aparelho_id: ap.id, quantidade_nova: novaQtd },
    });
  };

  const removerAparelho = async (id: string) => {
    const apAlvo = aparelhos.find((a) => a.id === id);
    const { error } = await supabase.from('loja_aparelhos').delete().eq('id', id);
    if (error) {
      alert(`Não foi possível remover o equipamento: ${error.message}`);
      return;
    }
    setAparelhos((prev) => prev.filter((a) => a.id !== id));
    if (aparelhoEditandoId === id) cancelarEdicaoAparelho();
    if (filtroAparelhoHistorico === id) setFiltroAparelhoHistorico('todos');
    registrarLog({
      evento: 'delete',
      modulo: 'aparelhos',
      descricao: `Removeu o equipamento "${apAlvo?.nome || id}"${
        lojaProntuario ? ` da loja "${lojaProntuario.nome}"` : ''
      }.`,
      detalhes: { aparelho_id: id },
    });
  };

  // --- AÇÕES DE INSUMOS ---
  const adicionarInsumo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoInsumoNome.trim()) return;

    const { data, error } = await supabase
      .from('insumos_catalogo')
      .insert({
        nome: novoInsumoNome.trim(),
        categoria: novoInsumoCategoria,
        unidade: novoInsumoUnidade.trim() || 'un',
      })
      .select()
      .single();

    if (!error && data) {
      const novoIns = data as InsumoItem;
      setInsumos((prev) => [...prev, novoIns]);
      registrarLog({
        evento: 'create',
        modulo: 'insumos',
        descricao: `Adicionou o insumo "${novoIns.nome}" (${novoIns.categoria}).`,
        detalhes: { insumo_id: novoIns.id },
      });
      setNovoInsumoNome('');
    }
  };

  const removerInsumo = async (id: string) => {
    const insAlvo = insumos.find((i) => i.id === id);
    await supabase.from('insumos_catalogo').delete().eq('id', id);
    setInsumos((prev) => prev.filter((i) => i.id !== id));
    registrarLog({
      evento: 'delete',
      modulo: 'insumos',
      descricao: `Removeu o insumo "${insAlvo?.nome || id}".`,
      detalhes: { insumo_id: id },
    });
  };

  // --- AÇÕES DE CHECKLIST ---
  const adicionarTemplateChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoItemTexto.trim()) return;
    const { data, error } = await supabase
      .from('checklist_templates')
      .insert({
        tipo_servico: tipoChecklistEdit,
        descricao_item: novoItemTexto.trim(),
        ordem: templates.filter((t) => t.tipo_servico === tipoChecklistEdit).length + 1,
      })
      .select()
      .single();

    if (!error && data) {
      setTemplates((prev) => [...prev, data]);
      registrarLog({
        evento: 'create',
        modulo: 'checklists',
        descricao: `Adicionou item de checklist "${data.descricao_item}" em ${SERVICO_LABELS[tipoChecklistEdit].label}.`,
        detalhes: { template_id: data.id, tipo_servico: tipoChecklistEdit },
      });
      setNovoItemTexto('');
    }
  };

  const removerTemplateChecklist = async (id: string) => {
    const itemAlvo = templates.find((t) => t.id === id);
    await supabase.from('checklist_templates').delete().eq('id', id);
    setTemplates((prev) => prev.filter((t) => t.id !== id));
    registrarLog({
      evento: 'delete',
      modulo: 'checklists',
      descricao: `Removeu item de checklist "${itemAlvo?.descricao_item || id}".`,
      detalhes: { template_id: id },
    });
  };

  const exportarCSV = () => {
    const cabecalho = [
      'Codigo OS',
      'Data',
      'Loja',
      'Setor',
      'Equipamento',
      'Tecnico',
      'Servico',
      'Status',
      'Duracao',
      'Assinante',
    ];
    const linhas = ordensFiltradas.map((os) => {
      const setor = setores.find((s) => s.id === os.setor_id)?.nome || '-';
      const aparelho = aparelhos.find((a) => a.id === os.aparelho_id);
      const detalheAparelho = aparelho
        ? `${aparelho.nome}${
            formatarDescricaoEquipamento(aparelho)
              ? ` (${formatarDescricaoEquipamento(aparelho)})`
              : ''
          }`
        : '-';
      return [
        formatarCodigoOS(os),
        formatarDataHora(os.criado_em),
        `"${os.lojas?.nome || ''}"`,
        `"${setor}"`,
        `"${detalheAparelho}"`,
        `"${os.perfis?.nome || ''}"`,
        SERVICO_LABELS[os.tipo_servico].label,
        os.status,
        calcularDuracao(os.inicio_em, os.fim_em),
        `"${os.assinante_nome}"`,
      ];
    });
    const csv = [cabecalho.join(';'), ...linhas.map((l) => l.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorios-os-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const lojasFiltradas = lojas.filter((loja) => {
    const termo = buscaCliente.trim().toLowerCase();
    if (!termo) return true;
    return (
      (loja.nome || '').toLowerCase().includes(termo) ||
      (loja.razao_social || '').toLowerCase().includes(termo) ||
      (loja.endereco || '').toLowerCase().includes(termo) ||
      (loja.cnpj_cpf || '').toLowerCase().includes(termo) ||
      (loja.telefone || '').toLowerCase().includes(termo)
    );
  });

  const ordensFiltradas = ordens.filter((os) => {
    const codigo = formatarCodigoOS(os).toLowerCase();
    const matchBusca =
      (os.lojas?.nome || '').toLowerCase().includes(busca.toLowerCase()) ||
      codigo.includes(busca.toLowerCase()) ||
      String(os.numero_os).includes(busca) ||
      os.relatorio_texto.toLowerCase().includes(busca.toLowerCase());
    const matchServico = filtroServico === 'todos' || os.tipo_servico === filtroServico;
    const matchStatus = filtroStatus === 'todos' || os.status === filtroStatus;
    const matchTecnico = filtroTecnico === 'todos' || os.tecnico_id === filtroTecnico;
    return matchBusca && matchServico && matchStatus && matchTecnico;
  });

  const logsFiltrados = logsAuditoria.filter((log) => {
    const termo = buscaLog.toLowerCase();
    const matchBusca =
      !termo ||
      (log.usuario_nome || '').toLowerCase().includes(termo) ||
      log.usuario_email.toLowerCase().includes(termo) ||
      log.descricao.toLowerCase().includes(termo) ||
      log.modulo.toLowerCase().includes(termo);
    const matchEvento = filtroEventoLog === 'todos' || log.evento === filtroEventoLog;
    const matchModulo = filtroModuloLog === 'todos' || log.modulo === filtroModuloLog;
    return matchBusca && matchEvento && matchModulo;
  });

  const totalPendentes = ordens.filter((o) => o.status === 'pendente').length;
  const totalConcluidas = ordens.filter((o) => o.status === 'concluido').length;

  const rankingLojas = lojas
    .map((loja) => ({
      loja,
      total: ordens.filter((o) => o.loja_id === loja.id).length,
      pendentes: ordens.filter((o) => o.loja_id === loja.id && o.status === 'pendente').length,
    }))
    .sort((a, b) => b.total - a.total);

  const maxOsLoja = Math.max(...rankingLojas.map((r) => r.total), 1);

  const tecnicosProdutividade = tecnicos.filter((t) => t.role === 'tecnico');

  const setoresLojaAtual = setores.filter((s) => s.loja_id === lojaProntuario?.id);
  const aparelhosLojaAtual = aparelhos.filter((a) => a.loja_id === lojaProntuario?.id);
  const historicoLojaAtual = ordens.filter((o) => {
    if (o.loja_id !== lojaProntuario?.id) return false;
    if (filtroAparelhoHistorico !== 'todos' && o.aparelho_id !== filtroAparelhoHistorico) {
      return false;
    }
    return true;
  });

  const setoresNovaOS = setores.filter((s) => s.loja_id === novaOsLojaId);
  const setoresCopiarDestino = setores.filter((s) => s.loja_id === copiarLojaDestinoId);
  const aparelhosNovaOS = aparelhos.filter((a) => {
    if (a.loja_id !== novaOsLojaId) return false;
    if (novaOsSetorId && a.setor_id && a.setor_id !== novaOsSetorId) return false;
    return true;
  });
  const aparelhoSelecionadoNovaOS = aparelhos.find((a) => a.id === novaOsAparelhoId) || null;
  const categoriasNovaOS = ['Todas', ...Array.from(new Set(insumos.map((i) => i.categoria)))];
  const insumosNovaOS =
    novaOsCategoriaInsumo === 'Todas'
      ? insumos
      : insumos.filter((i) => i.categoria === novaOsCategoriaInsumo);

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-extrabold tracking-tight truncate">
                Painel Administrativo • Gestão de OS
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Olá, {perfil?.nome}
              </p>
            </div>

            <div className="flex items-center gap-1.5 lg:hidden shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                title={isDark ? 'Ativar Modo Claro' : 'Ativar Modo Noturno'}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 rounded-lg transition shrink-0"
              >
                {isDark ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-blue-300" />
                )}
              </button>

              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white bg-slate-800 px-2.5 py-1.5 rounded-lg shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" /> Sair
              </button>
            </div>
          </div>

          <nav className="flex items-center gap-1 sm:gap-1.5 bg-slate-800/90 p-1 rounded-xl overflow-x-auto lg:flex-wrap">
            <button
              type="button"
              onClick={() => setAbaAtiva('relatorios')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                abaAtiva === 'relatorios'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Relatórios / OS
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('agenda')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                abaAtiva === 'agenda'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Agenda
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('lojas')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                abaAtiva === 'lojas'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Store className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Clientes / Equipamentos
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('equipe')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                abaAtiva === 'equipe'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Equipe
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('mapa')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                abaAtiva === 'mapa'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Técnicos Ao Vivo
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('graficos')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                abaAtiva === 'graficos'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Gráficos
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('insumos')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                abaAtiva === 'insumos'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Package className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Insumos
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('checklists')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                abaAtiva === 'checklists'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Checklists
            </button>

            {podeUsarPlanilhasRoseli && (
              <button
                type="button"
                onClick={() => setAbaAtiva('planilhas_roseli')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                  abaAtiva === 'planilhas_roseli'
                    ? 'bg-emerald-600 text-white'
                    : 'text-emerald-300 hover:text-white'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Planilhas Clientes
              </button>
            )}

            {podeVerAuditoria && (
              <button
                type="button"
                onClick={() => setAbaAtiva('auditoria')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                  abaAtiva === 'auditoria'
                    ? 'bg-emerald-600 text-white'
                    : 'text-emerald-300 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Auditoria
              </button>
            )}
          </nav>

          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Ativar Modo Claro' : 'Ativar Modo Noturno'}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-xl transition shrink-0"
            >
              {isDark ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span>Claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-blue-300" />
                  <span>Noturno</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 px-3 py-2 rounded-xl shrink-0"
            >
              <LogOut className="w-4 h-4" /> Sair
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* ================= ABA 1: RELATÓRIOS / OS ================= */}
        {abaAtiva === 'relatorios' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                <p className="text-xs font-bold text-slate-400 uppercase">Total de OS</p>
                <p className="text-3xl font-extrabold text-slate-900 mt-1">{ordens.length}</p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                <p className="text-xs font-bold text-slate-400 uppercase">Concluídas</p>
                <p className="text-3xl font-extrabold text-emerald-600 mt-1">{totalConcluidas}</p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-red-200 shadow-sm">
                <p className="text-xs font-bold text-red-500 uppercase flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Pendentes / Retorno
                </p>
                <p className="text-3xl font-extrabold text-red-600 mt-1">{totalPendentes}</p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                <p className="text-xs font-bold text-slate-400 uppercase">Clientes / Lojas</p>
                <p className="text-3xl font-extrabold text-blue-600 mt-1">{lojas.length}</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  placeholder="Buscar por loja, OS-0001 ou palavra-chave..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <select
                value={filtroServico}
                onChange={(e) => setFiltroServico(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="todos">Todos os Serviços</option>
                <option value="instalacao">Instalação</option>
                <option value="limpeza">Limpeza</option>
                <option value="corretiva">Corretiva</option>
                <option value="alteracao">Alteração</option>
              </select>

              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="todos">Todos os Status</option>
                <option value="concluido">Concluído</option>
                <option value="pendente">Pendente / Retorno</option>
              </select>

              <select
                value={filtroTecnico}
                onChange={(e) => setFiltroTecnico(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="todos">Todos os Técnicos</option>
                {tecnicos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => abrirModalNovaOS()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl shadow-sm transition"
              >
                <Plus className="w-4 h-4" /> Nova Ordem de Serviço
              </button>

              <button
                type="button"
                onClick={exportarCSV}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition"
              >
                <Download className="w-4 h-4" /> Exportar Excel/CSV
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                      <th className="py-3.5 px-4">Código OS</th>
                      <th className="py-3.5 px-4">Data / Duração</th>
                      <th className="py-3.5 px-4">Cliente / Setor / Equipamento</th>
                      <th className="py-3.5 px-4">Técnico</th>
                      <th className="py-3.5 px-4">Serviço</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {ordensFiltradas.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                          Nenhuma Ordem de Serviço encontrada com os filtros atuais.
                        </td>
                      </tr>
                    ) : (
                      ordensFiltradas.map((os) => {
                        const setorObj = setores.find((s) => s.id === os.setor_id);
                        const aparelhoObj = aparelhos.find((a) => a.id === os.aparelho_id);
                        return (
                          <tr key={os.id} className="hover:bg-slate-50/80 transition">
                            <td className="py-3.5 px-4 font-extrabold text-blue-700">
                              {formatarCodigoOS(os)}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="text-xs font-medium text-slate-800">
                                {formatarDataHora(os.criado_em)}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                Duração: {calcularDuracao(os.inicio_em, os.fim_em)}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-slate-800">{os.lojas?.nome}</p>
                              {(setorObj || aparelhoObj) && (
                                <p className="text-[11px] text-slate-500">
                                  {setorObj ? `Setor: ${setorObj.nome}` : ''}
                                  {setorObj && aparelhoObj ? ' • ' : ''}
                                  {aparelhoObj
                                    ? `Equip.: ${aparelhoObj.nome}${
                                        formatarDescricaoEquipamento(aparelhoObj)
                                          ? ` (${formatarDescricaoEquipamento(aparelhoObj)})`
                                          : ''
                                      }`
                                    : ''}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-600">
                              {os.perfis?.nome}
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`text-xs px-2.5 py-1 rounded-full font-semibold border ${
                                  SERVICO_LABELS[os.tipo_servico].badgeClass
                                }`}
                              >
                                {SERVICO_LABELS[os.tipo_servico].label}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              {os.status === 'concluido' ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Concluído
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700 bg-red-50 px-2.5 py-1 rounded-full">
                                  <AlertTriangle className="w-3.5 h-3.5" /> Pendente
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setOsParaEditar(os as OrdemServicoEditavel)}
                                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:bg-amber-50 px-2.5 py-1.5 rounded-lg transition"
                                >
                                  <Pencil className="w-3.5 h-3.5" /> Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setOsSelecionada(os)}
                                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:bg-blue-50 px-3 py-1.5 rounded-lg transition"
                                >
                                  <Eye className="w-4 h-4" /> Ver OS / PDF
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    disabled={excluindoOsId === os.id}
                                    onClick={() => excluirOS(os)}
                                    title="Excluir OS (somente administrador)"
                                    className="inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50 px-2.5 py-1.5 rounded-lg transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Excluir
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* ================= ABA AGENDA ================= */}
        {abaAtiva === 'agenda' && <AgendaAdmin lojas={lojas} tecnicos={tecnicos} />}

        {/* ================= ABA EQUIPE / FUNCIONÁRIOS ================= */}
        {abaAtiva === 'equipe' && (
          <EquipeAdmin
            tecnicos={tecnicos}
            perfilAtualId={perfil?.id}
            onAtualizar={carregarTudo}
          />
        )}

        {/* ================= ABA 2: CLIENTES, SETORES, EQUIPAMENTOS E HISTÓRICO ================= */}
        {abaAtiva === 'lojas' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-extrabold text-slate-900 text-sm">
                  Clientes / Lojas ({lojasFiltradas.length}
                  {buscaCliente.trim() ? ` / ${lojas.length}` : ''})
                </h2>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMostrarBuscaCliente((prev) => {
                        const proximo = !prev;
                        if (!proximo) setBuscaCliente('');
                        return proximo;
                      });
                    }}
                    title="Pesquisar cliente"
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-xl border transition ${
                      mostrarBuscaCliente
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Buscar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMostrarFormLoja((v) => !v)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Novo Cliente
                  </button>
                </div>
              </div>

              {mostrarBuscaCliente && (
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    autoFocus
                    placeholder="Pesquisar cliente por nome, endereço ou CNPJ..."
                    value={buscaCliente}
                    onChange={(e) => setBuscaCliente(e.target.value)}
                    className="w-full pl-9 pr-14 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  {buscaCliente && (
                    <button
                      type="button"
                      onClick={() => setBuscaCliente('')}
                      className="text-[11px] font-bold text-slate-400 hover:text-slate-700 absolute right-2.5 top-2.5"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              )}

              {mostrarFormLoja && (
                <form
                  onSubmit={cadastrarLoja}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <p className="text-xs font-extrabold text-slate-800 uppercase">
                    Cadastrar Novo Cliente
                  </p>
                  <input
                    type="text"
                    required
                    placeholder="Nome Fantasia / Loja *"
                    value={novaLojaNome}
                    onChange={(e) => setNovaLojaNome(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Razão Social (opcional)"
                    value={novaLojaRazao}
                    onChange={(e) => setNovaLojaRazao(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="CNPJ / CPF"
                      value={novaLojaCnpj}
                      onChange={(e) => setNovaLojaCnpj(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Telefone / WhatsApp"
                      value={novaLojaTelefone}
                      onChange={(e) => setNovaLojaTelefone(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Endereço completo *"
                    value={novaLojaEndereco}
                    onChange={(e) => setNovaLojaEndereco(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Observações / Contato local"
                    value={novaLojaObs}
                    onChange={(e) => setNovaLojaObs(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setMostrarFormLoja(false)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-lg"
                    >
                      Salvar Cliente
                    </button>
                  </div>
                </form>
              )}

              <div className="divide-y max-h-[65vh] overflow-y-auto">
                {lojasFiltradas.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Nenhum cliente encontrado para "{buscaCliente}".
                  </p>
                ) : (
                  lojasFiltradas.map((loja) => {
                    const totalVisitas = ordens.filter((o) => o.loja_id === loja.id).length;
                    const totalEquip = aparelhos
                      .filter((a) => a.loja_id === loja.id)
                      .reduce((acc, a) => acc + (a.quantidade || 1), 0);
                    return (
                      <div
                        key={loja.id}
                        className={`py-3 px-3 rounded-xl transition flex items-center justify-between gap-2 ${
                          lojaProntuario?.id === loja.id ? 'bg-blue-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          onClick={() => {
                            setLojaProntuario(loja);
                            setFiltroAparelhoHistorico('todos');
                            cancelarEdicaoAparelho();
                            cancelarEdicaoLoja();
                          }}
                          className="flex-1 text-left"
                        >
                          <p className="font-bold text-sm text-slate-900">{loja.nome}</p>
                          <p className="text-xs text-slate-500 line-clamp-1">{loja.endereco}</p>
                          {totalEquip > 0 && (
                            <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                              {totalEquip} equipamento(s) memorizado(s)
                            </p>
                          )}
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2 py-1 rounded-lg">
                            {totalVisitas} OS
                          </span>
                          <button
                            onClick={() => removerLoja(loja)}
                            title="Excluir cliente"
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6">
              {!lojaProntuario ? (
                <div className="h-64 flex items-center justify-center text-sm text-slate-400 text-center">
                  Selecione um cliente ao lado ou clique em "+ Novo Cliente" para gerenciar setores,
                  memorização de aparelhos, alterações em corretivas/limpezas e histórico.
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="border-b pb-4 flex flex-wrap items-start justify-between gap-4">
                    <div className="flex-1 min-w-[240px]">
                      {isAdmin && editandoLojaId === lojaProntuario.id ? (
                        <form
                          onSubmit={salvarEdicaoLoja}
                          className="p-4 rounded-xl bg-amber-50/60 border border-amber-300 space-y-2.5"
                        >
                          <p className="text-xs font-extrabold text-amber-900 uppercase">
                            Editar Dados do Cliente (Admin)
                          </p>
                          <input
                            type="text"
                            required
                            placeholder="Nome Fantasia / Loja *"
                            value={editLojaNome}
                            onChange={(e) => setEditLojaNome(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-bold"
                          />
                          <input
                            type="text"
                            placeholder="Razão Social (opcional)"
                            value={editLojaRazao}
                            onChange={(e) => setEditLojaRazao(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="CNPJ / CPF"
                              value={editLojaCnpj}
                              onChange={(e) => setEditLojaCnpj(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                            />
                            <input
                              type="text"
                              placeholder="Telefone / WhatsApp"
                              value={editLojaTelefone}
                              onChange={(e) => setEditLojaTelefone(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                            />
                          </div>
                          <input
                            type="text"
                            required
                            placeholder="Endereço completo *"
                            value={editLojaEndereco}
                            onChange={(e) => setEditLojaEndereco(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Observações / Contato local"
                            value={editLojaObs}
                            onChange={(e) => setEditLojaObs(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={cancelarEdicaoLoja}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              disabled={salvandoLoja}
                              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {salvandoLoja ? 'Salvando...' : 'Salvar Cliente'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <h3 className="text-xl font-extrabold text-slate-900">
                            {lojaProntuario.nome}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">{lojaProntuario.endereco}</p>
                          <div className="flex flex-wrap gap-3 mt-2 text-xs text-slate-600">
                            {lojaProntuario.razao_social && (
                              <span className="inline-flex items-center gap-1">
                                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                                {lojaProntuario.razao_social}
                              </span>
                            )}
                            {lojaProntuario.cnpj_cpf && (
                              <span>CNPJ/CPF: {lojaProntuario.cnpj_cpf}</span>
                            )}
                            {lojaProntuario.telefone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="w-3.5 h-3.5 text-slate-400" />
                                {lojaProntuario.telefone}
                              </span>
                            )}
                          </div>
                          {lojaProntuario.observacoes && (
                            <p className="text-xs text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg mt-2 inline-block">
                              Obs.: {lojaProntuario.observacoes}
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isAdmin && editandoLojaId !== lojaProntuario.id && (
                        <button
                          type="button"
                          onClick={() => iniciarEdicaoLoja(lojaProntuario)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-extrabold rounded-xl transition"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Editar Cliente
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => abrirModalNovaOS(lojaProntuario.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl shadow-sm transition shrink-0"
                      >
                        <Plus className="w-4 h-4" /> Nova OS para este Cliente
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                      <h4 className="text-xs font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-blue-600" /> Setores do Cliente (
                        {setoresLojaAtual.length})
                      </h4>

                      <form onSubmit={cadastrarSetor} className="space-y-2">
                        <input
                          type="text"
                          required
                          placeholder="Nome do setor (ex.: Caixa, Estoque, Salão)"
                          value={novoSetorNome}
                          onChange={(e) => setNovoSetorNome(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Descrição (opcional)"
                            value={novoSetorDesc}
                            onChange={(e) => setNovoSetorDesc(e.target.value)}
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                          <button
                            type="submit"
                            className="px-3 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-lg shrink-0"
                          >
                            + Setor
                          </button>
                        </div>
                      </form>

                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {setoresLojaAtual.length === 0 ? (
                          <p className="text-[11px] text-slate-400">Nenhum setor cadastrado.</p>
                        ) : (
                          setoresLojaAtual.map((s) => (
                            <div
                              key={s.id}
                              className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200 text-xs"
                            >
                              <div>
                                <p className="font-bold text-slate-800">{s.nome}</p>
                                {s.descricao && (
                                  <p className="text-[11px] text-slate-400">{s.descricao}</p>
                                )}
                              </div>
                              <button
                                onClick={() => removerSetor(s.id)}
                                className="text-slate-400 hover:text-red-600 p-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
                          <Cpu className="w-4 h-4 text-emerald-600" /> Aparelhos Memorizados (
                          {aparelhosLojaAtual.reduce((acc, a) => acc + (a.quantidade || 1), 0)} un.)
                        </h4>
                        {catalogoAparelhos.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <BookmarkCheck className="w-3 h-3" /> {catalogoAparelhos.length} na memória
                          </span>
                        )}
                      </div>

                      {catalogoAparelhos.length > 0 && (
                        <div>
                          <select
                            value={catalogoSelecionadoId}
                            onChange={(e) => preencherDoCatalogoMemorizado(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50/60 text-xs font-semibold text-slate-800"
                          >
                            <option value="">
                              Puxar aparelho memorizado do catálogo (preencher automático)...
                            </option>
                            {catalogoAparelhos.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.nome}
                                {cat.marca_modelo ? ` • ${cat.marca_modelo}` : ''}
                                {cat.potencia_btus ? ` (${cat.potencia_btus})` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <form onSubmit={cadastrarAparelho} className="space-y-2">
                        <div className="grid grid-cols-12 gap-2">
                          <input
                            type="text"
                            required
                            placeholder="Aparelho / Equipamento *"
                            value={novoAparelhoNome}
                            onChange={(e) => setNovoAparelhoNome(e.target.value)}
                            className="col-span-5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Marca / Modelo"
                            value={novoAparelhoModelo}
                            onChange={(e) => setNovoAparelhoModelo(e.target.value)}
                            className="col-span-4 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                          <input
                            type="number"
                            min={1}
                            required
                            title="Quantidade de aparelhos"
                            placeholder="Qtd"
                            value={novoAparelhoQtd}
                            onChange={(e) => setNovoAparelhoQtd(Number(e.target.value))}
                            className="col-span-3 px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white text-center font-bold"
                          />
                        </div>

                        <div className="grid grid-cols-12 gap-2">
                          <div className="col-span-7">
                            <input
                              type="text"
                              list="sugestoes-btus-admin"
                              placeholder="Potência em BTUs (ex.: 12.000 BTUs)"
                              value={novoAparelhoBtus}
                              onChange={(e) => setNovoAparelhoBtus(e.target.value)}
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                            />
                            <datalist id="sugestoes-btus-admin">
                              {SUGESTOES_BTUS.map((btu) => (
                                <option key={btu} value={btu} />
                              ))}
                            </datalist>
                          </div>
                          <input
                            type="text"
                            placeholder="Nº de Série (opcional)"
                            value={novoAparelhoSerie}
                            onChange={(e) => setNovoAparelhoSerie(e.target.value)}
                            className="col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>

                        <div className="flex gap-2">
                          <select
                            value={novoAparelhoSetorId}
                            onChange={(e) => setNovoAparelhoSetorId(e.target.value)}
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                          >
                            <option value="">Setor (opcional)</option>
                            {setoresLojaAtual.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.nome}
                              </option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shrink-0"
                          >
                            + Memorizar
                          </button>
                        </div>

                        <input
                          type="text"
                          placeholder="Observações / notas do aparelho (opcional)"
                          value={novoAparelhoObs}
                          onChange={(e) => setNovoAparelhoObs(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                      </form>

                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {aparelhosLojaAtual.length === 0 ? (
                          <p className="text-[11px] text-slate-400">
                            Nenhum aparelho memorizado nesta unidade.
                          </p>
                        ) : (
                          aparelhosLojaAtual.map((ap) => {
                            const setorAp = setoresLojaAtual.find((s) => s.id === ap.setor_id);
                            const infoTec = formatarDescricaoEquipamento(ap);
                            const estaEditando = aparelhoEditandoId === ap.id;

                            if (estaEditando) {
                              return (
                                <div
                                  key={ap.id}
                                  className="p-3 rounded-lg border border-amber-300 bg-amber-50/50 space-y-2 text-xs"
                                >
                                  <div className="grid grid-cols-12 gap-1.5">
                                    <input
                                      type="text"
                                      value={editApNome}
                                      onChange={(e) => setEditApNome(e.target.value)}
                                      placeholder="Nome do aparelho"
                                      className="col-span-5 px-2.5 py-1 rounded border border-slate-300 bg-white text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={editApModelo}
                                      onChange={(e) => setEditApModelo(e.target.value)}
                                      placeholder="Marca / Modelo"
                                      className="col-span-4 px-2.5 py-1 rounded border border-slate-300 bg-white text-xs"
                                    />
                                    <input
                                      type="number"
                                      min={1}
                                      value={editApQtd}
                                      onChange={(e) => setEditApQtd(Number(e.target.value))}
                                      className="col-span-3 px-2 py-1 rounded border border-slate-300 bg-white text-xs text-center font-bold"
                                    />
                                  </div>

                                  <div className="grid grid-cols-2 gap-1.5">
                                    <input
                                      type="text"
                                      value={editApBtus}
                                      onChange={(e) => setEditApBtus(e.target.value)}
                                      placeholder="BTUs"
                                      className="px-2.5 py-1 rounded border border-slate-300 bg-white text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={editApSerie}
                                      onChange={(e) => setEditApSerie(e.target.value)}
                                      placeholder="Nº de Série"
                                      className="px-2.5 py-1 rounded border border-slate-300 bg-white text-xs"
                                    />
                                  </div>

                                  <div className="grid grid-cols-2 gap-1.5">
                                    <select
                                      value={editApSetorId}
                                      onChange={(e) => setEditApSetorId(e.target.value)}
                                      className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                                    >
                                      <option value="">Sem setor</option>
                                      {setoresLojaAtual.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.nome}
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      value={editApServico}
                                      onChange={(e) =>
                                        setEditApServico(e.target.value as TipoServico | '')
                                      }
                                      className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                                    >
                                      <option value="">Registrar tipo de serviço...</option>
                                      <option value="corretiva">Corretiva</option>
                                      <option value="limpeza">Limpeza</option>
                                      <option value="instalacao">Instalação</option>
                                      <option value="alteracao">Alteração</option>
                                    </select>
                                  </div>

                                  <input
                                    type="text"
                                    value={editApObs}
                                    onChange={(e) => setEditApObs(e.target.value)}
                                    placeholder="Alterações / observações de corretiva ou limpeza..."
                                    className="w-full px-2.5 py-1 rounded border border-slate-300 bg-white text-xs"
                                  />

                                  <div className="flex justify-end gap-1.5 pt-1">
                                    <button
                                      type="button"
                                      onClick={cancelarEdicaoAparelho}
                                      className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-600 font-semibold"
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => salvarEdicaoAparelho(ap)}
                                      className="inline-flex items-center gap-1 px-3 py-1 rounded bg-emerald-600 text-white font-bold"
                                    >
                                      <Check className="w-3.5 h-3.5" /> Salvar Alteração
                                    </button>
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={ap.id}
                                className="flex items-start justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="font-bold text-slate-800">
                                    <span className="inline-block bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded mr-1.5 font-extrabold">
                                      {ap.quantidade || 1}x
                                    </span>
                                    {ap.nome}{' '}
                                    {infoTec && (
                                      <span className="font-medium text-slate-600">
                                        — {infoTec}
                                      </span>
                                    )}
                                  </p>
                                  {(setorAp || ap.numero_serie || ap.ultimo_tipo_servico) && (
                                    <p className="text-[11px] text-slate-400 mt-0.5">
                                      {setorAp ? `Setor: ${setorAp.nome}` : ''}
                                      {setorAp && ap.numero_serie ? ' • ' : ''}
                                      {ap.numero_serie ? `S/N: ${ap.numero_serie}` : ''}
                                      {ap.ultimo_tipo_servico
                                        ? ` • Últ.: ${SERVICO_LABELS[ap.ultimo_tipo_servico].label}`
                                        : ''}
                                    </p>
                                  )}
                                  {ap.observacoes && (
                                    <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded mt-1 inline-block">
                                      {ap.observacoes}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => abrirModalCopiarAparelho(ap)}
                                    title="Copiar / duplicar aparelho (mesma loja, lote ou outra unidade)"
                                    className="p-1 rounded border border-blue-200 text-blue-700 hover:bg-blue-50"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => iniciarEdicaoAparelho(ap)}
                                    title="Editar aparelho / registrar corretiva ou limpeza"
                                    className="p-1 rounded border border-amber-200 text-amber-700 hover:bg-amber-50"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => alterarQuantidadeAparelho(ap, -1)}
                                    className="w-6 h-6 rounded border border-slate-200 font-bold text-slate-600 hover:bg-slate-100"
                                  >
                                    -
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => alterarQuantidadeAparelho(ap, 1)}
                                    className="w-6 h-6 rounded border border-slate-200 font-bold text-slate-600 hover:bg-slate-100"
                                  >
                                    +
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removerAparelho(ap.id)}
                                    className="text-slate-400 hover:text-red-600 p-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-extrabold text-slate-900">
                        Histórico de Ordens de Serviço ({historicoLojaAtual.length})
                      </h4>

                      {aparelhosLojaAtual.length > 0 && (
                        <select
                          value={filtroAparelhoHistorico}
                          onChange={(e) => setFiltroAparelhoHistorico(e.target.value)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        >
                          <option value="todos">Todos os Equipamentos</option>
                          {aparelhosLojaAtual.map((ap) => (
                            <option key={ap.id} value={ap.id}>
                              Histórico: {ap.nome} ({ap.quantidade || 1}x
                              {ap.potencia_btus ? ` • ${ap.potencia_btus}` : ''})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {historicoLojaAtual.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">
                        Nenhum atendimento registrado para este filtro ainda.
                      </p>
                    ) : (
                      historicoLojaAtual.map((os) => {
                        const setorOs = setoresLojaAtual.find((s) => s.id === os.setor_id);
                        const aparelhoOs = aparelhosLojaAtual.find((a) => a.id === os.aparelho_id);
                        return (
                          <div
                            key={os.id}
                            className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-4"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-sm text-blue-700">
                                  {formatarCodigoOS(os)}
                                </span>
                                <span
                                  className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                                    SERVICO_LABELS[os.tipo_servico].badgeClass
                                  }`}
                                >
                                  {SERVICO_LABELS[os.tipo_servico].label}
                                </span>
                                {setorOs && (
                                  <span className="text-[11px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full font-semibold">
                                    {setorOs.nome}
                                  </span>
                                )}
                                {aparelhoOs && (
                                  <span className="text-[11px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-semibold">
                                    {aparelhoOs.nome}
                                    {aparelhoOs.potencia_btus ? ` • ${aparelhoOs.potencia_btus}` : ''}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">
                                {os.relatorio_texto}
                              </p>
                              <p className="text-[11px] text-slate-400 mt-1">
                                {formatarDataHora(os.criado_em)} • Técnico: {os.perfis?.nome}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => setOsParaEditar(os as OrdemServicoEditavel)}
                                className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg"
                              >
                                Editar
                              </button>
                              <button
                                onClick={() => setOsSelecionada(os)}
                                className="text-xs font-bold text-blue-600 bg-white border px-3 py-1.5 rounded-lg"
                              >
                                Abrir OS
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= ABA 3: TÉCNICOS EM TEMPO REAL ================= */}
        {abaAtiva === 'mapa' && (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-blue-600" /> Localização dos Técnicos em Tempo
                  Real
                </h2>
                <p className="text-xs text-slate-500">
                  Acompanhe a posição GPS atualizada automaticamente enquanto os técnicos operam em
                  campo.
                </p>
              </div>
              <button
                onClick={carregarTudo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Atualizar Agora
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {tecnicos
                .filter((t) => t.role === 'tecnico')
                .map((tec) => {
                  const loc = localizacoes.find((l) => l.tecnico_id === tec.id);
                  return (
                    <div
                      key={tec.id}
                      className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-extrabold text-slate-900">{tec.nome}</p>
                          <p className="text-xs text-slate-400">Técnico em Campo</p>
                        </div>
                        {loc ? (
                          <span
                            className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                              loc.em_atendimento
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {loc.em_atendimento ? 'Em Atendimento' : 'Online / Disponível'}
                          </span>
                        ) : (
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-500">
                            Sem sinal GPS
                          </span>
                        )}
                      </div>

                      {loc ? (
                        <>
                          <div className="rounded-xl overflow-hidden border border-slate-200 h-44 bg-slate-100">
                            <iframe
                              title={`Mapa ${tec.nome}`}
                              width="100%"
                              height="100%"
                              frameBorder="0"
                              src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                                loc.longitude - 0.008
                              }%2C${loc.latitude - 0.006}%2C${loc.longitude + 0.008}%2C${
                                loc.latitude + 0.006
                              }&layer=mapnik&marker=${loc.latitude}%2C${loc.longitude}`}
                            />
                          </div>

                          <div className="text-xs text-slate-600 space-y-1">
                            {loc.loja_atual_nome && (
                              <p className="font-semibold text-slate-800">
                                Local: {loc.loja_atual_nome}
                              </p>
                            )}
                            <p>
                              Coordenadas: {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Última leitura: {formatarDataHora(loc.atualizado_em)}
                            </p>
                          </div>

                          <a
                            href={`https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-xl transition"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Abrir no Google Maps
                          </a>
                        </>
                      ) : (
                        <div className="h-44 rounded-xl border border-dashed border-slate-200 flex items-center justify-center text-xs text-slate-400 text-center px-4">
                          Aguardando o técnico abrir o aplicativo no celular com localização
                          ativada.
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* ================= ABA 4: GRÁFICOS E INDICADORES ================= */}
        {abaAtiva === 'graficos' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <div>
                <h3 className="font-extrabold text-slate-900">
                  Volume de Atendimentos por Loja / Cliente
                </h3>
                <p className="text-xs text-slate-500">
                  Comparativo de Ordens de Serviço e pendências por unidade.
                </p>
              </div>

              <div className="space-y-3">
                {rankingLojas.length === 0 ? (
                  <p className="text-xs text-slate-400">Nenhuma loja cadastrada ainda.</p>
                ) : (
                  rankingLojas.map(({ loja, total, pendentes }) => (
                    <div key={loja.id} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="text-slate-800">{loja.nome}</span>
                        <span className="text-slate-600">
                          {total} OS {pendentes > 0 ? `(${pendentes} pendente)` : ''}
                        </span>
                      </div>
                      <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full transition-all"
                          style={{ width: `${(total / maxOsLoja) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <h3 className="font-extrabold text-slate-900">OS por Tipo de Serviço</h3>
                <div className="space-y-3">
                  {(Object.keys(SERVICO_LABELS) as TipoServico[]).map((tipo) => {
                    const qtd = ordens.filter((o) => o.tipo_servico === tipo).length;
                    const pct = ordens.length > 0 ? Math.round((qtd / ordens.length) * 100) : 0;
                    return (
                      <div key={tipo} className="space-y-1">
                        <div className="flex justify-between text-xs font-bold">
                          <span>{SERVICO_LABELS[tipo].label}</span>
                          <span>
                            {qtd} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <h3 className="font-extrabold text-slate-900">Produtividade por Técnico</h3>
                <div className="space-y-2.5">
                  {tecnicosProdutividade.map((tec) => {
                    const qtd = ordens.filter((o) => pertenceAoTecnico(o, tec)).length;
                    return (
                      <div
                        key={tec.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <span className="font-bold text-slate-800">{tec.nome}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-extrabold text-blue-700 bg-blue-50 px-3 py-1 rounded-full">
                            {qtd} OS realizadas
                          </span>
                          <button
                            type="button"
                            disabled={qtd === 0}
                            onClick={() => setTecnicoModalOS(tec)}
                            className="inline-flex items-center gap-1 font-bold text-slate-700 hover:text-blue-700 bg-white hover:bg-blue-50 border border-slate-300 disabled:opacity-40 disabled:pointer-events-none px-2.5 py-1 rounded-lg transition"
                          >
                            <Eye className="w-3.5 h-3.5" /> Ver OS
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ABA 5: CATÁLOGO DE INSUMOS ================= */}
        {abaAtiva === 'insumos' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-4xl space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Catálogo de Peças e Insumos dos Técnicos
              </h2>
              <p className="text-xs text-slate-500">
                Todos os itens listados aqui ficam disponíveis para seleção rápida na tela do
                técnico.
              </p>
            </div>

            <form onSubmit={adicionarInsumo} className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                placeholder="Nome da peça ou material (ex.: Cabo Cat6, Fonte 12V)..."
                value={novoInsumoNome}
                onChange={(e) => setNovoInsumoNome(e.target.value)}
                className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <select
                value={novoInsumoCategoria}
                onChange={(e) => setNovoInsumoCategoria(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="Rede e Dados">Rede e Dados</option>
                <option value="Elétrica e Energia">Elétrica e Energia</option>
                <option value="Fixação e Acabamento">Fixação e Acabamento</option>
                <option value="Periféricos e Equipamentos">Periféricos e Equipamentos</option>
                <option value="Segurança e CFTV">Segurança e CFTV</option>
                <option value="Geral">Geral</option>
              </select>
              <input
                type="text"
                placeholder="Unid. (un, m, kit)"
                value={novoInsumoUnidade}
                onChange={(e) => setNovoInsumoUnidade(e.target.value)}
                className="w-28 px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 text-white text-xs font-bold rounded-xl"
              >
                <Plus className="w-4 h-4" /> Adicionar Item
              </button>
            </form>

            <div className="divide-y border rounded-xl overflow-hidden">
              {insumos.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between px-4 py-3 bg-slate-50 text-sm"
                >
                  <div>
                    <span className="font-bold text-slate-800">{item.nome}</span>
                    <span className="ml-2 text-[11px] font-semibold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                      {item.categoria} ({item.unidade})
                    </span>
                  </div>
                  <button
                    onClick={() => removerInsumo(item.id)}
                    className="text-slate-400 hover:text-red-600 p-1"
                    title="Remover insumo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= ABA 6: CHECKLISTS ================= */}
        {abaAtiva === 'checklists' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-3xl space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Configurar Itens Padrão dos Checklists
              </h2>
              <p className="text-xs text-slate-500">
                Os itens adicionados aqui aparecem automaticamente no celular dos técnicos.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {(Object.keys(SERVICO_LABELS) as TipoServico[]).map((tipo) => (
                <button
                  key={tipo}
                  onClick={() => setTipoChecklistEdit(tipo)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border-2 transition ${
                    tipoChecklistEdit === tipo
                      ? SERVICO_LABELS[tipo].borderClass
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {SERVICO_LABELS[tipo].label}
                </button>
              ))}
            </div>

            <form onSubmit={adicionarTemplateChecklist} className="flex gap-2">
              <input
                type="text"
                placeholder={`Novo item padrão para ${SERVICO_LABELS[tipoChecklistEdit].label}...`}
                value={novoItemTexto}
                onChange={(e) => setNovoItemTexto(e.target.value)}
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 text-white text-xs font-bold rounded-xl"
              >
                <Plus className="w-4 h-4" /> Adicionar
              </button>
            </form>

            <div className="divide-y border rounded-xl overflow-hidden">
              {templates
                .filter((t) => t.tipo_servico === tipoChecklistEdit)
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between px-4 py-3 bg-slate-50 text-sm"
                  >
                    <span className="font-medium text-slate-800">{item.descricao_item}</span>
                    <button
                      onClick={() => removerTemplateChecklist(item.id)}
                      className="text-slate-400 hover:text-red-600 p-1"
                      title="Remover item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ================= ABA PLANILHAS CLIENTES (ROSELI + ADMIN) ================= */}
        {abaAtiva === 'planilhas_roseli' && podeUsarPlanilhasRoseli && (
          <PlanilhasClientesRoseli clientes={lojas} onAtualizar={carregarTudo} />
        )}

        {/* ================= ABA 7: AUDITORIA E LOGS (EXCLUSIVO mb4571339@gmail.com) ================= */}
        {abaAtiva === 'auditoria' && podeVerAuditoria && (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-emerald-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" /> Logs de Acesso e Auditoria
                </h2>
                <p className="text-xs text-slate-500">
                  Visualização restrita exclusivamente ao perfil {session?.user?.email}. Acompanhe
                  entradas, saídas e alterações realizadas no sistema.
                </p>
              </div>
              <button
                type="button"
                onClick={carregarLogsAuditoria}
                disabled={carregandoLogs}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold rounded-xl transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${carregandoLogs ? 'animate-spin' : ''}`} />
                {carregandoLogs ? 'Atualizando...' : 'Atualizar Logs'}
              </button>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  placeholder="Filtrar por nome, e-mail ou descrição da ação..."
                  value={buscaLog}
                  onChange={(e) => setBuscaLog(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <select
                value={filtroEventoLog}
                onChange={(e) => setFiltroEventoLog(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="todos">Todos os Eventos</option>
                <option value="login">Entrada (Login)</option>
                <option value="logout">Saída (Logout)</option>
                <option value="create">Criação</option>
                <option value="update">Alteração</option>
                <option value="delete">Exclusão</option>
              </select>

              <select
                value={filtroModuloLog}
                onChange={(e) => setFiltroModuloLog(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="todos">Todos os Módulos</option>
                <option value="auth">Autenticação</option>
                <option value="os">Ordens de Serviço</option>
                <option value="lojas">Clientes / Lojas</option>
                <option value="setores">Setores</option>
                <option value="aparelhos">Equipamentos</option>
                <option value="agenda">Agenda</option>
                <option value="equipe">Equipe</option>
                <option value="insumos">Insumos</option>
                <option value="checklists">Checklists</option>
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                      <th className="py-3.5 px-4">Data / Hora</th>
                      <th className="py-3.5 px-4">Usuário</th>
                      <th className="py-3.5 px-4">Evento</th>
                      <th className="py-3.5 px-4">Módulo</th>
                      <th className="py-3.5 px-4">Ação Realizada</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {logsFiltrados.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400 text-xs">
                          Nenhum registro de auditoria encontrado com os filtros atuais.
                        </td>
                      </tr>
                    ) : (
                      logsFiltrados.map((log) => {
                        const badge = EVENTO_BADGE[log.evento] || {
                          label: log.evento,
                          badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                        };
                        return (
                          <tr key={log.id} className="hover:bg-slate-50/80 transition">
                            <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                              {formatarDataHora(log.criado_em)}
                            </td>
                            <td className="py-3 px-4">
                              <p className="text-xs font-bold text-slate-900">
                                {log.usuario_nome || 'Usuário'}
                              </p>
                              <p className="text-[11px] text-slate-400">{log.usuario_email}</p>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${badge.badgeClass}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold uppercase text-slate-500">
                              {log.modulo}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-800">{log.descricao}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ================= MODAL COPIAR / DUPLICAR APARELHO ================= */}
      {aparelhoParaCopiar && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-blue-400 font-bold">
                  Duplicar Memorizado
                </span>
                <h3 className="text-sm font-extrabold truncate">{aparelhoParaCopiar.nome}</h3>
              </div>
              <button
                type="button"
                onClick={fecharModalCopiarAparelho}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={confirmarCopiaAparelho} className="p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-0.5">
                <p className="font-bold text-slate-800">
                  {aparelhoParaCopiar.nome}
                  {formatarDescricaoEquipamento(aparelhoParaCopiar)
                    ? ` • ${formatarDescricaoEquipamento(aparelhoParaCopiar)}`
                    : ''}
                </p>
                {aparelhoParaCopiar.numero_serie && (
                  <p className="text-[11px] text-slate-500">
                    S/N original: {aparelhoParaCopiar.numero_serie}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Loja / Unidade de destino
                </label>
                <select
                  value={copiarLojaDestinoId}
                  onChange={(e) => {
                    setCopiarLojaDestinoId(e.target.value);
                    setCopiarSetorDestinoId('');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  {lojas.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Setor (opcional)</label>
                  <select
                    value={copiarSetorDestinoId}
                    onChange={(e) => setCopiarSetorDestinoId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="">Sem setor</option>
                    {setoresCopiarDestino.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Quantidade (lote)</label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={copiarQuantidade}
                    onChange={(e) =>
                      setCopiarQuantidade(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-center"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-slate-700 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={copiarLimparSerie}
                  onChange={(e) => setCopiarLimparSerie(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Limpar número de série na cópia (recomendado)
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={fecharModalCopiarAparelho}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={copiandoAparelho}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-extrabold"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiandoAparelho ? 'Copiando...' : `Copiar (${copiarQuantidade}x)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL NOVA ORDEM DE SERVIÇO ================= */}
      {mostrarNovaOS && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-blue-400 font-bold">
                  Lançamento Administrativo
                </span>
                <h3 className="text-base font-extrabold">Nova Ordem de Serviço</h3>
              </div>
              <button
                type="button"
                onClick={() => setMostrarNovaOS(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={salvarNovaOS} className="overflow-y-auto p-5 space-y-5 flex-1">
              <div className="space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  1. Cliente, Técnico e Equipamento
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Cliente / Loja *
                    </label>
                    <select
                      required
                      value={novaOsLojaId}
                      onChange={(e) => {
                        setNovaOsLojaId(e.target.value);
                        setNovaOsSetorId('');
                        setNovaOsAparelhoId('');
                      }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">Selecione o cliente...</option>
                      {lojas.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.nome}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Técnico Responsável *
                    </label>
                    <select
                      required
                      value={novaOsTecnicoId}
                      onChange={(e) => setNovaOsTecnicoId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">Selecione o técnico...</option>
                      {tecnicos.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nome} ({t.role})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Setor (opcional)
                    </label>
                    <select
                      value={novaOsSetorId}
                      onChange={(e) => {
                        setNovaOsSetorId(e.target.value);
                        setNovaOsAparelhoId('');
                      }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">Sem setor específico</option>
                      {setoresNovaOS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nome}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Equipamento Memorizado (opcional)
                    </label>
                    <select
                      value={novaOsAparelhoId}
                      onChange={(e) => setNovaOsAparelhoId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">Sem equipamento específico</option>
                      {aparelhosNovaOS.map((ap) => {
                        const infoTec = formatarDescricaoEquipamento(ap);
                        return (
                          <option key={ap.id} value={ap.id}>
                            ({ap.quantidade || 1}x) {ap.nome}
                            {infoTec ? ` — ${infoTec}` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                {aparelhoSelecionadoNovaOS?.observacoes && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
                    Nota memorizada do aparelho: {aparelhoSelecionadoNovaOS.observacoes}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  2. Tipo de Serviço
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(SERVICO_LABELS) as TipoServico[]).map((tipo) => (
                    <button
                      key={tipo}
                      type="button"
                      onClick={() => setNovaOsTipoServico(tipo)}
                      className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold transition ${
                        novaOsTipoServico === tipo
                          ? SERVICO_LABELS[tipo].borderClass
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {SERVICO_LABELS[tipo].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  3. Checklist ({SERVICO_LABELS[novaOsTipoServico].label})
                </h4>
                <div className="space-y-1.5">
                  {novaOsChecklist.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setNovaOsChecklist((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, concluido: !it.concluido } : it
                          )
                        )
                      }
                      className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl border text-left text-xs transition ${
                        item.concluido
                          ? 'bg-emerald-50/70 border-emerald-300 text-slate-900 font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      {item.concluido ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>{item.descricao}</span>
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="+ Adicionar item ao checklist desta OS..."
                    value={novaOsItemExtra}
                    onChange={(e) => setNovaOsItemExtra(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (!novaOsItemExtra.trim()) return;
                        setNovaOsChecklist((prev) => [
                          ...prev,
                          {
                            descricao: novaOsItemExtra.trim(),
                            concluido: true,
                            personalizado: true,
                          },
                        ]);
                        setNovaOsItemExtra('');
                      }
                    }}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!novaOsItemExtra.trim()) return;
                      setNovaOsChecklist((prev) => [
                        ...prev,
                        {
                          descricao: novaOsItemExtra.trim(),
                          concluido: true,
                          personalizado: true,
                        },
                      ]);
                      setNovaOsItemExtra('');
                    }}
                    className="px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl"
                  >
                    Adicionar
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  4. Relatório Detalhado *
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {FRASES_RAPIDAS.map((frase) => (
                    <button
                      key={frase}
                      type="button"
                      onClick={() =>
                        setNovaOsRelatorio((prev) => (prev ? `${prev} ${frase}` : frase))
                      }
                      className="text-[11px] bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-600 px-2.5 py-1 rounded-lg border border-slate-200 transition"
                    >
                      + {frase}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  required
                  placeholder="Descreva o serviço executado, diagnóstico e observações..."
                  value={novaOsRelatorio}
                  onChange={(e) => setNovaOsRelatorio(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {insumos.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    5. Peças e Materiais Utilizados
                  </h4>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {categoriasNovaOS.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setNovaOsCategoriaInsumo(cat)}
                        className={`text-[11px] px-2.5 py-1 rounded-full font-bold whitespace-nowrap border ${
                          novaOsCategoriaInsumo === cat
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {insumosNovaOS.map((ins) => (
                      <button
                        key={ins.id}
                        type="button"
                        onClick={() => adicionarNovaOsPeca(ins.nome)}
                        className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg font-medium"
                      >
                        + {ins.nome}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Outra peça ou material..."
                      value={novaOsPecaNome}
                      onChange={(e) => setNovaOsPecaNome(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => adicionarNovaOsPeca(novaOsPecaNome)}
                      className="px-3.5 py-2 bg-slate-800 text-white text-xs font-bold rounded-xl"
                    >
                      Incluir
                    </button>
                  </div>

                  {novaOsPecas.length > 0 && (
                    <div className="divide-y border rounded-xl overflow-hidden">
                      {novaOsPecas.map((p, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between px-3 py-2 bg-slate-50 text-xs"
                        >
                          <span className="font-medium text-slate-800">{p.nome}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => alterarQtdNovaOsPeca(idx, -1)}
                              className="w-6 h-6 rounded bg-white border font-bold"
                            >
                              -
                            </button>
                            <span className="w-5 text-center font-bold">{p.quantidade}</span>
                            <button
                              type="button"
                              onClick={() => alterarQtdNovaOsPeca(idx, 1)}
                              className="w-6 h-6 rounded bg-white border font-bold"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-purple-600" /> 6. Fotos (Antes e Depois)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <SeletorFotosEtapaOS
                    titulo="Fotos do ANTES"
                    arquivos={novaOsFotosAntes}
                    onChange={setNovaOsFotosAntes}
                    disabled={salvandoNovaOS}
                    badgePerfil={isAdmin ? 'Admin' : 'Técnico'}
                  />
                  <SeletorFotosEtapaOS
                    titulo="Fotos do DEPOIS"
                    arquivos={novaOsFotosDepois}
                    onChange={setNovaOsFotosDepois}
                    disabled={salvandoNovaOS}
                    badgePerfil={isAdmin ? 'Admin' : 'Técnico'}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  7. Status da OS
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNovaOsStatus('concluido')}
                    className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 ${
                      novaOsStatus === 'concluido'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" /> Concluído
                  </button>
                  <button
                    type="button"
                    onClick={() => setNovaOsStatus('pendente')}
                    className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 ${
                      novaOsStatus === 'pendente'
                        ? 'border-red-600 bg-red-50 text-red-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Clock className="w-4 h-4" /> Pendente / Retorno
                  </button>
                </div>

                {novaOsStatus === 'pendente' && (
                  <input
                    type="text"
                    required
                    placeholder="Motivo da pendência..."
                    value={novaOsMotivoPendencia}
                    onChange={(e) => setNovaOsMotivoPendencia(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-red-300 bg-red-50/40 text-xs"
                  />
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  8. Assinatura do Responsável *
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Nome do responsável *"
                    value={novaOsAssinanteNome}
                    onChange={(e) => setNovaOsAssinanteNome(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Cargo ou CPF / Matrícula *"
                    value={novaOsAssinanteDoc}
                    onChange={(e) => setNovaOsAssinanteDoc(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <SignaturePad onChange={setNovaOsAssinaturaUrl} />
                {!novaOsAssinaturaValida && (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                    Assinatura obrigatória para salvar a Ordem de Serviço.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setMostrarNovaOS(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoNovaOS || !novaOsPodeEnviar}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-extrabold shadow-sm transition"
                >
                  <Send className="w-4 h-4" />
                  {salvandoNovaOS ? 'Salvando OS...' : 'Criar Ordem de Serviço'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {tecnicoModalOS && (
        <div className="fixed inset-0 z-40 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-blue-400 font-bold">
                  Ordens de Serviço Realizadas
                </span>
                <h3 className="text-base font-extrabold">{tecnicoModalOS.nome}</h3>
              </div>
              <button
                type="button"
                onClick={() => setTecnicoModalOS(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
              >
                Fechar
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-5 space-y-2.5 flex-1">
              {ordens
                .filter((o) => pertenceAoTecnico(o, tecnicoModalOS))
                .map((os) => (
                  <div
                    key={os.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white transition flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm text-blue-700">
                          {formatarCodigoOS(os)}
                        </span>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                            SERVICO_LABELS[os.tipo_servico].badgeClass
                          }`}
                        >
                          {SERVICO_LABELS[os.tipo_servico].label}
                        </span>
                        {os.status === 'concluido' ? (
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                            Concluído
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded-full">
                            Pendente
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-slate-800">
                        {os.lojas?.nome || 'Cliente não informado'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatarDataHora(os.criado_em)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setOsSelecionada(os)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:bg-blue-50 bg-white border border-slate-200 px-3 py-2 rounded-xl transition shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" /> Abrir OS
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {osSelecionada && (
        <ModalComprovanteOS
          os={osSelecionada}
          onClose={() => setOsSelecionada(null)}
          somenteVisualizacao={Boolean(tecnicoModalOS)}
        />
      )}

      {osParaEditar && (
        <ModalEditarOS
          os={osParaEditar}
          onClose={() => setOsParaEditar(null)}
          onSalvo={carregarTudo}
        />
      )}
    </div>
  );
};