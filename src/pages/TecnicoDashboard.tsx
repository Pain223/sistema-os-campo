import React, { useEffect, useState } from 'react';
import {
  LogOut,
  Store,
  Plus,
  Search,
  CheckSquare,
  Square,
  FileText,
  Package,
  Camera,
  CheckCircle2,
  Clock,
  Send,
  Wifi,
  WifiOff,
  Trash2,
  MapPin,
  Cpu,
  Layers,
  History,
  ChevronDown,
  ChevronUp,
  Pencil,
  Copy,
  Eye,
  Calendar,
  Play,
  AlertCircle,
  X,
  Sun,
  Moon,
  BookmarkCheck,
  Check,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  Loja,
  TipoServico,
  ChecklistTemplate,
  ChecklistItemMarcado,
  PecaUtilizada,
  StatusOS,
  LojaSetor as LojaSetorDB,
  LojaAparelho as LojaAparelhoDB,
  AparelhoCatalogo,
} from '../types/database';
import { SERVICO_LABELS, dataUrlToBlob, formatarDataHora } from '../lib/utils';
import { registrarLog } from '../lib/auditoria';
import { SignaturePad } from '../components/shared/SignaturePad';
import { SeletorFotosEtapaOS } from '../components/shared/SeletorFotosEtapaOS';
import { ModalEditarOS, OrdemServicoEditavel } from '../components/shared/ModalEditarOS';
import {
  ModalComprovanteOS,
  OrdemServicoComprovante,
} from '../components/shared/ModalComprovanteOS';

type LojaSetor = LojaSetorDB;
type LojaAparelho = LojaAparelhoDB;

interface InsumoCatalogo {
  id: string;
  nome: string;
  categoria: string;
  unidade: string;
}

interface AgendamentoSemana {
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
  lojas?: Loja;
}

const INSUMOS_FALLBACK: InsumoCatalogo[] = [
  { id: 'fb-1', nome: 'Cabo de Rede Cat5e/Cat6 (m)', categoria: 'Rede e Dados', unidade: 'm' },
  { id: 'fb-2', nome: 'Conector RJ45 Macho', categoria: 'Rede e Dados', unidade: 'un' },
  { id: 'fb-3', nome: 'Patch Cord 1,5m / 2,5m', categoria: 'Rede e Dados', unidade: 'un' },
  { id: 'fb-4', nome: 'Fonte 12V 2A / 5A', categoria: 'Elétrica e Energia', unidade: 'un' },
  { id: 'fb-5', nome: 'Cabo Elétrico PP (m)', categoria: 'Elétrica e Energia', unidade: 'm' },
  { id: 'fb-6', nome: 'Fita Isolante', categoria: 'Elétrica e Energia', unidade: 'un' },
  {
    id: 'fb-7',
    nome: 'Abraçadeira Nylon (Enforca-gato)',
    categoria: 'Fixação e Acabamento',
    unidade: 'un',
  },
  { id: 'fb-8', nome: 'Canaleta PVC (m)', categoria: 'Fixação e Acabamento', unidade: 'm' },
];

const FRASES_RAPIDAS = [
  'Equipamento testado e aprovado.',
  'Peça defeituosa substituída.',
  'Limpeza e organização concluídas.',
  'Validado junto ao gerente da loja.',
];

const SUGESTOES_BTUS = [
  '9.000 BTUs',
  '12.000 BTUs',
  '18.000 BTUs',
  '24.000 BTUs',
  '36.000 BTUs',
  '60.000 BTUs',
];

function formatarDescricaoEquipamento(ap: LojaAparelho): string {
  const partes = [ap.marca_modelo, ap.potencia_btus].filter(Boolean);
  return partes.join(' • ');
}

function normalizarBtus(valor?: string | null): string | null {
  const limpo = (valor || '').trim();
  if (!limpo) return null;
  return !/btu/i.test(limpo) ? `${limpo} BTUs` : limpo;
}

function formatarDataCurtaBR(isoDate: string): string {
  const [ano, mes, dia] = isoDate.split('-');
  if (!ano || !mes || !dia) return isoDate;
  const dataObj = new Date(Number(ano), Number(mes) - 1, Number(dia));
  const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return `${diasSemana[dataObj.getDay()]}, ${dia}/${mes}`;
}

