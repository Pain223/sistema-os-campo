import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Download,
  Upload,
  Search,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  History,
  RefreshCw,
  CheckSquare,
  Square,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { Loja } from '../../types/database';
import { registrarLog } from '../../lib/auditoria';
import { formatarDataHora } from '../../lib/utils';

interface PlanilhaClientesRoseliProps {
  clientes: Loja[];
  onAtualizar?: () => Promise<void> | void;
}

type StatusPlanilha = 'pendente' | 'conferido' | 'concluido';

interface ItemPlanilhaCliente {
  id: string;
  cliente_id?: string | null;
  cliente_nome: string;
  cnpj_cpf?: string | null;
  telefone?: string | null;
  referencia?: string | null;
  status: StatusPlanilha;
  observacoes?: string | null;
  atualizado_em: string;
}

interface LinhaPreviaImportacao {
  linhaNumero: number;
  cliente_nome: string;
  cnpj_cpf: string;
  telefone: string;
  referencia: string;
  status: StatusPlanilha;
  observacoes: string;
  erros: string[];
  valida: boolean;
}

interface HistoricoImportacaoItem {
  id: string;
  nome_arquivo: string;
  enviado_por: string;
  total_linhas: number;
  criados: number;
  atualizados: number;
  ignorados: number;
  criado_em: string;
}

