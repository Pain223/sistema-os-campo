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
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import {
  Loja,
  TipoServico,
  ChecklistTemplate,
  ChecklistItemMarcado,
  PecaUtilizada,
  StatusOS,
} from '../types/database';
import { SERVICO_LABELS, dataUrlToBlob } from '../lib/utils';
import { SignaturePad } from '../components/shared/SignaturePad';

const INSUMOS_RAPIDOS = [
  'Cabo de Rede (m)',
  'Conector RJ45',
  'Fonte 12V',
  'Fita Isolante',
  'Abraçadeira Nylon',
  'Cabo Elétrico (m)',
];

const FRASES_RAPIDAS = [
  'Equipamento testado e aprovado.',
  'Peça defeituosa substituída.',
  'Limpeza e organização concluídas.',
  'Validado junto ao gerente da loja.',
];

export const TecnicoDashboard: React.FC = () => {
  const { perfil, signOut } = useAuth();
  const [online, setOnline] = useState(navigator.onLine);

  const [lojas, setLojas] = useState<Loja[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);

  const [buscaLoja, setBuscaLoja] = useState('');
  const [lojaSelecionada, setLojaSelecionada] = useState<Loja | null>(null);
  const [mostraNovaLoja, setMostraNovaLoja] = useState(false);
  const [novaLojaNome, setNovaLojaNome] = useState('');
  const [novaLojaEndereco, setNovaLojaEndereco] = useState('');
  const [novaLojaContato, setNovaLojaContato] = useState('');
  const [removendoLojaId, setRemovendoLojaId] = useState<string | null>(null);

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
  const [sucessoMsg, setSucessoMsg] = useState(false);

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

  const carregarDadosIniciais = async () => {
    const [{ data: lojasData }, { data: templatesData }] = await Promise.all([
      supabase.from('lojas').select('*').order('nome'),
      supabase.from('checklist_templates').select('*').eq('ativo', true).order('ordem'),
    ]);
    if (lojasData) setLojas(lojasData);
    if (templatesData) setTemplates(templatesData);
  };

  useEffect(() => {
    carregarDadosIniciais();
  }, []);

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
    if (!lojaSelecionada) return;
    const rascunho = {
      lojaSelecionada,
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

  const selecionarLoja = (loja: Loja) => {
    setLojaSelecionada(loja);
    setInicioEm(new Date().toISOString());
    setMostraNovaLoja(false);
  };

  const criarNovaLoja = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novaLojaNome.trim() || !novaLojaEndereco.trim()) return;

    const { data, error } = await supabase
      .from('lojas')
      .insert({
        nome: novaLojaNome.trim(),
        endereco: novaLojaEndereco.trim(),
        contato_local: novaLojaContato.trim() || null,
        criado_por: perfil?.id,
      })
      .select()
      .single();

    if (!error && data) {
      setLojas((prev) => [...prev, data]);
      selecionarLoja(data);
      setNovaLojaNome('');
      setNovaLojaEndereco('');
      setNovaLojaContato('');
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
      alert(
        'Não foi possível remover esta loja. Verifique se ela já possui Ordens de Serviço vinculadas ou tente novamente.'
      );
      return;
    }

    setLojas((prev) => prev.filter((item) => item.id !== loja.id));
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

    setEnviando(true);
    try {
      let assinaturaUrl: string | null = null;

      if (assinaturaDataUrl) {
        const blob = await dataUrlToBlob(assinaturaDataUrl);
        const fileName = `assinaturas/${Date.now()}_${perfil.id}.png`;
        const { error: upErr } = await supabase.storage
          .from('evidencias-os')
          .upload(fileName, blob, { contentType: 'image/png' });

        if (!upErr) {
          const { data: pubData } = supabase.storage
            .from('evidencias-os')
            .getPublicUrl(fileName);
          assinaturaUrl = pubData.publicUrl;
        }
      }

      const { data: osCriada, error: osErr } = await supabase
        .from('ordens_servico')
        .insert({
          loja_id: lojaSelecionada.id,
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

      localStorage.removeItem('os_campo_rascunho');
      setLojaSelecionada(null);
      setRelatorioTexto('');
      setPecas([]);
      setFotosAntes([]);
      setFotosDepois([]);
      setAssinanteNome('');
      setAssinanteDoc('');
      setAssinaturaDataUrl(null);
      setMotivoPendencia('');
      setStatusOS('concluido');
      setSucessoMsg(true);
      setTimeout(() => setSucessoMsg(false), 5000);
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

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-2xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400">Técnico em Campo</p>
            <h1 className="font-bold text-base leading-tight">{perfil?.nome}</h1>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full font-semibold ${
                online ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {online ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {online ? 'Online' : 'Offline (Rascunho)'}
            </span>
            <button
              onClick={signOut}
              className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition"
              title="Sair"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-5 space-y-5">
        {sucessoMsg && (
          <div className="bg-emerald-600 text-white p-4 rounded-2xl shadow-lg flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <div>
              <p className="font-bold text-sm">Ordem de Serviço enviada com sucesso!</p>
              <p className="text-xs text-emerald-100">
                O relatório já está disponível no painel administrativo.
              </p>
            </div>
          </div>
        )}

        {!lojaSelecionada ? (
          <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
                <Store className="w-5 h-5 text-blue-600" /> Selecione a Loja
              </h2>
              <button
                type="button"
                onClick={() => setMostraNovaLoja(!mostraNovaLoja)}
                className="inline-flex items-center gap-1 text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 px-3 py-1.5 rounded-xl transition"
              >
                <Plus className="w-4 h-4" /> Nova Loja
              </button>
            </div>

            {mostraNovaLoja ? (
              <form onSubmit={criarNovaLoja} className="bg-slate-50 p-4 rounded-xl border space-y-3">
                <h3 className="text-xs font-bold uppercase text-slate-600">
                  Cadastrar Nova Unidade
                </h3>
                <input
                  type="text"
                  required
                  placeholder="Nome da Loja (ex.: Loja Centro - Filial 04)"
                  value={novaLojaNome}
                  onChange={(e) => setNovaLojaNome(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Endereço completo"
                  value={novaLojaEndereco}
                  onChange={(e) => setNovaLojaEndereco(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                />
                <input
                  type="text"
                  placeholder="Responsável / Telefone (opcional)"
                  value={novaLojaContato}
                  onChange={(e) => setNovaLojaContato(e.target.value)}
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
                    placeholder="Buscar loja por nome ou endereço..."
                    value={buscaLoja}
                    onChange={(e) => setBuscaLoja(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                  {lojasFiltradas.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 py-8">
                      Nenhuma loja encontrada. Clique em "+ Nova Loja" para cadastrar.
                    </p>
                  ) : (
                    lojasFiltradas.map((loja) => (
                      <div
                        key={loja.id}
                        onClick={() => selecionarLoja(loja)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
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
                            title="Remover loja"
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
        ) : (
          <form onSubmit={enviarRelatorio} className="space-y-5">
            <div className="bg-blue-600 text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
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
              <button
                type="button"
                onClick={() => setLojaSelecionada(null)}
                className="text-xs bg-blue-700 hover:bg-blue-800 px-3 py-1.5 rounded-xl font-semibold"
              >
                Trocar
              </button>
            </div>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                1. Tipo de Serviço Realizado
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
                2. Checklist de Execução ({SERVICO_LABELS[tipoServico].label})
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
                <FileText className="w-4 h-4 text-blue-600" /> 3. Relatório Detalhado do Técnico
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
                <Package className="w-4 h-4 text-amber-600" /> 4. Peças e Materiais Utilizados
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {INSUMOS_RAPIDOS.map((insumo) => (
                  <button
                    key={insumo}
                    type="button"
                    onClick={() => adicionarPeca(insumo)}
                    className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg font-medium"
                  >
                    + {insumo}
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
                <Camera className="w-4 h-4 text-purple-600" /> 5. Evidências Fotográficas (Antes e Depois)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="border-2 border-dashed border-slate-300 rounded-xl p-4 text-center cursor-pointer hover:bg-slate-50 transition">
                  <span className="block text-xs font-bold text-slate-700">Fotos do ANTES</span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    {fotosAntes.length > 0
                      ? `${fotosAntes.length} foto(s) selecionada(s)`
                      : 'Toque para anexar'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    capture="environment"
                    onChange={(e) => setFotosAntes(Array.from(e.target.files || []))}
                    className="hidden"
                  />
                </label>

                <label className="border-2 border-dashed border-slate-300 rounded-xl p-4 text-center cursor-pointer hover:bg-slate-50 transition">
                  <span className="block text-xs font-bold text-slate-700">Fotos do DEPOIS</span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    {fotosDepois.length > 0
                      ? `${fotosDepois.length} foto(s) selecionada(s)`
                      : 'Toque para anexar'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    capture="environment"
                    onChange={(e) => setFotosDepois(Array.from(e.target.files || []))}
                    className="hidden"
                  />
                </label>
              </div>
            </section>

            <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                6. Status da Ordem de Serviço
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
                7. Validação e Assinatura da Loja
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Nome completo de quem recebeu"
                  value={assinanteNome}
                  onChange={(e) => setAssinanteNome(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Cargo ou CPF / Matrícula"
                  value={assinanteDoc}
                  onChange={(e) => setAssinanteDoc(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <SignaturePad onChange={setAssinaturaDataUrl} />
            </section>

            <button
              type="submit"
              disabled={enviando}
              className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold rounded-2xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 text-base transition"
            >
              <Send className="w-5 h-5" />
              {enviando ? 'Enviando Ordem de Serviço...' : 'Finalizar e Enviar Relatório'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
};