function obterDataLocalISO(offsetDias = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDias);
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export const TecnicoDashboard: React.FC = () => {
  const { perfil, signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [online, setOnline] = useState(navigator.onLine);
  const [gpsAtivo, setGpsAtivo] = useState<'aguardando' | 'ativo' | 'negado'>('aguardando');

  const [lojas, setLojas] = useState<Loja[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [catalogoInsumos, setCatalogoInsumos] = useState<InsumoCatalogo[]>(INSUMOS_FALLBACK);
  const [categoriaInsumoFiltro, setCategoriaInsumoFiltro] = useState<string>('Todas');

  const [todosSetores, setTodosSetores] = useState<LojaSetor[]>([]);
  const [todosAparelhos, setTodosAparelhos] = useState<LojaAparelho[]>([]);
  const [catalogoAparelhos, setCatalogoAparelhos] = useState<AparelhoCatalogo[]>([]);

  const [agendaSemana, setAgendaSemana] = useState<AgendamentoSemana[]>([]);
  const [agendamentoEmExecucaoId, setAgendamentoEmExecucaoId] = useState<string | null>(null);

  const [ordensAnteriores, setOrdensAnteriores] = useState<OrdemServicoEditavel[]>([]);
  const [buscaOS, setBuscaOS] = useState('');
  const [erroCarregarOS, setErroCarregarOS] = useState<string | null>(null);
  const [osParaEditar, setOsParaEditar] = useState<OrdemServicoEditavel | null>(null);
  const [osParaVisualizar, setOsParaVisualizar] = useState<OrdemServicoComprovante | null>(null);

  // --- MODAL DE NOVA ORDEM DE SERVIÇO ---
  const [mostrarNovaOS, setMostrarNovaOS] = useState(false);
  const [novaOsLojaId, setNovaOsLojaId] = useState('');
  const [novaOsSetorId, setNovaOsSetorId] = useState('');
  const [novaOsAparelhoId, setNovaOsAparelhoId] = useState('');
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

  // Seleção e cadastro de Cliente / Loja
  const [buscaLoja, setBuscaLoja] = useState('');
  const [lojaSelecionada, setLojaSelecionada] = useState<Loja | null>(null);
  const [mostraNovaLoja, setMostraNovaLoja] = useState(false);
  const [novaLojaNome, setNovaLojaNome] = useState('');
  const [novaLojaCnpj, setNovaLojaCnpj] = useState('');
  const [novaLojaEndereco, setNovaLojaEndereco] = useState('');
  const [novaLojaTelefone, setNovaLojaTelefone] = useState('');
  const [novaLojaObs, setNovaLojaObs] = useState('');
  const [removendoLojaId, setRemovendoLojaId] = useState<string | null>(null);

  // Setores, Equipamentos e Histórico da Loja Selecionada
  const [setoresLoja, setSetoresLoja] = useState<LojaSetor[]>([]);
  const [aparelhosLoja, setAparelhosLoja] = useState<LojaAparelho[]>([]);
  const [historicoLoja, setHistoricoLoja] = useState<OrdemServicoEditavel[]>([]);
  const [setorSelecionadoId, setSetorSelecionadoId] = useState<string>('');
  const [aparelhoSelecionadoId, setAparelhoSelecionadoId] = useState<string>('');
  const [mostrarHistorico, setMostrarHistorico] = useState(false);

  // Cadastro rápido de Setor / Equipamento memorizado em campo
  const [mostraNovoSetor, setMostraNovoSetor] = useState(false);
  const [novoSetorNome, setNovoSetorNome] = useState('');
  const [mostraNovoAparelho, setMostraNovoAparelho] = useState(false);
  const [novoAparelhoNome, setNovoAparelhoNome] = useState('');
  const [novoAparelhoModelo, setNovoAparelhoModelo] = useState('');
  const [novoAparelhoBtus, setNovoAparelhoBtus] = useState('');
  const [novoAparelhoQtd, setNovoAparelhoQtd] = useState<number>(1);
  const [novoAparelhoSerie, setNovoAparelhoSerie] = useState('');
  const [novoAparelhoObs, setNovoAparelhoObs] = useState('');
  const [catalogoSelecionadoId, setCatalogoSelecionadoId] = useState('');

  // Edição de aparelho memorizado em campo (corretiva / limpeza / alteração)
  const [aparelhoEditandoId, setAparelhoEditandoId] = useState<string | null>(null);
  const [editApNome, setEditApNome] = useState('');
  const [editApModelo, setEditApModelo] = useState('');
  const [editApBtus, setEditApBtus] = useState('');
  const [editApQtd, setEditApQtd] = useState<number>(1);
  const [editApSerie, setEditApSerie] = useState('');
  const [editApObs, setEditApObs] = useState('');
  const [editApServico, setEditApServico] = useState<TipoServico | ''>('');

  // Cópia / Duplicação de aparelho memorizado (mesma unidade, lote ou outra loja)
  const [aparelhoParaCopiar, setAparelhoParaCopiar] = useState<LojaAparelho | null>(null);
  const [copiarLojaDestinoId, setCopiarLojaDestinoId] = useState('');
  const [copiarSetorDestinoId, setCopiarSetorDestinoId] = useState('');
  const [copiarQuantidade, setCopiarQuantidade] = useState<number>(1);
  const [copiarLimparSerie, setCopiarLimparSerie] = useState<boolean>(true);
  const [copiandoAparelho, setCopiandoAparelho] = useState<boolean>(false);

  // Campos da Ordem de Serviço em andamento
  const [inicioEm, setInicioEm] = useState<string>('');
  const [tipoServico, setTipoServico] = useState<TipoServico>('instalacao');
  const [checklist, setChecklist] = useState<ChecklistItemMarcado[]>([]);
  const [novoItemChecklist, setNovoItemChecklist] = useState('');
  const [relatorioTexto, setRelatorioTexto] = useState('');
  const [pecas, setPecas] = useState<PecaUtilizada[]>([]);
  const [novaPecaNome, setNovaPecaNome] = useState('');
  const [fotosAntes, setFotosAntes] = useState<File[]>([]);
  const [fotosDepois, setFotosDepois] = useState<File[]>([]);
  const [statusOS, setStatusOS] = useState<StatusOS>('concluido');
  const [motivoPendencia, setMotivoPendencia] = useState('');
  const [assinanteNome, setAssinanteNome] = useState('');
  const [assinanteDoc, setAssinanteDoc] = useState('');
  const [assinaturaDataUrl, setAssinaturaDataUrl] = useState<string | null>(null);

  const [enviando, setEnviando] = useState(false);
  const [codigoOsEnviada, setCodigoOsEnviada] = useState<string | null>(null);

  const assinaturaValida = Boolean(
    assinaturaDataUrl &&
      assinaturaDataUrl.trim().startsWith('data:image/') &&
      assinaturaDataUrl.length > 100
  );
  const podeEnviarOS = Boolean(
    relatorioTexto.trim() &&
      assinanteNome.trim() &&
      assinanteDoc.trim() &&
      assinaturaValida
  );

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!perfil?.id || !('geolocation' in navigator)) {
      setGpsAtivo('negado');
      return;
    }

    let ultimoEnvio = 0;

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        setGpsAtivo('ativo');
        const agora = Date.now();
        if (agora - ultimoEnvio < 15000) return;
        ultimoEnvio = agora;

        await supabase.from('tecnicos_localizacao').upsert(
          {
            tecnico_id: perfil.id,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            precisao_metros: Math.round(pos.coords.accuracy),
            em_atendimento: Boolean(lojaSelecionada),
            loja_atual_nome: lojaSelecionada?.nome || null,
            atualizado_em: new Date().toISOString(),
          },
          { onConflict: 'tecnico_id' }
        );
      },
      () => {
        setGpsAtivo('negado');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 10000,
        timeout: 15000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [perfil?.id, lojaSelecionada]);

  const carregarDadosIniciais = async () => {
    const hojeISO = obterDataLocalISO(0);
    const fimSemanaISO = obterDataLocalISO(7);

    const [
      { data: lojasData },
      { data: templatesData },
      { data: insumosData },
      { data: osAntigasData, error: osAntigasErr },
      { data: agendaData },
      { data: setoresAll },
      { data: aparelhosAll },
      { data: catalogoData },
    ] = await Promise.all([
      supabase.from('lojas').select('*').order('nome'),
      supabase.from('checklist_templates').select('*').eq('ativo', true).order('ordem'),
      supabase
        .from('insumos_catalogo')
        .select('id, nome, categoria, unidade')
        .eq('ativo', true)
        .order('categoria')
        .order('nome'),
      supabase
        .from('ordens_servico')
        .select('*, lojas(*), perfis(*), os_fotos(*)')
        .order('criado_em', { ascending: false })
        .limit(50),
      supabase
        .from('agendamentos')
        .select('*, lojas(*)')
        .eq('status', 'agendado')
        .gte('data_agendada', hojeISO)
        .lte('data_agendada', fimSemanaISO)
        .order('data_agendada', { ascending: true })
        .order('hora_inicio', { ascending: true }),
      supabase.from('loja_setores').select('*').order('nome'),
      supabase.from('loja_aparelhos').select('*').order('nome'),
      supabase.from('aparelhos_catalogo').select('*').order('nome'),
    ]);

    if (lojasData) setLojas(lojasData);
    if (templatesData) setTemplates(templatesData);
    if (insumosData && insumosData.length > 0) {
      setCatalogoInsumos(insumosData as InsumoCatalogo[]);
    }
    if (setoresAll) setTodosSetores(setoresAll as LojaSetor[]);
    if (aparelhosAll) setTodosAparelhos(aparelhosAll as LojaAparelho[]);
    if (catalogoData) setCatalogoAparelhos(catalogoData as AparelhoCatalogo[]);
    if (osAntigasErr) {
      console.error('Erro ao carregar OS:', osAntigasErr);
      setErroCarregarOS(osAntigasErr.message);
    } else {
      setErroCarregarOS(null);
      setOrdensAnteriores((osAntigasData as OrdemServicoEditavel[]) || []);
    }
    if (agendaData) {
      const lista = agendaData as AgendamentoSemana[];
      const filtrados = perfil?.id
        ? lista.filter((a) => !a.tecnico_id || a.tecnico_id === perfil.id)
        : lista;
      setAgendaSemana(filtrados);
    }
  };

  useEffect(() => {
    carregarDadosIniciais();
  }, [perfil?.id]);

  const carregarDetalhesDaLoja = async (lojaId: string) => {
    const [{ data: setData }, { data: apData }, { data: histData }] = await Promise.all([
      supabase.from('loja_setores').select('*').eq('loja_id', lojaId).order('nome'),
      supabase.from('loja_aparelhos').select('*').eq('loja_id', lojaId).order('nome'),
      supabase
        .from('ordens_servico')
        .select('*, lojas(*), perfis(*), os_fotos(*)')
        .eq('loja_id', lojaId)
        .order('criado_em', { ascending: false })
        .limit(30),
    ]);

    setSetoresLoja((setData as LojaSetor[]) || []);
    setAparelhosLoja((apData as LojaAparelho[]) || []);
    setHistoricoLoja((histData as OrdemServicoEditavel[]) || []);
  };

  useEffect(() => {
    const itensPadrao = templates
      .filter((t) => t.tipo_servico === tipoServico)
      .map((t) => ({
        descricao: t.descricao_item,
        concluido: false,
        personalizado: false,
      }));
    setChecklist(itensPadrao);
  }, [tipoServico, templates]);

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

  useEffect(() => {
    if (!lojaSelecionada) return;
    const rascunho = {
      lojaSelecionada,
      setorSelecionadoId,
      aparelhoSelecionadoId,
      inicioEm,
      tipoServico,
      checklist,
      relatorioTexto,
      pecas,
      statusOS,
      motivoPendencia,
      assinanteNome,
      assinanteDoc,
    };
    localStorage.setItem('os_campo_rascunho', JSON.stringify(rascunho));
  }, [
    lojaSelecionada,
    setorSelecionadoId,
    aparelhoSelecionadoId,
    inicioEm,
    tipoServico,
    checklist,
    relatorioTexto,
    pecas,
    statusOS,
    motivoPendencia,
    assinanteNome,
    assinanteDoc,
  ]);

  const abrirModalNovaOS = async () => {
    const [{ data: setoresAll }, { data: aparelhosAll }, { data: catalogoData }] =
      await Promise.all([
        supabase.from('loja_setores').select('*').order('nome'),
        supabase.from('loja_aparelhos').select('*').order('nome'),
        supabase.from('aparelhos_catalogo').select('*').order('nome'),
      ]);
    if (setoresAll) setTodosSetores(setoresAll as LojaSetor[]);
    if (aparelhosAll) setTodosAparelhos(aparelhosAll as LojaAparelho[]);
    if (catalogoData) setCatalogoAparelhos(catalogoData as AparelhoCatalogo[]);

    const lojaInicial = lojaSelecionada?.id || lojas[0]?.id || '';
    const setorInicial = lojaSelecionada?.id ? setorSelecionadoId : '';
    const aparelhoInicial = lojaSelecionada?.id ? aparelhoSelecionadoId : '';

    setNovaOsLojaId(lojaInicial);
    setNovaOsSetorId(setorInicial);
    setNovaOsAparelhoId(aparelhoInicial);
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
      perfil?.id &&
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
    if (!novaOsLojaId || !perfil) return;
    if (!novaOsRelatorio.trim()) {
      alert('Preencha o relatório descritivo da Ordem de Serviço.');
      return;
    }
    if (!novaOsAssinanteNome.trim() || !novaOsAssinanteDoc.trim()) {
      alert('Informe o nome e cargo/documento de quem recebeu o serviço na loja.');
      return;
    }
    if (!novaOsAssinaturaValida || !novaOsAssinaturaUrl) {
      alert('A assinatura da pessoa responsável da loja é obrigatória para lançar a OS.');
      return;
    }

    setSalvandoNovaOS(true);
    try {
      const blob = await dataUrlToBlob(novaOsAssinaturaUrl);
      const fileName = `assinaturas/${Date.now()}_${perfil.id}.png`;
      const { error: upErr } = await supabase.storage
        .from('evidencias-os')
        .upload(fileName, blob, { contentType: 'image/png' });

      if (upErr) throw upErr;

      const { data: pubData } = supabase.storage
        .from('evidencias-os')
        .getPublicUrl(fileName);

      const { data: osCriada, error: osErr } = await supabase
        .from('ordens_servico')
        .insert({
          loja_id: novaOsLojaId,
          setor_id: novaOsSetorId || null,
          aparelho_id: novaOsAparelhoId || null,
          tecnico_id: perfil.id,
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
          assinatura_url: pubData.publicUrl,
        })
        .select()
        .single();

      if (osErr || !osCriada) throw osErr;

      if (novaOsAparelhoId) {
        await supabase
          .from('loja_aparelhos')
          .update({
            ultima_manutencao_em: new Date().toISOString(),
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
        descricao: `Criou a ${codigoGerado} (${SERVICO_LABELS[novaOsTipoServico].label} • ${
          novaOsStatus === 'concluido' ? 'Concluído' : 'Pendente'
        }) na loja "${lojaNome}".`,
        detalhes: {
          os_id: osCriada.id,
          codigo_os: codigoGerado,
          loja_id: novaOsLojaId,
          status: novaOsStatus,
        },
      });

      setMostrarNovaOS(false);
      setCodigoOsEnviada(codigoGerado);
      carregarDadosIniciais();
      if (lojaSelecionada?.id === novaOsLojaId) {
        carregarDetalhesDaLoja(novaOsLojaId);
      }
      setTimeout(() => setCodigoOsEnviada(null), 6000);
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar a OS. Verifique sua conexão e tente novamente.');
    } finally {
      setSalvandoNovaOS(false);
    }
  };

  const selecionarLoja = (loja: Loja) => {
    setLojaSelecionada(loja);
    setSetorSelecionadoId('');
    setAparelhoSelecionadoId('');
    setMostrarHistorico(false);
    setAparelhoEditandoId(null);
    setInicioEm(new Date().toISOString());
    setMostraNovaLoja(false);
    carregarDetalhesDaLoja(loja.id);
  };

  const iniciarAtendimentoAgendado = (ag: AgendamentoSemana) => {
    const lojaAlvo = ag.lojas || lojas.find((l) => l.id === ag.loja_id);
    if (!lojaAlvo) {
      alert('Cliente/Loja deste agendamento não encontrado.');
      return;
    }
    setAgendamentoEmExecucaoId(ag.id);
    selecionarLoja(lojaAlvo);
    if (ag.tipo_servico) {
      setTipoServico(ag.tipo_servico);
    }
  };

  const criarNovaLoja = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novaLojaNome.trim() || !novaLojaEndereco.trim()) return;

    const { data, error } = await supabase
      .from('lojas')
      .insert({
        nome: novaLojaNome.trim(),
        endereco: novaLojaEndereco.trim(),
        cnpj_cpf: novaLojaCnpj.trim() || null,
        telefone: novaLojaTelefone.trim() || null,
        contato_local: novaLojaTelefone.trim() || null,
        observacoes: novaLojaObs.trim() || null,
        criado_por: perfil?.id,
      })
      .select()
      .single();

    if (error) {
      alert(`Não foi possível cadastrar o cliente: ${error.message}`);
      return;
    }

    if (data) {
      setLojas((prev) => [...prev, data].sort((a, b) => a.nome.localeCompare(b.nome)));
      registrarLog({
        evento: 'create',
        modulo: 'lojas',
        descricao: `Cadastrou em campo o cliente/loja "${data.nome}".`,
        detalhes: { loja_id: data.id, endereco: data.endereco },
      });
      selecionarLoja(data);
      setNovaLojaNome('');
      setNovaLojaCnpj('');
      setNovaLojaEndereco('');
      setNovaLojaTelefone('');
      setNovaLojaObs('');
    }
  };

  const removerLoja = async (e: React.MouseEvent, loja: Loja) => {
    e.stopPropagation();
    const confirmar = window.confirm(
      `Tem certeza que deseja remover a loja "${loja.nome}"?`
    );
    if (!confirmar) return;

    setRemovendoLojaId(loja.id);
    const { error } = await supabase.from('lojas').delete().eq('id', loja.id);
    setRemovendoLojaId(null);

    if (error) {
      alert(`Não foi possível remover esta loja: ${error.message}`);
      return;
    }

    setLojas((prev) => prev.filter((item) => item.id !== loja.id));
    registrarLog({
      evento: 'delete',
      modulo: 'lojas',
      descricao: `Removeu o cliente/loja "${loja.nome}".`,
      detalhes: { loja_id: loja.id },
    });
  };

  const criarSetorRapido = async () => {
    if (!lojaSelecionada || !novoSetorNome.trim()) return;
    const { data, error } = await supabase
      .from('loja_setores')
      .insert({
        loja_id: lojaSelecionada.id,
        nome: novoSetorNome.trim(),
      })
      .select()
      .single();

    if (error) {
      alert(`Não foi possível criar o setor: ${error.message}`);
      return;
    }

    if (data) {
      const novo = data as LojaSetor;
      setSetoresLoja((prev) => [...prev, novo]);
      setTodosSetores((prev) => [...prev, novo]);
      setSetorSelecionadoId(novo.id);
      registrarLog({
        evento: 'create',
        modulo: 'setores',
        descricao: `Criou em campo o setor "${novo.nome}" na loja "${lojaSelecionada.nome}".`,
        detalhes: { setor_id: novo.id, loja_id: lojaSelecionada.id },
      });
      setNovoSetorNome('');
      setMostraNovoSetor(false);
    }
  };

  const preencherDoCatalogoCampo = (catalogoId: string) => {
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

  const memorizarNoCatalogoCampo = async (payload: {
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
    }
  };

  const criarAparelhoRapido = async () => {
    if (!lojaSelecionada || !novoAparelhoNome.trim()) return;

    const btusFormatado = normalizarBtus(novoAparelhoBtus);
    const modeloLimpo = novoAparelhoModelo.trim() || null;
    const obsLimpa = novoAparelhoObs.trim() || null;

    const { data, error } = await supabase
      .from('loja_aparelhos')
      .insert({
        loja_id: lojaSelecionada.id,
        setor_id: setorSelecionadoId || null,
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
      const novo = data as LojaAparelho;
      setAparelhosLoja((prev) => [...prev, novo]);
      setTodosAparelhos((prev) => [...prev, novo]);
      setAparelhoSelecionadoId(novo.id);

      await memorizarNoCatalogoCampo({
        nome: novo.nome,
        marca_modelo: novo.marca_modelo || null,
        potencia_btus: novo.potencia_btus || null,
        observacoes_padrao: novo.observacoes || null,
      });

      registrarLog({
        evento: 'create',
        modulo: 'aparelhos',
        descricao: `Cadastrou e memorizou em campo ${novo.quantidade}x "${novo.nome}"${
          novo.marca_modelo ? ` (${novo.marca_modelo})` : ''
        }${novo.potencia_btus ? ` • ${novo.potencia_btus}` : ''} na loja "${lojaSelecionada.nome}".`,
        detalhes: {
          aparelho_id: novo.id,
          loja_id: lojaSelecionada.id,
          potencia_btus: novo.potencia_btus,
        },
      });
      setNovoAparelhoNome('');
      setNovoAparelhoModelo('');
      setNovoAparelhoBtus('');
      setNovoAparelhoQtd(1);
      setNovoAparelhoSerie('');
      setNovoAparelhoObs('');
      setCatalogoSelecionadoId('');
      setMostraNovoAparelho(false);
    }
  };

  const abrirModalCopiarAparelho = (ap: LojaAparelho) => {
    const lojaDefault = lojaSelecionada?.id || ap.loja_id;
    const setorDefault =
      lojaDefault === ap.loja_id ? ap.setor_id || setorSelecionadoId || '' : '';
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
        const novo = data as LojaAparelho;
        setTodosAparelhos((prev) => [...prev, novo]);

        if (lojaSelecionada?.id === copiarLojaDestinoId) {
          setAparelhosLoja((prev) => [...prev, novo]);
          setAparelhoSelecionadoId(novo.id);
        }

        await memorizarNoCatalogoCampo({
          nome: novo.nome,
          marca_modelo: novo.marca_modelo || null,
          potencia_btus: novo.potencia_btus || null,
          observacoes_padrao: novo.observacoes || null,
        });

        registrarLog({
          evento: 'create',
          modulo: 'aparelhos',
          descricao: `Copiou ${qtdLote}x "${novo.nome}" (baseado em ${aparelhoParaCopiar.nome}) para a loja "${lojaDestinoNome}".`,
          detalhes: {
            origem_id: aparelhoParaCopiar.id,
            novo_id: novo.id,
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

  const iniciarEdicaoAparelhoCampo = (ap: LojaAparelho) => {
    setAparelhoEditandoId(ap.id);
    setEditApNome(ap.nome);
    setEditApModelo(ap.marca_modelo || '');
    setEditApBtus(ap.potencia_btus || '');
    setEditApQtd(ap.quantidade || 1);
    setEditApSerie(ap.numero_serie || '');
    setEditApObs(ap.observacoes || '');
    setEditApServico(ap.ultimo_tipo_servico || '');
  };

  const cancelarEdicaoAparelhoCampo = () => {
    setAparelhoEditandoId(null);
    setEditApNome('');
    setEditApModelo('');
    setEditApBtus('');
    setEditApQtd(1);
    setEditApSerie('');
    setEditApObs('');
    setEditApServico('');
  };

  const salvarEdicaoAparelhoCampo = async (apOriginal: LojaAparelho) => {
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
    setAparelhosLoja((prev) =>
      prev.map((item) => (item.id === apOriginal.id ? atualizado : item))
    );
    setTodosAparelhos((prev) =>
      prev.map((item) => (item.id === apOriginal.id ? atualizado : item))
    );

    await memorizarNoCatalogoCampo({
      nome: atualizado.nome,
      marca_modelo: atualizado.marca_modelo || null,
      potencia_btus: atualizado.potencia_btus || null,
      observacoes_padrao: atualizado.observacoes || null,
    });

    registrarLog({
      evento: 'update',
      modulo: 'aparelhos',
      descricao: `Atualizou em campo o equipamento "${atualizado.nome}"${
        atualizado.ultimo_tipo_servico
          ? ` (${SERVICO_LABELS[atualizado.ultimo_tipo_servico].label})`
          : ''
      }${lojaSelecionada ? ` na loja "${lojaSelecionada.nome}"` : ''}.`,
      detalhes: {
        aparelho_id: atualizado.id,
        ultimo_tipo_servico: atualizado.ultimo_tipo_servico || null,
      },
    });

    cancelarEdicaoAparelhoCampo();
  };

  const alterarQuantidadeAparelhoCampo = async (ap: LojaAparelho, delta: number) => {
    const novaQtd = Math.max(1, (ap.quantidade || 1) + delta);
    const { error } = await supabase
      .from('loja_aparelhos')
      .update({ quantidade: novaQtd })
      .eq('id', ap.id);

    if (error) {
      alert(`Não foi possível atualizar a quantidade: ${error.message}`);
      return;
    }

    setAparelhosLoja((prev) =>
      prev.map((item) => (item.id === ap.id ? { ...item, quantidade: novaQtd } : item))
    );
    setTodosAparelhos((prev) =>
      prev.map((item) => (item.id === ap.id ? { ...item, quantidade: novaQtd } : item))
    );
    registrarLog({
      evento: 'update',
      modulo: 'aparelhos',
      descricao: `Alterou em campo a quantidade de "${ap.nome}" para ${novaQtd}x${
        lojaSelecionada ? ` na loja "${lojaSelecionada.nome}"` : ''
      }.`,
      detalhes: { aparelho_id: ap.id, quantidade_nova: novaQtd },
    });
  };

  const toggleChecklistItem = (index: number) => {
    setChecklist((prev) =>
      prev.map((item, i) => (i === index ? { ...item, concluido: !item.concluido } : item))
    );
  };

  const adicionarItemChecklist = () => {
    if (!novoItemChecklist.trim()) return;
    setChecklist((prev) => [
      ...prev,
      { descricao: novoItemChecklist.trim(), concluido: true, personalizado: true },
    ]);
    setNovoItemChecklist('');
  };

  const adicionarPeca = (nome: string) => {
    if (!nome.trim()) return;
    setPecas((prev) => {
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
    setNovaPecaNome('');
  };

  const alterarQtdPeca = (index: number, delta: number) => {
    setPecas((prev) =>
      prev
        .map((p, i) => (i === index ? { ...p, quantidade: p.quantidade + delta } : p))
        .filter((p) => p.quantidade > 0)
    );
  };

  const enviarRelatorio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lojaSelecionada || !perfil) return;
    if (!relatorioTexto.trim()) {
      alert('Preencha o relatório descritivo antes de finalizar.');
      return;
    }
    if (!assinanteNome.trim() || !assinanteDoc.trim()) {
      alert('Informe o nome e cargo/documento de quem recebeu o serviço na loja.');
      return;
    }
    if (!assinaturaValida || !assinaturaDataUrl) {
      alert(
        'Não é possível lançar a OS sem a assinatura da pessoa responsável da loja. Peça para assinar no campo de assinatura.'
      );
      return;
    }

    setEnviando(true);
    try {
      let assinaturaUrl: string | null = null;

      const blob = await dataUrlToBlob(assinaturaDataUrl);
      const fileName = `assinaturas/${Date.now()}_${perfil.id}.png`;
      const { error: upErr } = await supabase.storage
        .from('evidencias-os')
        .upload(fileName, blob, { contentType: 'image/png' });

      if (upErr) {
        throw upErr;
      }

      const { data: pubData } = supabase.storage
        .from('evidencias-os')
        .getPublicUrl(fileName);
      assinaturaUrl = pubData.publicUrl;

      const { data: osCriada, error: osErr } = await supabase
        .from('ordens_servico')
        .insert({
          loja_id: lojaSelecionada.id,
          setor_id: setorSelecionadoId || null,
          aparelho_id: aparelhoSelecionadoId || null,
          tecnico_id: perfil.id,
          tipo_servico: tipoServico,
          status: statusOS,
          motivo_pendencia: statusOS === 'pendente' ? motivoPendencia : null,
          inicio_em: inicioEm || new Date().toISOString(),
          fim_em: new Date().toISOString(),
          checklist_itens: checklist,
          relatorio_texto: relatorioTexto.trim(),
          pecas_usadas: pecas,
          assinante_nome: assinanteNome.trim(),
          assinante_doc: assinanteDoc.trim(),
          assinatura_url: assinaturaUrl,
        })
        .select()
        .single();

      if (osErr || !osCriada) throw osErr;

      if (aparelhoSelecionadoId) {
        await supabase
          .from('loja_aparelhos')
          .update({
            ultima_manutencao_em: new Date().toISOString(),
            ultimo_tipo_servico: tipoServico,
          })
          .eq('id', aparelhoSelecionadoId);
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

      await uploadFotos(fotosAntes, 'antes');
      await uploadFotos(fotosDepois, 'depois');

      if (agendamentoEmExecucaoId) {
        await supabase
          .from('agendamentos')
          .update({ status: 'concluido' })
          .eq('id', agendamentoEmExecucaoId);
        registrarLog({
          evento: 'update',
          modulo: 'agenda',
          descricao: `Concluiu o agendamento na loja "${lojaSelecionada.nome}".`,
          detalhes: { agendamento_id: agendamentoEmExecucaoId, loja_id: lojaSelecionada.id },
        });
        setAgendamentoEmExecucaoId(null);
      }

      const codigoGerado =
        (osCriada as { codigo_os?: string }).codigo_os ||
        `OS-${String(osCriada.numero_os).padStart(4, '0')}`;

      registrarLog({
        evento: 'create',
        modulo: 'os',
        descricao: `Criou a ${codigoGerado} (${SERVICO_LABELS[tipoServico].label} • ${
          statusOS === 'concluido' ? 'Concluído' : 'Pendente'
        }) na loja "${lojaSelecionada.nome}".`,
        detalhes: {
          os_id: osCriada.id,
          codigo_os: codigoGerado,
          loja_id: lojaSelecionada.id,
          status: statusOS,
        },
      });

      localStorage.removeItem('os_campo_rascunho');
      setLojaSelecionada(null);
      setSetorSelecionadoId('');
      setAparelhoSelecionadoId('');
      setRelatorioTexto('');
      setPecas([]);
      setFotosAntes([]);
      setFotosDepois([]);
      setAssinanteNome('');
      setAssinanteDoc('');
      setAssinaturaDataUrl(null);
      setMotivoPendencia('');
      setStatusOS('concluido');
      setCodigoOsEnviada(codigoGerado);
      carregarDadosIniciais();
      setTimeout(() => setCodigoOsEnviada(null), 6000);
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar a OS. Verifique sua conexão e tente novamente.');
    } finally {
      setEnviando(false);
    }
  };

  const lojasFiltradas = lojas.filter(
    (l) =>
      l.nome.toLowerCase().includes(buscaLoja.toLowerCase()) ||
      l.endereco.toLowerCase().includes(buscaLoja.toLowerCase())
  );

  const ordensFiltradas = ordensAnteriores.filter((osItem) => {
    const codigo = (
      osItem.codigo_os || `OS-${String(osItem.numero_os).padStart(4, '0')}`
    ).toLowerCase();
    const termo = buscaOS.toLowerCase();
    return (
      codigo.includes(termo) ||
      (osItem.lojas?.nome || '').toLowerCase().includes(termo) ||
      (osItem.relatorio_texto || '').toLowerCase().includes(termo)
    );
  });

  const categoriasInsumos = ['Todas', ...Array.from(new Set(catalogoInsumos.map((i) => i.categoria)))];
  const categoriasNovaOS = categoriasInsumos;
  const insumosFiltrados =
    categoriaInsumoFiltro === 'Todas'
      ? catalogoInsumos
      : catalogoInsumos.filter((i) => i.categoria === categoriaInsumoFiltro);

  const setoresNovaOS = todosSetores.filter((s) => s.loja_id === novaOsLojaId);
  const aparelhosNovaOS = todosAparelhos.filter((a) => {
    if (a.loja_id !== novaOsLojaId) return false;
    if (novaOsSetorId && a.setor_id && a.setor_id !== novaOsSetorId) return false;
    return true;
  });
  const aparelhoSelecionadoNovaOS =
    todosAparelhos.find((a) => a.id === novaOsAparelhoId) || null;
  const insumosNovaOS =
    novaOsCategoriaInsumo === 'Todas'
      ? catalogoInsumos
      : catalogoInsumos.filter((i) => i.categoria === novaOsCategoriaInsumo);

  const setoresCopiarDestino = todosSetores.filter((s) => s.loja_id === copiarLojaDestinoId);

  const aparelhosFiltradosPorSetor = setorSelecionadoId
    ? aparelhosLoja.filter((a) => !a.setor_id || a.setor_id === setorSelecionadoId)
    : aparelhosLoja;

  const historicoFiltrado = aparelhoSelecionadoId
    ? historicoLoja.filter((h) => h.aparelho_id === aparelhoSelecionadoId)
    : historicoLoja;

  const hojeISO = obterDataLocalISO(0);

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-2xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-slate-400 leading-none">Técnico em Campo</p>
            <h1 className="font-bold text-sm sm:text-base leading-tight truncate mt-0.5">
              {perfil?.nome}
            </h1>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span
              title={
                gpsAtivo === 'ativo'
                  ? 'Localização GPS compartilhada em tempo real'
                  : 'Ative o GPS do celular para rastreamento de rota'
              }
              className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] px-2 py-0.5 sm:py-1 rounded-full font-semibold ${
                gpsAtivo === 'ativo'
                  ? 'bg-blue-500/20 text-blue-300'
                  : 'bg-slate-700 text-slate-400'
              }`}
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span>{gpsAtivo === 'ativo' ? 'GPS' : 'Off'}</span>
            </span>

            <span
              className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] px-2 py-0.5 sm:py-1 rounded-full font-semibold ${
                online ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {online ? (
                <Wifi className="w-3 h-3 shrink-0" />
              ) : (
                <WifiOff className="w-3 h-3 shrink-0" />
              )}
              <span className="hidden sm:inline">{online ? 'Online' : 'Offline'}</span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Ativar Modo Claro' : 'Ativar Modo Noturno'}
              className="p-1.5 sm:p-2 text-slate-200 hover:text-white hover:bg-slate-800 rounded-xl transition"
            >
              {isDark ? (
                <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 sm:w-5 sm:h-5 text-blue-300" />
              )}
            </button>

            <button
              type="button"
              onClick={signOut}
              className="p-1.5 sm:p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition"
              title="Sair"
            >
              <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-5 space-y-5">
        {codigoOsEnviada && (
          <div className="bg-emerald-600 text-white p-4 rounded-2xl shadow-lg flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <div>
              <p className="font-bold text-sm">
                Ordem de Serviço {codigoOsEnviada} enviada com sucesso!
              </p>
              <p className="text-xs text-emerald-100">
                O relatório e o histórico do cliente já foram atualizados no painel.
              </p>
            </div>
          </div>
        )}

        {!lojaSelecionada ? (
          <>
            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-600" /> Minha Agenda da Semana (
                  {agendaSemana.length})
                </h2>
                <span className="text-[11px] font-semibold text-slate-400">Próximos 7 dias</span>
              </div>

              {agendaSemana.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Nenhum atendimento agendado para os próximos 7 dias.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {agendaSemana.map((ag) => {
                    const ehHoje = ag.data_agendada === hojeISO;
                    return (
                      <div
                        key={ag.id}
                        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          ehHoje
                            ? 'bg-blue-50/70 border-blue-300'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md ${
                                ehHoje
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {ehHoje ? 'HOJE' : formatarDataCurtaBR(ag.data_agendada)} •{' '}
                              {ag.hora_inicio}
                              {ag.hora_fim ? ` - ${ag.hora_fim}` : ''}
                            </span>
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                                SERVICO_LABELS[ag.tipo_servico]?.badgeClass || ''
                              }`}
                            >
                              {SERVICO_LABELS[ag.tipo_servico]?.label || ag.tipo_servico}
                            </span>
                          </div>

                          <p className="font-extrabold text-sm text-slate-900">
                            {ag.lojas?.nome || ag.titulo}
                          </p>
                          {ag.titulo && ag.lojas?.nome && (
                            <p className="text-xs font-medium text-slate-700">{ag.titulo}</p>
                          )}
                          {ag.lojas?.endereco && (
                            <p className="text-[11px] text-slate-500 truncate">
                              {ag.lojas.endereco}
                            </p>
                          )}
                          {ag.observacoes && (
                            <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded border border-amber-200">
                              Obs.: {ag.observacoes}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => iniciarAtendimentoAgendado(ag)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl shadow-sm shrink-0 transition"
                        >
                          <Play className="w-3.5 h-3.5" /> Iniciar Atendimento
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
                  <Store className="w-5 h-5 text-blue-600" /> Selecione o Cliente / Loja
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={abrirModalNovaOS}
                    className="inline-flex items-center gap-1 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl shadow-sm transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Nova OS
                  </button>
                  <button
                    type="button"
                    onClick={() => setMostraNovaLoja(!mostraNovaLoja)}
                    className="inline-flex items-center gap-1 text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 px-3 py-1.5 rounded-xl transition"
                  >
                    <Plus className="w-4 h-4" /> Novo Cliente
                  </button>
                </div>
              </div>

              {mostraNovaLoja ? (
                <form
                  onSubmit={criarNovaLoja}
                  className="bg-slate-50 p-4 rounded-xl border space-y-3"
                >
                  <h3 className="text-xs font-bold uppercase text-slate-600">
                    Cadastrar Novo Cliente / Unidade
                  </h3>
                  <input
                    type="text"
                    required
                    placeholder="Nome do Cliente / Loja (ex.: Loja Centro - Filial 04) *"
                    value={novaLojaNome}
                    onChange={(e) => setNovaLojaNome(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="CNPJ / CPF (opcional)"
                      value={novaLojaCnpj}
                      onChange={(e) => setNovaLojaCnpj(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Telefone / WhatsApp"
                      value={novaLojaTelefone}
                      onChange={(e) => setNovaLojaTelefone(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Endereço completo *"
                    value={novaLojaEndereco}
                    onChange={(e) => setNovaLojaEndereco(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Observações / Nome do gerente (opcional)"
                    value={novaLojaObs}
                    onChange={(e) => setNovaLojaObs(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  />
                  <div className="flex gap-2 pt-1">
                    <button
                      type="submit"
                      className="flex-1 py-2.5 bg-blue-600 text-white font-bold text-xs rounded-xl"
                    >
                      Salvar e Iniciar Atendimento
                    </button>
                    <button
                      type="button"
                      onClick={() => setMostraNovaLoja(false)}
                      className="px-4 py-2.5 bg-slate-200 text-slate-700 font-bold text-xs rounded-xl"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      placeholder="Buscar cliente por nome ou endereço..."
                      value={buscaLoja}
                      onChange={(e) => setBuscaLoja(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>

                  <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                    {lojasFiltradas.length === 0 ? (
                      <p className="text-center text-xs text-slate-400 py-8">
                        Nenhum cliente encontrado. Clique em "+ Novo Cliente" para cadastrar.
                      </p>
                    ) : (
                      lojasFiltradas.map((loja) => (
                        <div
                          key={loja.id}
                          onClick={() => {
                            setAgendamentoEmExecucaoId(null);
                            selecionarLoja(loja);
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setAgendamentoEmExecucaoId(null);
                              selecionarLoja(loja);
                            }
                          }}
                          className="w-full text-left py-3.5 px-2 hover:bg-slate-50 transition flex items-center justify-between gap-2 group cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-sm text-slate-900 group-hover:text-blue-600 truncate">
                              {loja.nome}
                            </p>
                            <p className="text-xs text-slate-500 truncate">{loja.endereco}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-lg">
                              Selecionar
                            </span>
                            <button
                              type="button"
                              disabled={removendoLojaId === loja.id}
                              onClick={(e) => removerLoja(e, loja)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition disabled:opacity-50"
                              title="Remover cliente"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" /> Ordens de Serviço Enviadas (
                  {ordensAnteriores.length})
                </h2>
              </div>

              {erroCarregarOS ? (
                <p className="text-xs text-red-600 bg-red-50 p-3 rounded-xl">
                  Não foi possível carregar as OS: {erroCarregarOS}
                </p>
              ) : ordensAnteriores.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Nenhuma Ordem de Serviço enviada encontrada.
                </p>
              ) : (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      placeholder="Buscar OS por código, cliente ou descrição..."
                      value={buscaOS}
                      onChange={(e) => setBuscaOS(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                    {ordensFiltradas.map((osItem) => (
                      <div
                        key={osItem.id}
                        className="py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-extrabold text-blue-700">
                            {osItem.codigo_os || `OS-${String(osItem.numero_os).padStart(4, '0')}`}{' '}
                            • <span className="text-slate-900">{osItem.lojas?.nome}</span>
                          </p>
                          <p className="text-slate-500 truncate mt-0.5">{osItem.relatorio_texto}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {formatarDataHora(osItem.criado_em)} •{' '}
                            {SERVICO_LABELS[osItem.tipo_servico].label}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setOsParaVisualizar(osItem as OrdemServicoComprovante)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold"
                          >
                            <Eye className="w-3.5 h-3.5" /> Ver OS
                          </button>
                          <button
                            type="button"
                            onClick={() => setOsParaEditar(osItem)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Editar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </>
        ) : (
          <form onSubmit={enviarRelatorio} className="space-y-5">
            <div className="bg-blue-600 text-white rounded-2xl p-4 shadow-md space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-blue-200 font-bold">
                    Atendimento em Andamento • Início{' '}
                    {new Date(inicioEm).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <h2 className="font-extrabold text-lg leading-snug">{lojaSelecionada.nome}</h2>
                  <p className="text-xs text-blue-100">{lojaSelecionada.endereco}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={abrirModalNovaOS}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 rounded-xl font-bold"
                  >
                    + Nova OS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLojaSelecionada(null);
                      setAgendamentoEmExecucaoId(null);
                    }}
                    className="text-xs bg-blue-700 hover:bg-blue-800 px-3 py-1.5 rounded-xl font-semibold"
                  >
                    Trocar
                  </button>
                </div>
              </div>

              {historicoLoja.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMostrarHistorico((v) => !v)}
                  className="w-full flex items-center justify-between bg-blue-700/70 hover:bg-blue-700 px-3.5 py-2 rounded-xl text-xs font-bold transition"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <History className="w-4 h-4" />
                    Ver Histórico Anterior do Cliente ({historicoFiltrado.length} OS)
                  </span>
                  {mostrarHistorico ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
              )}

              {mostrarHistorico && (
                <div className="bg-white text-slate-800 rounded-xl p-3 space-y-2.5 max-h-64 overflow-y-auto">
                  {historicoFiltrado.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-2">
                      Nenhuma OS anterior para este equipamento específico.
                    </p>
                  ) : (
                    historicoFiltrado.map((h) => (
                      <div
                        key={h.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-start justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold">
                            <span className="text-blue-700">
                              {h.codigo_os || `OS-${String(h.numero_os).padStart(4, '0')}`} •{' '}
                              {SERVICO_LABELS[h.tipo_servico].label}
                            </span>
                            <span className="text-[11px] text-slate-400 font-normal">
                              ({formatarDataHora(h.criado_em)})
                            </span>
                          </div>
                          <p className="text-slate-600 line-clamp-2">{h.relatorio_texto}</p>
                          {h.perfis?.nome && (
                            <p className="text-[11px] text-slate-400">Técnico: {h.perfis.nome}</p>
                          )}
                        </div>
                        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setOsParaVisualizar(h as OrdemServicoComprovante)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-800 font-bold text-[11px]"
                          >
                            <Eye className="w-3 h-3" /> Ver OS
                          </button>
                          <button
                            type="button"
                            onClick={() => setOsParaEditar(h)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[11px]"
                          >
                            <Pencil className="w-3 h-3" /> Editar
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                1. Setor e Equipamentos Memorizados da Unidade
              </h3>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-blue-600" /> Setor da Loja
                  </label>
                  <button
                    type="button"
                    onClick={() => setMostraNovoSetor((v) => !v)}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    {mostraNovoSetor ? 'Fechar' : '+ Novo Setor'}
                  </button>
                </div>

                {mostraNovoSetor ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Ex.: Frente de Caixa, Estoque..."
                      value={novoSetorNome}
                      onChange={(e) => setNovoSetorNome(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <button
                      type="button"
                      onClick={criarSetorRapido}
                      className="px-3.5 py-2 bg-blue-600 text-white text-xs font-bold rounded-xl"
                    >
                      Salvar
                    </button>
                  </div>
                ) : (
                  <select
                    value={setorSelecionadoId}
                    onChange={(e) => setSetorSelecionadoId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Selecione o setor (opcional)</option>
                    {setoresLoja.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                    <Cpu className="w-3.5 h-3.5 text-emerald-600" /> Equipamento Memorizado
                  </label>
                  <button
                    type="button"
                    onClick={() => setMostraNovoAparelho((v) => !v)}
                    className="text-[11px] font-bold text-emerald-700 hover:underline"
                  >
                    {mostraNovoAparelho ? 'Fechar' : '+ Memorizar Equipamento'}
                  </button>
                </div>

                {mostraNovoAparelho ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    {catalogoAparelhos.length > 0 && (
                      <select
                        value={catalogoSelecionadoId}
                        onChange={(e) => preencherDoCatalogoCampo(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50/60 text-xs font-semibold text-slate-800"
                      >
                        <option value="">Puxar modelo memorizado (preencher automático)...</option>
                        {catalogoAparelhos.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.nome}
                            {cat.marca_modelo ? ` • ${cat.marca_modelo}` : ''}
                            {cat.potencia_btus ? ` (${cat.potencia_btus})` : ''}
                          </option>
                        ))}
                      </select>
                    )}

                    <div className="grid grid-cols-12 gap-2">
                      <input
                        type="text"
                        placeholder="Equipamento (ex.: Split, PDV) *"
                        value={novoAparelhoNome}
                        onChange={(e) => setNovoAparelhoNome(e.target.value)}
                        className="col-span-8 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      <input
                        type="number"
                        min={1}
                        placeholder="Qtd"
                        title="Quantidade"
                        value={novoAparelhoQtd}
                        onChange={(e) => setNovoAparelhoQtd(Number(e.target.value))}
                        className="col-span-4 px-2 py-2 rounded-lg border border-slate-300 text-xs bg-white text-center font-bold"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Marca / Modelo"
                        value={novoAparelhoModelo}
                        onChange={(e) => setNovoAparelhoModelo(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      <div>
                        <input
                          type="text"
                          list="sugestoes-btus-tecnico"
                          placeholder="Potência BTUs (ex.: 12.000 BTUs)"
                          value={novoAparelhoBtus}
                          onChange={(e) => setNovoAparelhoBtus(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <datalist id="sugestoes-btus-tecnico">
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
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Observações / notas do aparelho (opcional)"
                      value={novoAparelhoObs}
                      onChange={(e) => setNovoAparelhoObs(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                    />
                    <button
                      type="button"
                      onClick={criarAparelhoRapido}
                      className="w-full py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg"
                    >
                      Memorizar e Selecionar Equipamento
                    </button>
                  </div>
                ) : (
                  <>
                    <select
                      value={aparelhoSelecionadoId}
                      onChange={(e) => setAparelhoSelecionadoId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">Selecione o equipamento memorizado (opcional)</option>
                      {aparelhosFiltradosPorSetor.map((ap) => {
                        const infoTec = formatarDescricaoEquipamento(ap);
                        return (
                          <option key={ap.id} value={ap.id}>
                            ({ap.quantidade || 1}x) {ap.nome}
                            {infoTec ? ` — ${infoTec}` : ''}
                            {ap.numero_serie ? ` (S/N: ${ap.numero_serie})` : ''}
                          </option>
                        );
                      })}
                    </select>

                    {aparelhosLoja.length > 0 && (
                      <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <p className="text-[11px] font-extrabold uppercase text-slate-500">
                            Aparelhos Memorizados na Unidade (
                            {aparelhosLoja.reduce((acc, a) => acc + (a.quantidade || 1), 0)} un.)
                          </p>
                          {catalogoAparelhos.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                              <BookmarkCheck className="w-3 h-3" /> Memória ativa
                            </span>
                          )}
                        </div>
                        <div className="divide-y divide-slate-200">
                          {aparelhosLoja.map((ap) => {
                            const infoTec = formatarDescricaoEquipamento(ap);
                            const estaEditando = aparelhoEditandoId === ap.id;

                            if (estaEditando) {
                              return (
                                <div
                                  key={ap.id}
                                  className="py-2.5 space-y-2 text-xs bg-amber-50/50 px-2 rounded-lg my-1 border border-amber-200"
                                >
                                  <div className="grid grid-cols-12 gap-1.5">
                                    <input
                                      type="text"
                                      value={editApNome}
                                      onChange={(e) => setEditApNome(e.target.value)}
                                      placeholder="Equipamento"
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
                                    <select
                                      value={editApServico}
                                      onChange={(e) =>
                                        setEditApServico(e.target.value as TipoServico | '')
                                      }
                                      className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                                    >
                                      <option value="">Serviço (corretiva/limpeza)...</option>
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
                                    placeholder="Observações da corretiva ou limpeza..."
                                    className="w-full px-2.5 py-1 rounded border border-slate-300 bg-white text-xs"
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={cancelarEdicaoAparelhoCampo}
                                      className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-600 font-semibold"
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => salvarEdicaoAparelhoCampo(ap)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-bold"
                                    >
                                      <Check className="w-3 h-3" /> Salvar
                                    </button>
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={ap.id}
                                className="py-1.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-extrabold text-emerald-700 mr-1.5">
                                    {ap.quantidade || 1}x
                                  </span>
                                  <span className="font-bold text-slate-800">{ap.nome}</span>
                                  {infoTec && (
                                    <span className="text-slate-500"> • {infoTec}</span>
                                  )}
                                  {ap.observacoes && (
                                    <p className="text-[11px] text-amber-800 truncate">
                                      {ap.observacoes}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => abrirModalCopiarAparelho(ap)}
                                    title="Copiar / duplicar aparelho (mesma loja, lote ou outra unidade)"
                                    className="p-1 rounded bg-white border border-blue-200 text-blue-700 hover:bg-blue-50"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => iniciarEdicaoAparelhoCampo(ap)}
                                    title="Editar aparelho / registrar corretiva ou limpeza"
                                    className="p-1 rounded bg-white border border-amber-200 text-amber-700 hover:bg-amber-50"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => alterarQuantidadeAparelhoCampo(ap, -1)}
                                    className="w-6 h-6 rounded bg-white border border-slate-300 font-bold text-slate-700"
                                  >
                                    -
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => alterarQuantidadeAparelhoCampo(ap, 1)}
                                    className="w-6 h-6 rounded bg-white border border-slate-300 font-bold text-slate-700"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                2. Tipo de Serviço Realizado
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                {(Object.keys(SERVICO_LABELS) as TipoServico[]).map((tipo) => {
                  const ativo = tipoServico === tipo;
                  return (
                    <button
                      key={tipo}
                      type="button"
                      onClick={() => setTipoServico(tipo)}
                      className={`py-3 px-3 rounded-xl border-2 text-sm font-bold transition ${
                        ativo
                          ? SERVICO_LABELS[tipo].borderClass
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {SERVICO_LABELS[tipo].label}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                3. Checklist de Execução ({SERVICO_LABELS[tipoServico].label})
              </h3>
              <div className="space-y-2">
                {checklist.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleChecklistItem(idx)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left text-sm transition ${
                      item.concluido
                        ? 'bg-emerald-50/70 border-emerald-300 text-slate-900 font-medium'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {item.concluido ? (
                      <CheckSquare className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <Square className="w-5 h-5 text-slate-400 shrink-0" />
                    )}
                    <span className="flex-1">{item.descricao}</span>
                  </button>
                ))}
              </div>

              <div className="flex gap-2 pt-2">
                <input
                  type="text"
                  placeholder="+ Adicionar outro item realizado..."
                  value={novoItemChecklist}
                  onChange={(e) => setNovoItemChecklist(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      adicionarItemChecklist();
                    }
                  }}
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={adicionarItemChecklist}
                  className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl"
                >
                  Adicionar
                </button>
              </div>
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-600" /> 4. Relatório Detalhado do Técnico
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {FRASES_RAPIDAS.map((frase) => (
                  <button
                    key={frase}
                    type="button"
                    onClick={() =>
                      setRelatorioTexto((prev) => (prev ? `${prev} ${frase}` : frase))
                    }
                    className="text-[11px] bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-600 px-2.5 py-1 rounded-lg border border-slate-200 transition"
                  >
                    + {frase}
                  </button>
                ))}
              </div>
              <textarea
                rows={4}
                required
                placeholder="Descreva com suas palavras o que foi encontrado, o que foi executado e observações importantes..."
                value={relatorioTexto}
                onChange={(e) => setRelatorioTexto(e.target.value)}
                className="w-full p-3.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-amber-600" /> 5. Peças e Materiais Utilizados
              </h3>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {categoriasInsumos.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaInsumoFiltro(cat)}
                    className={`text-[11px] px-2.5 py-1 rounded-full font-bold whitespace-nowrap border transition ${
                      categoriaInsumoFiltro === cat
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {insumosFiltrados.map((insumo) => (
                  <button
                    key={insumo.id}
                    type="button"
                    onClick={() => adicionarPeca(insumo.nome)}
                    className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg font-medium"
                  >
                    + {insumo.nome}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Outra peça ou material..."
                  value={novaPecaNome}
                  onChange={(e) => setNovaPecaNome(e.target.value)}
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={() => adicionarPeca(novaPecaNome)}
                  className="px-4 py-2 bg-slate-800 text-white text-xs font-bold rounded-xl"
                >
                  Incluir
                </button>
              </div>

              {pecas.length > 0 && (
                <div className="divide-y border rounded-xl overflow-hidden">
                  {pecas.map((p, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between px-3.5 py-2 bg-slate-50 text-sm"
                    >
                      <span className="font-medium text-slate-800">{p.nome}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => alterarQtdPeca(idx, -1)}
                          className="w-7 h-7 rounded-lg bg-white border font-bold"
                        >
                          -
                        </button>
                        <span className="w-6 text-center font-bold">{p.quantidade}</span>
                        <button
                          type="button"
                          onClick={() => alterarQtdPeca(idx, 1)}
                          className="w-7 h-7 rounded-lg bg-white border font-bold"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-purple-600" /> 6. Evidências Fotográficas (Antes e
                Depois)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SeletorFotosEtapaOS
                  titulo="Fotos do ANTES"
                  arquivos={fotosAntes}
                  onChange={setFotosAntes}
                  disabled={enviando}
                  badgePerfil="Técnico"
                />
                <SeletorFotosEtapaOS
                  titulo="Fotos do DEPOIS"
                  arquivos={fotosDepois}
                  onChange={setFotosDepois}
                  disabled={enviando}
                  badgePerfil="Técnico"
                />
              </div>
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                7. Status da Ordem de Serviço
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setStatusOS('concluido')}
                  className={`py-3 px-3 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 ${
                    statusOS === 'concluido'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" /> Concluído
                </button>
                <button
                  type="button"
                  onClick={() => setStatusOS('pendente')}
                  className={`py-3 px-3 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 ${
                    statusOS === 'pendente'
                      ? 'border-red-600 bg-red-50 text-red-900'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <Clock className="w-4 h-4" /> Pendente / Retorno
                </button>
              </div>

              {statusOS === 'pendente' && (
                <input
                  type="text"
                  required
                  placeholder="Informe o motivo da pendência (ex.: Aguardando peça X)..."
                  value={motivoPendencia}
                  onChange={(e) => setMotivoPendencia(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-red-300 bg-red-50/40 text-sm"
                />
              )}
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                8. Validação e Assinatura da Loja (Obrigatória)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Nome completo do responsável da loja *"
                  value={assinanteNome}
                  onChange={(e) => setAssinanteNome(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Cargo ou CPF / Matrícula *"
                  value={assinanteDoc}
                  onChange={(e) => setAssinanteDoc(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <SignaturePad onChange={setAssinaturaDataUrl} />
              {!assinaturaValida && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                  A assinatura da pessoa responsável da loja é obrigatória para lançar a OS.
                </p>
              )}
            </section>

            <button
              type="submit"
              disabled={enviando || !podeEnviarOS}
              className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed disabled:shadow-none text-white font-extrabold rounded-2xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 text-base transition"
            >
              <Send className="w-5 h-5" />
              {enviando
                ? 'Enviando Ordem de Serviço...'
                : !podeEnviarOS
                ? 'Assinatura e dados do responsável obrigatórios'
                : 'Finalizar e Enviar Relatório'}
            </button>
          </form>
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
                <label className="block font-bold text-slate-700 mb-1">Loja / Unidade de destino</label>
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
                    onChange={(e) => setCopiarQuantidade(Math.max(1, Number(e.target.value) || 1))}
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
                  Lançamento em Campo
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
                  1. Cliente, Setor e Equipamento
                </h4>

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
                    badgePerfil="Técnico"
                  />
                  <SeletorFotosEtapaOS
                    titulo="Fotos do DEPOIS"
                    arquivos={novaOsFotosDepois}
                    onChange={setNovaOsFotosDepois}
                    disabled={salvandoNovaOS}
                    badgePerfil="Técnico"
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
                  {salvandoNovaOS ? 'Salvando OS...' : 'Finalizar e Enviar Relatório'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {osParaEditar && (
        <ModalEditarOS
          os={osParaEditar}
          onClose={() => setOsParaEditar(null)}
          onSalvo={() => {
            carregarDadosIniciais();
            if (lojaSelecionada) carregarDetalhesDaLoja(lojaSelecionada.id);
          }}
        />
      )}

      {osParaVisualizar && (
        <ModalComprovanteOS
          os={osParaVisualizar}
          somenteVisualizacao={true}
          onClose={() => setOsParaVisualizar(null)}
        />
      )}
    </div>
  );
};