const STATUS_META: Record<StatusPlanilha, { label: string; badge: string }> = {
  pendente: {
    label: 'Pendente',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  conferido: {
    label: 'Conferido',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  concluido: {
    label: 'Concluído',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

function normalizarStatus(valor: unknown): StatusPlanilha {
  const txt = String(valor || '')
    .trim()
    .toLowerCase();
  if (txt.includes('concl')) return 'concluido';
  if (txt.includes('confer') || txt.includes('ok') || txt.includes('valid')) return 'conferido';
  return 'pendente';
}

function limparDigitos(valor: unknown): string {
  return String(valor || '').replace(/\D+/g, '');
}

function validarDocumento(docLimpo: string): boolean {
  if (!docLimpo) return true; // opcional na planilha, mas se preencher precisa ter 11 ou 14 dígitos
  return docLimpo.length === 11 || docLimpo.length === 14;
}

function pegarCampo(row: Record<string, unknown>, chaves: string[]): string {
  const mapaLower = Object.entries(row).reduce<Record<string, unknown>>((acc, [k, v]) => {
    acc[k.trim().toLowerCase()] = v;
    return acc;
  }, {});

  for (const chave of chaves) {
    const encontrado = mapaLower[chave.trim().toLowerCase()];
    if (encontrado !== undefined && encontrado !== null && String(encontrado).trim() !== '') {
      return String(encontrado).trim();
    }
  }
  return '';
}

export const PlanilhasClientesRoseli: React.FC<PlanilhaClientesRoseliProps> = ({
  clientes,
  onAtualizar,
}) => {
  const { session, perfil } = useAuth();
  const inputArquivoRef = useRef<HTMLInputElement | null>(null);

  const [itens, setItens] = useState<ItemPlanilhaCliente[]>([]);
  const [historico, setHistorico] = useState<HistoricoImportacaoItem[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [salvandoImportacao, setSalvandoImportacao] = useState(false);

  // Filtros e busca
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');

  // Seleção em lote
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [statusLote, setStatusLote] = useState<StatusPlanilha>('conferido');

  // Pré-visualização da planilha antes de gravar
  const [nomeArquivoPendente, setNomeArquivoPendente] = useState<string>('');
  const [previaLinhas, setPreviaLinhas] = useState<LinhaPreviaImportacao[]>([]);

  // Feedback imediato para a Roseli
  const [mensagemFeedback, setMensagemFeedback] = useState<{
    tipo: 'sucesso' | 'alerta' | 'erro';
    texto: string;
  } | null>(null);

  const mostrarAviso = (
    tipo: 'sucesso' | 'alerta' | 'erro',
    texto: string
  ) => {
    setMensagemFeedback({ tipo, texto });
  };

  const carregarDados = async () => {
    setCarregando(true);
    try {
      const [{ data: itensData, error: itensErr }, { data: histData, error: histErr }] =
        await Promise.all([
          supabase
            .from('planilhas_clientes_roseli')
            .select('*')
            .order('atualizado_em', { ascending: false }),
          supabase
            .from('planilhas_clientes_importacoes')
            .select('*')
            .order('criado_em', { ascending: false })
            .limit(20),
        ]);

      if (!itensErr && itensData) {
        setItens(itensData as ItemPlanilhaCliente[]);
      }
      if (!histErr && histData) {
        setHistorico(histData as HistoricoImportacaoItem[]);
      }
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarDados();
  }, []);

  // 1. Baixar modelo pronto (.xlsx)
  const baixarModeloXLSX = () => {
    const exemplo = [
      {
        Cliente: clientes[0]?.nome || 'Exemplo Loja Centro',
        'CNPJ/CPF': '12.345.678/0001-90',
        Telefone: '(11) 99999-9999',
        Referencia: 'Contrato Mensal / Cadastro',
        Status: 'pendente',
        Observacoes: 'Conferir dados cadastrais e pendências',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(exemplo);
    ws['!cols'] = [
      { wch: 28 },
      { wch: 20 },
      { wch: 18 },
      { wch: 26 },
      { wch: 14 },
      { wch: 36 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Modelo_Clientes');
    XLSX.writeFile(wb, 'modelo-planilha-clientes-roseli.xlsx');

    mostrarAviso(
      'sucesso',
      'Modelo .xlsx baixado! Preencha as linhas e clique em "Importar Planilha (.xlsx)" para conferir.'
    );
  };

  // 2. Ler arquivo .xlsx e gerar prévia com validação antes de salvar
  const handleSelecionarArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;

    setMensagemFeedback(null);
    setNomeArquivoPendente(arquivo.name);

    try {
      const buffer = await arquivo.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const primeiraAba = wb.SheetNames[0];
      const planilha = wb.Sheets[primeiraAba];
      const linhasBrutas = XLSX.utils.sheet_to_json<Record<string, unknown>>(planilha, {
        defval: '',
      });

      if (!linhasBrutas.length) {
        setPreviaLinhas([]);
        mostrarAviso('erro', 'A planilha selecionada está vazia.');
        return;
      }

      const previa: LinhaPreviaImportacao[] = linhasBrutas.map((row, idx) => {
        const cliente_nome = pegarCampo(row, ['cliente', 'loja', 'nome', 'cliente / loja']);
        const cnpj_cpf = pegarCampo(row, ['cnpj/cpf', 'cnpj', 'cpf', 'documento']);
        const telefone = pegarCampo(row, ['telefone', 'whatsapp', 'fone', 'celular']);
        const referencia = pegarCampo(row, ['referencia', 'referência', 'contrato', 'setor']);
        const status = normalizarStatus(pegarCampo(row, ['status', 'situação', 'situacao']));
        const observacoes = pegarCampo(row, ['observacoes', 'observações', 'obs', 'notas']);

        const erros: string[] = [];
        if (!cliente_nome) {
          erros.push('Nome do cliente obrigatório');
        }
        const docLimpo = limparDigitos(cnpj_cpf);
        if (!validarDocumento(docLimpo)) {
          erros.push('CNPJ/CPF inválido');
        }

        return {
          linhaNumero: idx + 2, // +2 considerando cabeçalho na linha 1
          cliente_nome,
          cnpj_cpf,
          telefone,
          referencia,
          status,
          observacoes,
          erros,
          valida: erros.length === 0,
        };
      });

      setPreviaLinhas(previa);
      const validas = previa.filter((p) => p.valida).length;
      const invalidas = previa.length - validas;

      if (invalidas > 0) {
        mostrarAviso(
          'alerta',
          `Prévia gerada: ${validas} linha(s) pronta(s) e ${invalidas} com pendência/erro destacada(s).`
        );
      } else {
        mostrarAviso(
          'sucesso',
          `Prévia gerada com ${validas} linha(s) válida(s). Confira e clique em "Confirmar Importação".`
        );
      }
    } catch {
      mostrarAviso(
        'erro',
        'Não foi possível ler o arquivo .xlsx. Verifique se ele não está corrompido.'
      );
    } finally {
      if (inputArquivoRef.current) {
        inputArquivoRef.current.value = '';
      }
    }
  };

  // 3. Gravar linhas válidas sem duplicar (atualiza existentes por CNPJ/CPF ou nome exato)
  const confirmarImportacao = async () => {
    const linhasValidas = previaLinhas.filter((l) => l.valida);
    if (!linhasValidas.length || salvandoImportacao) return;

    setSalvandoImportacao(true);
    setMensagemFeedback(null);

    let criados = 0;
    let atualizados = 0;
    const ignorados = previaLinhas.length - linhasValidas.length;

    try {
      const agoraIso = new Date().toISOString();
      const mapaExistentesDoc = new Map<string, ItemPlanilhaCliente>();
      const mapaExistentesNome = new Map<string, ItemPlanilhaCliente>();

      for (const existente of itens) {
        const doc = limparDigitos(existente.cnpj_cpf);
        if (doc) mapaExistentesDoc.set(doc, existente);
        mapaExistentesNome.set(existente.cliente_nome.trim().toLowerCase(), existente);
      }

      for (const linha of linhasValidas) {
        const docLimpo = limparDigitos(linha.cnpj_cpf);
        const nomeChave = linha.cliente_nome.trim().toLowerCase();
        const lojaVinculada = clientes.find(
          (c) => c.nome.trim().toLowerCase() === nomeChave
        );

        const registroExistente =
          (docLimpo && mapaExistentesDoc.get(docLimpo)) ||
          mapaExistentesNome.get(nomeChave) ||
          null;

        const payload = {
          cliente_id: lojaVinculada?.id ?? registroExistente?.cliente_id ?? null,
          cliente_nome: linha.cliente_nome.trim(),
          cnpj_cpf: linha.cnpj_cpf || null,
          telefone: linha.telefone || null,
          referencia: linha.referencia || null,
          status: linha.status,
          observacoes: linha.observacoes || null,
          atualizado_em: agoraIso,
        };

        if (registroExistente) {
          const { error } = await supabase
            .from('planilhas_clientes_roseli')
            .update(payload)
            .eq('id', registroExistente.id);
          if (!error) atualizados += 1;
        } else {
          const { error } = await supabase
            .from('planilhas_clientes_roseli')
            .insert(payload);
          if (!error) criados += 1;
        }
      }

      const responsavel =
        perfil?.nome || session?.user?.email || 'roseli@arconvenience.com';

      await supabase.from('planilhas_clientes_importacoes').insert({
        nome_arquivo: nomeArquivoPendente || 'planilha.xlsx',
        enviado_por: responsavel,
        total_linhas: previaLinhas.length,
        criados,
        atualizados,
        ignorados,
        criado_em: agoraIso,
      });

      registrarLog({
        evento: 'update',
        modulo: 'lojas',
        descricao: `Importou "${nomeArquivoPendente || 'planilha.xlsx'}" (${criados} novos, ${atualizados} atualizados, ${ignorados} ignorados).`,
        detalhes: {
          arquivo: nomeArquivoPendente,
          criados,
          atualizados,
          ignorados,
        },
      });

      setPreviaLinhas([]);
      setNomeArquivoPendente('');
      await carregarDados();
      if (onAtualizar) await onAtualizar();

      mostrarAviso(
        'sucesso',
        `Importação concluída: ${criados} novo(s), ${atualizados} atualizado(s)${
          ignorados > 0 ? ` e ${ignorados} com erro ignorado(s)` : ''
        }.`
      );
    } catch {
      mostrarAviso(
        'erro',
        'Ocorreu um erro ao salvar os dados no banco. Tente novamente.'
      );
    } finally {
      setSalvandoImportacao(false);
    }
  };

  // Filtros e busca
  const itensFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return itens.filter((item) => {
      const matchStatus = filtroStatus === 'todos' || item.status === filtroStatus;
      if (!matchStatus) return false;
      if (!termo) return true;
      return (
        item.cliente_nome.toLowerCase().includes(termo) ||
        (item.cnpj_cpf || '').toLowerCase().includes(termo) ||
        (item.referencia || '').toLowerCase().includes(termo) ||
        (item.observacoes || '').toLowerCase().includes(termo)
      );
    });
  }, [itens, busca, filtroStatus]);

  // Exportar exatamente o recorte filtrado em .xlsx
  const exportarFiltradosXLSX = () => {
    const linhasExport = itensFiltrados.map((item) => ({
      Cliente: item.cliente_nome,
      'CNPJ/CPF': item.cnpj_cpf || '',
      Telefone: item.telefone || '',
      Referencia: item.referencia || '',
      Status: STATUS_META[item.status]?.label || item.status,
      Observacoes: item.observacoes || '',
      'Atualizado em': formatarDataHora(item.atualizado_em),
    }));

    const ws = XLSX.utils.json_to_sheet(
      linhasExport.length
        ? linhasExport
        : [
            {
              Cliente: '',
              'CNPJ/CPF': '',
              Telefone: '',
              Referencia: '',
              Status: '',
              Observacoes: '',
              'Atualizado em': '',
            },
          ]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Clientes_Filtrados');
    XLSX.writeFile(
      wb,
      `planilha-clientes-roseli-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  // Ações em lote
  const alternarSelecao = (id: string) => {
    setSelecionados((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const alternarTodosFiltrados = () => {
    const idsFiltrados = itensFiltrados.map((i) => i.id);
    const todosMarcados =
      idsFiltrados.length > 0 && idsFiltrados.every((id) => selecionados.includes(id));
    if (todosMarcados) {
      setSelecionados((prev) => prev.filter((id) => !idsFiltrados.includes(id)));
    } else {
      setSelecionados((prev) => Array.from(new Set([...prev, ...idsFiltrados])));
    }
  };

  const aplicarStatusEmLote = async () => {
    if (!selecionados.length || salvandoImportacao) return;
    setSalvandoImportacao(true);
    try {
      const agoraIso = new Date().toISOString();
      const { error } = await supabase
        .from('planilhas_clientes_roseli')
        .update({ status: statusLote, atualizado_em: agoraIso })
        .in('id', selecionados);

      if (!error) {
        registrarLog({
          evento: 'update',
          modulo: 'lojas',
          descricao: `Alterou status de ${selecionados.length} registro(s) para "${STATUS_META[statusLote].label}".`,
          detalhes: { quantidade: selecionados.length, status: statusLote },
        });
        setSelecionados([]);
        await carregarDados();
        mostrarAviso(
          'sucesso',
          `Status atualizado para "${STATUS_META[statusLote].label}" em ${selecionados.length} item(ns).`
        );
      }
    } finally {
      setSalvandoImportacao(false);
    }
  };

  const excluirEmLote = async () => {
    if (!selecionados.length || salvandoImportacao) return;
    const confirmou = window.confirm(
      `Deseja remover ${selecionados.length} registro(s) selecionado(s) da planilha?`
    );
    if (!confirmou) return;

    setSalvandoImportacao(true);
    try {
      const { error } = await supabase
        .from('planilhas_clientes_roseli')
        .delete()
        .in('id', selecionados);

      if (!error) {
        registrarLog({
          evento: 'delete',
          modulo: 'lojas',
          descricao: `Removeu ${selecionados.length} registro(s) em lote da aba de planilhas.`,
          detalhes: { quantidade: selecionados.length },
        });
        setSelecionados([]);
        await carregarDados();
        mostrarAviso('sucesso', `${selecionados.length} registro(s) removido(s).`);
      }
    } finally {
      setSalvandoImportacao(false);
    }
  };

  const resumoContadores = useMemo(() => {
    const pendentes = itens.filter((i) => i.status === 'pendente').length;
    const conferidos = itens.filter((i) => i.status === 'conferido').length;
    const concluidos = itens.filter((i) => i.status === 'concluido').length;
    return { total: itens.length, pendentes, conferidos, concluidos };
  }, [itens]);

  const totalPreviaValidas = previaLinhas.filter((l) => l.valida).length;

  return (
    <div className="space-y-6">
      {/* Cabeçalho e ações principais */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            <FileSpreadsheet className="w-3.5 h-3.5" /> Gestão de Planilhas de Clientes
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Planilhas de Clientes
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Baixe o modelo pronto, confira as linhas antes de importar sem duplicar dados e exporte
            o recorte que precisar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={baixarModeloXLSX}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition"
          >
            <Download className="w-4 h-4 text-emerald-600" /> Baixar Modelo (.xlsx)
          </button>

          <input
            ref={inputArquivoRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleSelecionarArquivo}
            className="hidden"
          />

          <button
            type="button"
            disabled={salvandoImportacao}
            onClick={() => inputArquivoRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition shadow-xs"
          >
            <Upload className="w-4 h-4" /> Importar Planilha (.xlsx)
          </button>

          <button
            type="button"
            onClick={carregarDados}
            disabled={carregando}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Feedback imediato */}
      {mensagemFeedback && (
        <div
          className={`p-4 rounded-2xl border flex items-start justify-between gap-3 text-xs sm:text-sm font-semibold ${
            mensagemFeedback.tipo === 'sucesso'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : mensagemFeedback.tipo === 'alerta'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {mensagemFeedback.tipo === 'sucesso' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{mensagemFeedback.texto}</span>
          </div>
          <button
            type="button"
            onClick={() => setMensagemFeedback(null)}
            className="text-xs underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Pré-visualização antes de gravar */}
      {previaLinhas.length > 0 && (
        <div className="bg-white rounded-2xl border-2 border-emerald-300 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 bg-emerald-50/60 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Prévia da Importação: {nomeArquivoPendente}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {totalPreviaValidas} linha(s) válida(s) de {previaLinhas.length} lida(s). Linhas
                com pendência ficam destacadas e não entram até serem corrigidas.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={salvandoImportacao}
                onClick={() => {
                  setPreviaLinhas([]);
                  setNomeArquivoPendente('');
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={totalPreviaValidas === 0 || salvandoImportacao}
                onClick={confirmarImportacao}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition"
              >
                {salvandoImportacao
                  ? 'Salvando...'
                  : `Confirmar Importação (${totalPreviaValidas})`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Linha</th>
                  <th className="py-2.5 px-3">Cliente</th>
                  <th className="py-2.5 px-3">CNPJ/CPF</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Conferência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previaLinhas.map((linha) => (
                  <tr
                    key={`${linha.linhaNumero}-${linha.cliente_nome}`}
                    className={linha.valida ? 'bg-white' : 'bg-red-50/70'}
                  >
                    <td className="py-2.5 px-3 font-bold text-slate-500">#{linha.linhaNumero}</td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {linha.cliente_nome || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{linha.cnpj_cpf || '—'}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                          STATUS_META[linha.status].badge
                        }`}
                      >
                        {STATUS_META[linha.status].label}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      {linha.valida ? (
                        <span className="text-emerald-700 font-bold">Pronta para salvar</span>
                      ) : (
                        <span className="text-red-700 font-bold">
                          {linha.erros.join(' • ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Resumo rápido */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-extrabold text-slate-400 uppercase">Total de Clientes</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{resumoContadores.total}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-amber-200 shadow-xs">
          <p className="text-[11px] font-extrabold text-amber-700 uppercase">Pendentes</p>
          <p className="text-2xl font-extrabold text-amber-700 mt-1">
            {resumoContadores.pendentes}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-blue-200 shadow-xs">
          <p className="text-[11px] font-extrabold text-blue-700 uppercase">Conferidos</p>
          <p className="text-2xl font-extrabold text-blue-700 mt-1">
            {resumoContadores.conferidos}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-xs">
          <p className="text-[11px] font-extrabold text-emerald-700 uppercase">Concluídos</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">
            {resumoContadores.concluidos}
          </p>
        </div>
      </div>

      {/* Filtros, exportação e ações em lote */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Buscar por cliente, CNPJ/CPF, referência ou observação..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="todos">Todos os Status</option>
            <option value="pendente">Pendente</option>
            <option value="conferido">Conferido</option>
            <option value="concluido">Concluído</option>
          </select>

          <button
            type="button"
            onClick={exportarFiltradosXLSX}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
          >
            <Download className="w-4 h-4" /> Exportar Filtrados (.xlsx)
          </button>
        </div>

        {selecionados.length > 0 && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-extrabold text-blue-700">
              {selecionados.length} item(ns) selecionado(s)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusLote}
                onChange={(e) => setStatusLote(e.target.value as StatusPlanilha)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
              >
                <option value="pendente">Marcar como Pendente</option>
                <option value="conferido">Marcar como Conferido</option>
                <option value="concluido">Marcar como Concluído</option>
              </select>
              <button
                type="button"
                disabled={salvandoImportacao}
                onClick={aplicarStatusEmLote}
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                Aplicar em Lote
              </button>
              <button
                type="button"
                disabled={salvandoImportacao}
                onClick={excluirEmLote}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Excluir Selecionados
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tabela principal */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                <th className="py-3.5 px-4 w-10">
                  <button
                    type="button"
                    onClick={alternarTodosFiltrados}
                    className="text-slate-600 hover:text-slate-900"
                    title="Selecionar todos visíveis"
                  >
                    {itensFiltrados.length > 0 &&
                    itensFiltrados.every((i) => selecionados.includes(i.id)) ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="py-3.5 px-4">Cliente</th>
                <th className="py-3.5 px-4">CNPJ/CPF</th>
                <th className="py-3.5 px-4">Referência / Obs.</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Atualizado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itensFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 text-xs">
                    Nenhum registro encontrado. Clique em "Baixar Modelo (.xlsx)" ou "Importar
                    Planilha (.xlsx)" para começar.
                  </td>
                </tr>
              ) : (
                itensFiltrados.map((item) => {
                  const marcada = selecionados.includes(item.id);
                  const meta = STATUS_META[item.status] || STATUS_META.pendente;
                  return (
                    <tr
                      key={item.id}
                      className={marcada ? 'bg-blue-50/50' : 'hover:bg-slate-50/80 transition'}
                    >
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => alternarSelecao(item.id)}
                          className="text-slate-600 hover:text-slate-900"
                        >
                          {marcada ? (
                            <CheckSquare className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{item.cliente_nome}</p>
                        {item.telefone && (
                          <p className="text-xs text-slate-400">{item.telefone}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        {item.cnpj_cpf || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">
                        {item.referencia && (
                          <p className="font-semibold text-slate-700">{item.referencia}</p>
                        )}
                        {item.observacoes && (
                          <p className="text-slate-500 line-clamp-2">{item.observacoes}</p>
                        )}
                        {!item.referencia && !item.observacoes && '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs px-2.5 py-1 rounded-full font-bold border ${meta.badge}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {formatarDataHora(item.atualizado_em)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Histórico de importações */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-600" /> Histórico de Importações
        </h3>

        {historico.length === 0 ? (
          <p className="text-xs text-slate-400">Nenhuma importação registrada ainda.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {historico.map((h) => (
              <div
                key={h.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-slate-800">{h.nome_arquivo}</span>
                  <span className="text-slate-400 ml-2">
                    por {h.enviado_por} em {formatarDataHora(h.criado_em)}
                  </span>
                </div>
                <div className="text-slate-600 font-semibold">
                  {h.criados} novo(s) • {h.atualizados} atualizado(s)
                  {h.ignorados > 0 ? ` • ${h.ignorados} ignorado(s)` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};