import React, { useEffect, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Plus,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  XCircle,
  Trash2,
  User,
  Building2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Loja, Perfil, TipoServico } from '../../types/database';
import { SERVICO_LABELS } from '../../lib/utils';
import { registrarLog } from '../../lib/auditoria';

export interface Agendamento {
  id: string;
  loja_id: string;
  tecnico_id?: string | null;
  titulo: string;
  tipo_servico: TipoServico;
  data_agendada: string; // YYYY-MM-DD
  hora_inicio: string;
  hora_fim?: string | null;
  observacoes?: string | null;
  status: 'agendado' | 'concluido' | 'cancelado';
  lojas?: { nome: string; endereco?: string } | null;
  perfis?: { nome: string } | null;
}

interface AgendaAdminProps {
  lojas: Loja[];
  tecnicos: Perfil[];
}

type ModoVisao = 'dia' | 'semana' | 'mes';

function formatarDataISO(date: Date): string {
  const ano = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const dia = String(date.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function parseDataISO(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return new Date(ano, mes - 1, dia);
}

export const AgendaAdmin: React.FC<AgendaAdminProps> = ({ lojas, tecnicos }) => {
  const [modo, setModo] = useState<ModoVisao>('semana');
  const [dataReferencia, setDataReferencia] = useState<string>(formatarDataISO(new Date()));
  const [agendamentos, setAgendamentos] = useState<Agendamento[]>([]);
  const [carregando, setCarregando] = useState(false);

  // Formulário de novo agendamento
  const [mostrarForm, setMostrarForm] = useState(false);
  const [lojaId, setLojaId] = useState('');
  const [tecnicoId, setTecnicoId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [tipoServico, setTipoServico] = useState<TipoServico>('instalacao');
  const [dataAgendada, setDataAgendada] = useState(formatarDataISO(new Date()));
  const [horaInicio, setHoraInicio] = useState('09:00');
  const [horaFim, setHoraFim] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregarAgendamentos = async () => {
    setCarregando(true);
    const { data, error } = await supabase
      .from('agendamentos')
      .select('*, lojas(nome, endereco), perfis(nome)')
      .order('data_agendada', { ascending: true })
      .order('hora_inicio', { ascending: true });

    if (!error && data) {
      setAgendamentos(data as Agendamento[]);
    }
    setCarregando(false);
  };

  useEffect(() => {
    carregarAgendamentos();
  }, []);

  const criarAgendamento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lojaId || !titulo.trim() || !dataAgendada) return;

    setSalvando(true);
    const { data: criado, error } = await supabase
      .from('agendamentos')
      .insert({
        loja_id: lojaId,
        tecnico_id: tecnicoId || null,
        titulo: titulo.trim(),
        tipo_servico: tipoServico,
        data_agendada: dataAgendada,
        hora_inicio: horaInicio || '09:00',
        hora_fim: horaFim || null,
        observacoes: observacoes.trim() || null,
        status: 'agendado',
      })
      .select('*, lojas(nome, endereco), perfis(nome)')
      .single();
    setSalvando(false);

    if (error) {
      alert('Erro ao salvar agendamento. Verifique se a tabela agendamentos foi criada no Supabase.');
      return;
    }

    const nomeLoja =
      (criado as Agendamento | null)?.lojas?.nome ||
      lojas.find((l) => l.id === lojaId)?.nome ||
      'Cliente';
    registrarLog({
      evento: 'create',
      modulo: 'agenda',
      descricao: `Agendou "${titulo.trim()}" para "${nomeLoja}" em ${dataAgendada} às ${
        horaInicio || '09:00'
      }.`,
      detalhes: {
        agendamento_id: (criado as Agendamento | null)?.id || null,
        loja_id: lojaId,
        data_agendada: dataAgendada,
      },
    });

    setTitulo('');
    setObservacoes('');
    setHoraFim('');
    setMostrarForm(false);
    setDataReferencia(dataAgendada);
    carregarAgendamentos();
  };

  const atualizarStatus = async (id: string, novoStatus: 'agendado' | 'concluido' | 'cancelado') => {
    const alvo = agendamentos.find((a) => a.id === id);
    const { error } = await supabase
      .from('agendamentos')
      .update({ status: novoStatus })
      .eq('id', id);

    if (!error) {
      setAgendamentos((prev) =>
        prev.map((ag) => (ag.id === id ? { ...ag, status: novoStatus } : ag))
      );
      registrarLog({
        evento: 'update',
        modulo: 'agenda',
        descricao: `Marcou o agendamento "${alvo?.titulo || id}" (${
          alvo?.lojas?.nome || 'Cliente'
        }) como ${novoStatus}.`,
        detalhes: { agendamento_id: id, status: novoStatus },
      });
    }
  };

  const excluirAgendamento = async (id: string) => {
    if (!window.confirm('Deseja excluir este agendamento?')) return;
    const alvo = agendamentos.find((a) => a.id === id);
    const { error } = await supabase.from('agendamentos').delete().eq('id', id);
    if (!error) {
      setAgendamentos((prev) => prev.filter((ag) => ag.id !== id));
      registrarLog({
        evento: 'delete',
        modulo: 'agenda',
        descricao: `Excluiu o agendamento "${alvo?.titulo || id}" (${
          alvo?.lojas?.nome || 'Cliente'
        }).`,
        detalhes: { agendamento_id: id },
      });
    }
  };

  const navegarPeriodo = (direcao: -1 | 1) => {
    const base = parseDataISO(dataReferencia);
    if (modo === 'dia') {
      base.setDate(base.getDate() + direcao);
    } else if (modo === 'semana') {
      base.setDate(base.getDate() + direcao * 7);
    } else {
      base.setMonth(base.getMonth() + direcao);
    }
    setDataReferencia(formatarDataISO(base));
  };

  const obterDiasDaSemana = (iso: string): Date[] => {
    const base = parseDataISO(iso);
    const diaSemana = base.getDay();
    const domingo = new Date(base);
    domingo.setDate(base.getDate() - diaSemana);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(domingo);
      d.setDate(domingo.getDate() + i);
      return d;
    });
  };

  const obterDiasDoMes = (iso: string): (Date | null)[] => {
    const base = parseDataISO(iso);
    const ano = base.getFullYear();
    const mes = base.getMonth();
    const primeiroDia = new Date(ano, mes, 1);
    const ultimoDia = new Date(ano, mes + 1, 0);
    const celulas: (Date | null)[] = [];

    for (let i = 0; i < primeiroDia.getDay(); i++) {
      celulas.push(null);
    }
    for (let d = 1; d <= ultimoDia.getDate(); d++) {
      celulas.push(new Date(ano, mes, d));
    }
    return celulas;
  };

  const dataRefObj = parseDataISO(dataReferencia);
  const diasSemana = obterDiasDaSemana(dataReferencia);
  const diasMes = obterDiasDoMes(dataReferencia);
  const hojeISO = formatarDataISO(new Date());

  const agendamentosDoDia = agendamentos.filter((a) => a.data_agendada === dataReferencia);

  const tituloPeriodo = () => {
    if (modo === 'dia') {
      return dataRefObj.toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
    }
    if (modo === 'semana') {
      const ini = diasSemana[0].toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      const fim = diasSemana[6].toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      return `Semana de ${ini} a ${fim}`;
    }
    return dataRefObj.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  };

  const badgeStatus = (status: Agendamento['status']) => {
    if (status === 'concluido') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    if (status === 'cancelado') return 'bg-red-100 text-red-800 border-red-200';
    return 'bg-blue-100 text-blue-800 border-blue-200';
  };

  return (
    <div className="space-y-5">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-blue-600" /> Agenda de Clientes e Visitas
          </h2>
          <p className="text-xs text-slate-500">
            Organize e acompanhe os atendimentos do dia, da semana e do mês.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            {(['dia', 'semana', 'mes'] as ModoVisao[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModo(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold capitalize transition ${
                  modo === m
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m === 'mes' ? 'Mês' : m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setDataAgendada(dataReferencia);
              setMostrarForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl shadow transition"
          >
            <Plus className="w-4 h-4" /> Novo Agendamento
          </button>
        </div>
      </div>

      {mostrarForm && (
        <form
          onSubmit={criarAgendamento}
          className="bg-white p-5 rounded-2xl border-2 border-blue-200 shadow-sm space-y-4"
        >
          <h3 className="text-sm font-extrabold text-slate-900">
            Agendar Atendimento para Cliente
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Cliente / Loja *
              </label>
              <select
                required
                value={lojaId}
                onChange={(e) => {
                  setLojaId(e.target.value);
                  const lojaObj = lojas.find((l) => l.id === e.target.value);
                  if (lojaObj && !titulo) {
                    setTitulo(`Visita Técnica - ${lojaObj.nome}`);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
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
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Descrição / Assunto *
              </label>
              <input
                type="text"
                required
                placeholder="Ex.: Manutenção preventiva PDVs"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Tipo de Serviço
              </label>
              <select
                value={tipoServico}
                onChange={(e) => setTipoServico(e.target.value as TipoServico)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                {(Object.keys(SERVICO_LABELS) as TipoServico[]).map((t) => (
                  <option key={t} value={t}>
                    {SERVICO_LABELS[t].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Data *</label>
              <input
                type="date"
                required
                value={dataAgendada}
                onChange={(e) => setDataAgendada(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Início *</label>
                <input
                  type="time"
                  required
                  value={horaInicio}
                  onChange={(e) => setHoraInicio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Fim</label>
                <input
                  type="time"
                  value={horaFim}
                  onChange={(e) => setHoraFim(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Técnico Responsável
              </label>
              <select
                value={tecnicoId}
                onChange={(e) => setTecnicoId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="">A definir / Qualquer técnico</option>
                {tecnicos
                  .filter((t) => t.role === 'tecnico')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <input
            type="text"
            placeholder="Observações adicionais (ex.: Falar com gerente Marcos, levar escada...)"
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMostrarForm(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold"
            >
              {salvando ? 'Salvando...' : 'Confirmar Agendamento'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white px-5 py-3 rounded-2xl border border-slate-200 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navegarPeriodo(-1)}
          className="p-2 rounded-xl hover:bg-slate-100 text-slate-700"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="text-center">
          <p className="text-sm font-extrabold text-slate-900 capitalize">{tituloPeriodo()}</p>
          {dataReferencia !== hojeISO && (
            <button
              type="button"
              onClick={() => setDataReferencia(hojeISO)}
              className="text-[11px] font-bold text-blue-600 hover:underline"
            >
              Voltar para Hoje
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => navegarPeriodo(1)}
          className="p-2 rounded-xl hover:bg-slate-100 text-slate-700"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {carregando ? (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
          Carregando agenda...
        </div>
      ) : (
        <>
          {modo === 'dia' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              {agendamentosDoDia.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-10">
                  Nenhum cliente agendado para este dia. Clique em "+ Novo Agendamento" para marcar.
                </p>
              ) : (
                agendamentosDoDia.map((ag) => (
                  <div
                    key={ag.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-extrabold">
                          <Clock className="w-3 h-3" /> {ag.hora_inicio}
                          {ag.hora_fim ? ` - ${ag.hora_fim}` : ''}
                        </span>
                        <span
                          className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${badgeStatus(
                            ag.status
                          )}`}
                        >
                          {ag.status.toUpperCase()}
                        </span>
                        <span className="text-xs font-bold text-blue-700">
                          {SERVICO_LABELS[ag.tipo_servico]?.label || ag.tipo_servico}
                        </span>
                      </div>

                      <p className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-blue-600" />
                        {ag.lojas?.nome} — <span className="font-semibold">{ag.titulo}</span>
                      </p>

                      <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                        {ag.perfis?.nome && (
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5" /> Técnico: {ag.perfis.nome}
                          </span>
                        )}
                        {ag.observacoes && <span>Obs.: {ag.observacoes}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {ag.status !== 'concluido' && (
                        <button
                          type="button"
                          onClick={() => atualizarStatus(ag.id, 'concluido')}
                          title="Marcar como concluído"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Concluir
                        </button>
                      )}
                      {ag.status !== 'cancelado' && (
                        <button
                          type="button"
                          onClick={() => atualizarStatus(ag.id, 'cancelado')}
                          title="Cancelar agendamento"
                          className="p-1.5 rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => excluirAgendamento(ag.id)}
                        title="Excluir"
                        className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {modo === 'semana' && (
            <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
              {diasSemana.map((diaObj) => {
                const iso = formatarDataISO(diaObj);
                const itensDia = agendamentos.filter((a) => a.data_agendada === iso);
                const ehHoje = iso === hojeISO;
                return (
                  <div
                    key={iso}
                    className={`rounded-2xl border p-3 flex flex-col min-h-[220px] ${
                      ehHoje
                        ? 'bg-blue-50/40 border-blue-400 shadow-sm'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b pb-2 mb-2">
                      <div>
                        <p className="text-[11px] uppercase font-bold text-slate-400">
                          {diaObj.toLocaleDateString('pt-BR', { weekday: 'short' })}
                        </p>
                        <p
                          className={`text-sm font-extrabold ${
                            ehHoje ? 'text-blue-700' : 'text-slate-900'
                          }`}
                        >
                          {diaObj.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDataAgendada(iso);
                          setMostrarForm(true);
                        }}
                        title="Agendar neste dia"
                        className="p-1 rounded-lg hover:bg-slate-100 text-blue-600"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-2 flex-1">
                      {itensDia.length === 0 ? (
                        <p className="text-[11px] text-slate-300 text-center pt-6">Livre</p>
                      ) : (
                        itensDia.map((ag) => (
                          <div
                            key={ag.id}
                            onClick={() => {
                              setDataReferencia(iso);
                              setModo('dia');
                            }}
                            className={`p-2 rounded-xl border text-[11px] cursor-pointer transition hover:opacity-90 ${badgeStatus(
                              ag.status
                            )}`}
                          >
                            <p className="font-extrabold">{ag.hora_inicio}</p>
                            <p className="font-bold truncate">{ag.lojas?.nome}</p>
                            <p className="truncate opacity-80">{ag.titulo}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {modo === 'mes' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 overflow-x-auto">
              <div className="min-w-[640px]">
                <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-extrabold uppercase text-slate-400 pb-2">
                  <span>Dom</span>
                  <span>Seg</span>
                  <span>Ter</span>
                  <span>Qua</span>
                  <span>Qui</span>
                  <span>Sex</span>
                  <span>Sáb</span>
                </div>

                <div className="grid grid-cols-7 gap-2">
                  {diasMes.map((diaObj, idx) => {
                    if (!diaObj) {
                      return <div key={`vazio-${idx}`} className="h-24 rounded-xl bg-slate-50/50" />;
                    }
                    const iso = formatarDataISO(diaObj);
                    const itensDia = agendamentos.filter((a) => a.data_agendada === iso);
                    const ehHoje = iso === hojeISO;

                    return (
                      <div
                        key={iso}
                        onClick={() => {
                          setDataReferencia(iso);
                          setModo('dia');
                        }}
                        className={`h-24 p-2 rounded-xl border cursor-pointer transition flex flex-col justify-between ${
                          ehHoje
                            ? 'border-blue-500 bg-blue-50/40'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-extrabold ${
                              ehHoje ? 'text-blue-700' : 'text-slate-700'
                            }`}
                          >
                            {diaObj.getDate()}
                          </span>
                          {itensDia.length > 0 && (
                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-blue-600 text-white">
                              {itensDia.length}
                            </span>
                          )}
                        </div>

                        <div className="space-y-1 overflow-hidden">
                          {itensDia.slice(0, 2).map((ag) => (
                            <p
                              key={ag.id}
                              className="text-[10px] truncate px-1.5 py-0.5 rounded bg-slate-900 text-white font-semibold"
                            >
                              {ag.hora_inicio} {ag.lojas?.nome}
                            </p>
                          ))}
                          {itensDia.length > 2 && (
                            <p className="text-[10px] text-blue-600 font-bold">
                              +{itensDia.length - 2} mais...
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};