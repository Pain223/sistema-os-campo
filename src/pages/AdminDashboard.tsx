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
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import {
  OrdemServico,
  Loja,
  ChecklistTemplate,
  TipoServico,
  Perfil,
} from '../types/database';
import { SERVICO_LABELS, formatarDataHora, calcularDuracao } from '../lib/utils';
import { ModalComprovanteOS } from '../components/shared/ModalComprovanteOS';

export const AdminDashboard: React.FC = () => {
  const { perfil, signOut } = useAuth();
  const [abaAtiva, setAbaAtiva] = useState<'relatorios' | 'lojas' | 'checklists'>('relatorios');

  const [ordens, setOrdens] = useState<OrdemServico[]>([]);
  const [lojas, setLojas] = useState<Loja[]>([]);
  const [tecnicos, setTecnicos] = useState<Perfil[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);

  const [busca, setBusca] = useState('');
  const [filtroServico, setFiltroServico] = useState<string>('todos');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [filtroTecnico, setFiltroTecnico] = useState<string>('todos');

  const [osSelecionada, setOsSelecionada] = useState<OrdemServico | null>(null);
  const [lojaProntuario, setLojaProntuario] = useState<Loja | null>(null);

  const [tipoChecklistEdit, setTipoChecklistEdit] = useState<TipoServico>('instalacao');
  const [novoItemTexto, setNovoItemTexto] = useState('');

  const carregarTudo = async () => {
    const [
      { data: osData },
      { data: lojasData },
      { data: perfisData },
      { data: templatesData },
    ] = await Promise.all([
      supabase
        .from('ordens_servico')
        .select('*, lojas(*), perfis(*), os_fotos(*)')
        .order('criado_em', { ascending: false }),
      supabase.from('lojas').select('*').order('nome'),
      supabase.from('perfis').select('*').order('nome'),
      supabase.from('checklist_templates').select('*').order('ordem'),
    ]);

    if (osData) setOrdens(osData as OrdemServico[]);
    if (lojasData) setLojas(lojasData);
    if (perfisData) setTecnicos(perfisData);
    if (templatesData) setTemplates(templatesData);
  };

  useEffect(() => {
    carregarTudo();
  }, []);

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
      setNovoItemTexto('');
    }
  };

  const removerTemplateChecklist = async (id: string) => {
    await supabase.from('checklist_templates').delete().eq('id', id);
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  };

  const exportarCSV = () => {
    const cabecalho = ['OS', 'Data', 'Loja', 'Tecnico', 'Servico', 'Status', 'Duracao', 'Assinante'];
    const linhas = ordensFiltradas.map((os) => [
      os.numero_os,
      formatarDataHora(os.criado_em),
      `"${os.lojas?.nome || ''}"`,
      `"${os.perfis?.nome || ''}"`,
      SERVICO_LABELS[os.tipo_servico].label,
      os.status,
      calcularDuracao(os.inicio_em, os.fim_em),
      `"${os.assinante_nome}"`,
    ]);
    const csv = [cabecalho.join(';'), ...linhas.map((l) => l.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorios-os-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const ordensFiltradas = ordens.filter((os) => {
    const matchBusca =
      (os.lojas?.nome || '').toLowerCase().includes(busca.toLowerCase()) ||
      String(os.numero_os).includes(busca) ||
      os.relatorio_texto.toLowerCase().includes(busca.toLowerCase());
    const matchServico = filtroServico === 'todos' || os.tipo_servico === filtroServico;
    const matchStatus = filtroStatus === 'todos' || os.status === filtroStatus;
    const matchTecnico = filtroTecnico === 'todos' || os.tecnico_id === filtroTecnico;
    return matchBusca && matchServico && matchStatus && matchTecnico;
  });

  const totalPendentes = ordens.filter((o) => o.status === 'pendente').length;

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight">
              Painel Administrativo • Gestão de OS
            </h1>
            <p className="text-xs text-slate-400">Olá, {perfil?.nome}</p>
          </div>

          <nav className="flex items-center gap-2 bg-slate-800 p-1 rounded-xl">
            <button
              onClick={() => setAbaAtiva('relatorios')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                abaAtiva === 'relatorios'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="w-4 h-4" /> Relatórios / OS
            </button>
            <button
              onClick={() => setAbaAtiva('lojas')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                abaAtiva === 'lojas'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Store className="w-4 h-4" /> Lojas (Prontuário)
            </button>
            <button
              onClick={() => setAbaAtiva('checklists')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                abaAtiva === 'checklists'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ListChecks className="w-4 h-4" /> Checklists
            </button>
          </nav>

          <button
            onClick={signOut}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 px-3 py-2 rounded-xl"
          >
            <LogOut className="w-4 h-4" /> Sair
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {abaAtiva === 'relatorios' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                <p className="text-xs font-bold text-slate-400 uppercase">Total de OS</p>
                <p className="text-3xl font-extrabold text-slate-900 mt-1">{ordens.length}</p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                <p className="text-xs font-bold text-slate-400 uppercase">Concluídas</p>
                <p className="text-3xl font-extrabold text-emerald-600 mt-1">
                  {ordens.filter((o) => o.status === 'concluido').length}
                </p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-red-200 shadow-sm">
                <p className="text-xs font-bold text-red-500 uppercase flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Pendentes / Retorno
                </p>
                <p className="text-3xl font-extrabold text-red-600 mt-1">{totalPendentes}</p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                <p className="text-xs font-bold text-slate-400 uppercase">Lojas Atendidas</p>
                <p className="text-3xl font-extrabold text-blue-600 mt-1">{lojas.length}</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  placeholder="Buscar por loja, nº da OS ou palavra-chave..."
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
                      <th className="py-3.5 px-4">OS</th>
                      <th className="py-3.5 px-4">Data / Duração</th>
                      <th className="py-3.5 px-4">Loja</th>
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
                      ordensFiltradas.map((os) => (
                        <tr key={os.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3.5 px-4 font-bold text-slate-900">
                            #{String(os.numero_os).padStart(4, '0')}
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="text-xs font-medium text-slate-800">
                              {formatarDataHora(os.criado_em)}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Duração: {calcularDuracao(os.inicio_em, os.fim_em)}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-slate-800">
                            {os.lojas?.nome}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">{os.perfis?.nome}</td>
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
                            <button
                              onClick={() => setOsSelecionada(os)}
                              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:bg-blue-50 px-3 py-1.5 rounded-lg transition"
                            >
                              <Eye className="w-4 h-4" /> Ver OS / PDF
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {abaAtiva === 'lojas' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-extrabold text-slate-900">Unidades Cadastradas ({lojas.length})</h2>
              <div className="divide-y max-h-[65vh] overflow-y-auto">
                {lojas.map((loja) => {
                  const totalVisitas = ordens.filter((o) => o.loja_id === loja.id).length;
                  return (
                    <button
                      key={loja.id}
                      onClick={() => setLojaProntuario(loja)}
                      className={`w-full text-left py-3 px-3 rounded-xl transition flex items-center justify-between ${
                        lojaProntuario?.id === loja.id ? 'bg-blue-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-sm text-slate-900">{loja.nome}</p>
                        <p className="text-xs text-slate-500">{loja.endereco}</p>
                      </div>
                      <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
                        {totalVisitas} OS
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6">
              {!lojaProntuario ? (
                <div className="h-64 flex items-center justify-center text-sm text-slate-400">
                  Selecione uma loja ao lado para visualizar o histórico completo de atendimentos.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="border-b pb-4">
                    <h3 className="text-xl font-extrabold text-slate-900">{lojaProntuario.nome}</h3>
                    <p className="text-xs text-slate-500">{lojaProntuario.endereco}</p>
                  </div>

                  <div className="space-y-3">
                    {ordens
                      .filter((o) => o.loja_id === lojaProntuario.id)
                      .map((os) => (
                        <div
                          key={os.id}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-4"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm">
                                OS #{String(os.numero_os).padStart(4, '0')}
                              </span>
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                                  SERVICO_LABELS[os.tipo_servico].badgeClass
                                }`}
                              >
                                {SERVICO_LABELS[os.tipo_servico].label}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                              {os.relatorio_texto}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-1">
                              {formatarDataHora(os.criado_em)} • Técnico: {os.perfis?.nome}
                            </p>
                          </div>
                          <button
                            onClick={() => setOsSelecionada(os)}
                            className="text-xs font-bold text-blue-600 bg-white border px-3 py-1.5 rounded-lg shrink-0"
                          >
                            Abrir OS
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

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
      </main>

      {osSelecionada && (
        <ModalComprovanteOS os={osSelecionada} onClose={() => setOsSelecionada(null)} />
      )}
    </div>
  );
};
