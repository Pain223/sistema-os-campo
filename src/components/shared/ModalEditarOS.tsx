import React, { useEffect, useState } from 'react';
import {
  X,
  Save,
  CheckSquare,
  Square,
  Plus,
  Trash2,
  Camera,
  CheckCircle2,
  Clock,
  Package,
  Hash,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  OrdemServico,
  Loja,
  TipoServico,
  ChecklistItemMarcado,
  PecaUtilizada,
  StatusOS,
  OSFoto,
} from '../../types/database';
import { SERVICO_LABELS, dataUrlToBlob } from '../../lib/utils';
import { registrarLog } from '../../lib/auditoria';
import { SignaturePad } from './SignaturePad';

export interface OrdemServicoEditavel extends OrdemServico {
  codigo_os?: string | null;
  setor_id?: string | null;
  aparelho_id?: string | null;
  os_fotos?: OSFoto[];
}

interface LojaSetor {
  id: string;
  loja_id: string;
  nome: string;
}

interface LojaAparelho {
  id: string;
  loja_id: string;
  setor_id?: string | null;
  nome: string;
  marca_modelo?: string | null;
  quantidade?: number;
}

interface ModalEditarOSProps {
  os: OrdemServicoEditavel;
  onClose: () => void;
  onSalvo: () => void;
}

export const ModalEditarOS: React.FC<ModalEditarOSProps> = ({ os, onClose, onSalvo }) => {
  const [lojas, setLojas] = useState<Loja[]>([]);
  const [setores, setSetores] = useState<LojaSetor[]>([]);
  const [aparelhos, setAparelhos] = useState<LojaAparelho[]>([]);

  const codigoInicial = os.codigo_os || `OS-${String(os.numero_os).padStart(4, '0')}`;
  const [codigoOS, setCodigoOS] = useState<string>(codigoInicial);
  const [numeroOS, setNumeroOS] = useState<string>(String(os.numero_os || 1));

  const [lojaId, setLojaId] = useState<string>(os.loja_id);
  const [setorId, setSetorId] = useState<string>(os.setor_id || '');
  const [aparelhoId, setAparelhoId] = useState<string>(os.aparelho_id || '');
  const [tipoServico, setTipoServico] = useState<TipoServico>(os.tipo_servico);
  const [checklist, setChecklist] = useState<ChecklistItemMarcado[]>(
    Array.isArray(os.checklist_itens) ? os.checklist_itens : []
  );
  const [novoItemChecklist, setNovoItemChecklist] = useState('');
  const [relatorioTexto, setRelatorioTexto] = useState(os.relatorio_texto || '');
  const [pecas, setPecas] = useState<PecaUtilizada[]>(
    Array.isArray(os.pecas_usadas) ? os.pecas_usadas : []
  );
  const [novaPecaNome, setNovaPecaNome] = useState('');
  const [statusOS, setStatusOS] = useState<StatusOS>(os.status);
  const [motivoPendencia, setMotivoPendencia] = useState(os.motivo_pendencia || '');
  const [assinanteNome, setAssinanteNome] = useState(os.assinante_nome || '');
  const [assinanteDoc, setAssinanteDoc] = useState(os.assinante_doc || '');

  // Fotos existentes e novas fotos
  const [fotosExistentes, setFotosExistentes] = useState<OSFoto[]>(os.os_fotos || []);
  const [novasFotosAntes, setNovasFotosAntes] = useState<File[]>([]);
  const [novasFotosDepois, setNovasFotosDepois] = useState<File[]>([]);

  // Assinatura
  const [refazerAssinatura, setRefazerAssinatura] = useState(false);
  const [novaAssinaturaDataUrl, setNovaAssinaturaDataUrl] = useState<string | null>(null);

  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    const carregarAuxiliares = async () => {
      const [{ data: lojasData }, { data: setData }, { data: apData }] = await Promise.all([
        supabase.from('lojas').select('*').order('nome'),
        supabase.from('loja_setores').select('id, loja_id, nome').order('nome'),
        supabase
          .from('loja_aparelhos')
          .select('id, loja_id, setor_id, nome, marca_modelo, quantidade')
          .order('nome'),
      ]);
      if (lojasData) setLojas(lojasData);
      if (setData) setSetores(setData as LojaSetor[]);
      if (apData) setAparelhos(apData as LojaAparelho[]);
    };
    carregarAuxiliares();
  }, []);

  const handleNumeroChange = (valor: string) => {
    setNumeroOS(valor);
    const num = parseInt(valor, 10);
    if (!isNaN(num) && num > 0) {
      setCodigoOS(`OS-${String(num).padStart(4, '0')}`);
    }
  };

  const toggleChecklist = (idx: number) => {
    setChecklist((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, concluido: !item.concluido } : item))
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

  const removerItemChecklist = (idx: number) => {
    setChecklist((prev) => prev.filter((_, i) => i !== idx));
  };

  const adicionarPeca = () => {
    if (!novaPecaNome.trim()) return;
    setPecas((prev) => {
      const existe = prev.find((p) => p.nome.toLowerCase() === novaPecaNome.trim().toLowerCase());
      if (existe) {
        return prev.map((p) =>
          p.nome.toLowerCase() === novaPecaNome.trim().toLowerCase()
            ? { ...p, quantidade: p.quantidade + 1 }
            : p
        );
      }
      return [...prev, { nome: novaPecaNome.trim(), quantidade: 1 }];
    });
    setNovaPecaNome('');
  };

  const alterarQtdPeca = (idx: number, delta: number) => {
    setPecas((prev) =>
      prev
        .map((p, i) => (i === idx ? { ...p, quantidade: p.quantidade + delta } : p))
        .filter((p) => p.quantidade > 0)
    );
  };

  const removerFotoExistente = async (foto: OSFoto) => {
    const { error } = await supabase.from('os_fotos').delete().eq('id', foto.id);
    if (!error) {
      setFotosExistentes((prev) => prev.filter((f) => f.id !== foto.id));
    }
  };

  const handleExcluirOS = async () => {
    const confirmar = window.confirm(
      `Tem certeza que deseja EXCLUIR permanentemente a ${codigoOS}? Essa ação não pode ser desfeita.`
    );
    if (!confirmar) return;

    setExcluindo(true);
    try {
      await supabase.from('os_fotos').delete().eq('os_id', os.id);

      const { error } = await supabase.from('ordens_servico').delete().eq('id', os.id);
      if (error) throw error;

      const nomeLoja = lojas.find((l) => l.id === lojaId)?.nome || os.lojas?.nome || 'Loja';
      await registrarLog({
        evento: 'delete',
        modulo: 'os',
        descricao: `Excluiu a ${codigoOS} da loja "${nomeLoja}".`,
        detalhes: { os_id: os.id, codigo_os: codigoOS, loja_id: lojaId },
      });

      onSalvo();
      onClose();
    } catch (err) {
      console.error(err);
      alert('Não foi possível excluir a Ordem de Serviço. Verifique suas permissões no banco.');
    } finally {
      setExcluindo(false);
    }
  };

  const salvarAlteracoes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relatorioTexto.trim()) {
      alert('O relatório descritivo não pode ficar vazio.');
      return;
    }
    if (!codigoOS.trim()) {
      alert('Informe o número ou código da Ordem de Serviço.');
      return;
    }

    setSalvando(true);
    try {
      let assinaturaFinalUrl = os.assinatura_url;

      if (refazerAssinatura && novaAssinaturaDataUrl) {
        const blob = await dataUrlToBlob(novaAssinaturaDataUrl);
        const fileName = `assinaturas/${Date.now()}_edit_${os.id}.png`;
        const { error: upErr } = await supabase.storage
          .from('evidencias-os')
          .upload(fileName, blob, { contentType: 'image/png' });

        if (!upErr) {
          const { data: pubData } = supabase.storage
            .from('evidencias-os')
            .getPublicUrl(fileName);
          assinaturaFinalUrl = pubData.publicUrl;
        }
      }

      const numeroInt = parseInt(numeroOS, 10);

      const { error: updErr } = await supabase
        .from('ordens_servico')
        .update({
          numero_os: !isNaN(numeroInt) && numeroInt > 0 ? numeroInt : os.numero_os,
          codigo_os: codigoOS.trim(),
          loja_id: lojaId,
          setor_id: setorId || null,
          aparelho_id: aparelhoId || null,
          tipo_servico: tipoServico,
          status: statusOS,
          motivo_pendencia: statusOS === 'pendente' ? motivoPendencia.trim() || null : null,
          checklist_itens: checklist,
          relatorio_texto: relatorioTexto.trim(),
          pecas_usadas: pecas,
          assinante_nome: assinanteNome.trim(),
          assinante_doc: assinanteDoc.trim(),
          assinatura_url: assinaturaFinalUrl,
        })
        .eq('id', os.id);

      if (updErr) throw updErr;

      const uploadNovasFotos = async (arquivos: File[], tipo: 'antes' | 'depois') => {
        for (const file of arquivos) {
          const ext = file.name.split('.').pop() || 'jpg';
          const path = `fotos/${os.id}/${tipo}_${Date.now()}_${Math.random()
            .toString(36)
            .slice(2, 6)}.${ext}`;
          const { error: fotoUpErr } = await supabase.storage
            .from('evidencias-os')
            .upload(path, file);

          if (!fotoUpErr) {
            const { data: pubUrl } = supabase.storage.from('evidencias-os').getPublicUrl(path);
            await supabase.from('os_fotos').insert({
              os_id: os.id,
              tipo,
              url_publica: pubUrl.publicUrl,
            });
          }
        }
      };

      await uploadNovasFotos(novasFotosAntes, 'antes');
      await uploadNovasFotos(novasFotosDepois, 'depois');

      const nomeLoja = lojas.find((l) => l.id === lojaId)?.nome || os.lojas?.nome || 'Loja';
      await registrarLog({
        evento: 'update',
        modulo: 'os',
        descricao: `Editou a ${codigoOS} (${SERVICO_LABELS[tipoServico].label} • ${
          statusOS === 'concluido' ? 'Concluído' : 'Pendente'
        }) da loja "${nomeLoja}".`,
        detalhes: {
          os_id: os.id,
          codigo_os: codigoOS.trim(),
          loja_id: lojaId,
          status: statusOS,
        },
      });

      onSalvo();
      onClose();
    } catch (err) {
      console.error(err);
      alert(
        'Erro ao salvar as alterações da Ordem de Serviço. Verifique se esse número já não está em uso.'
      );
    } finally {
      setSalvando(false);
    }
  };

  const setoresDaLoja = setores.filter((s) => s.loja_id === lojaId);
  const aparelhosDaLoja = aparelhos.filter((a) => a.loja_id === lojaId);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Cabeçalho */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-blue-400 font-bold">
              Edição Completa de Ordem de Serviço
            </span>
            <h2 className="text-lg font-extrabold">Editar {codigoOS}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo com scroll */}
        <form onSubmit={salvarAlteracoes} className="p-5 space-y-5 overflow-y-auto flex-1">
          {/* 0. Número / Código da OS */}
          <div className="space-y-2.5 bg-blue-50/70 p-4 rounded-xl border border-blue-200">
            <h3 className="text-xs font-extrabold uppercase text-blue-900 flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-blue-600" /> Número e Código da Ordem de Serviço
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Número Sequencial
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={numeroOS}
                  onChange={(e) => handleNumeroChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Código Exibido na OS / PDF
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex.: OS-0001"
                  value={codigoOS}
                  onChange={(e) => setCodigoOS(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-extrabold text-blue-700 bg-white"
                />
              </div>
            </div>
          </div>

          {/* 1. Cliente / Setor / Equipamento */}
          <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <h3 className="text-xs font-extrabold uppercase text-slate-600">
              1. Cliente, Setor e Equipamento
            </h3>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Cliente / Loja
              </label>
              <select
                value={lojaId}
                onChange={(e) => {
                  setLojaId(e.target.value);
                  setSetorId('');
                  setAparelhoId('');
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {lojas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Setor</label>
                <select
                  value={setorId}
                  onChange={(e) => setSetorId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">Nenhum setor</option>
                  {setoresDaLoja.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  Equipamento
                </label>
                <select
                  value={aparelhoId}
                  onChange={(e) => setAparelhoId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">Nenhum equipamento</option>
                  {aparelhosDaLoja.map((a) => (
                    <option key={a.id} value={a.id}>
                      ({a.quantidade || 1}x) {a.nome}
                      {a.marca_modelo ? ` — ${a.marca_modelo}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 2. Tipo de Serviço */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase text-slate-600">2. Tipo de Serviço</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(SERVICO_LABELS) as TipoServico[]).map((tipo) => (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => setTipoServico(tipo)}
                  className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold transition ${
                    tipoServico === tipo
                      ? SERVICO_LABELS[tipo].borderClass
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {SERVICO_LABELS[tipo].label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Checklist */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase text-slate-600">3. Checklist</h3>
            <div className="space-y-1.5">
              {checklist.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => toggleChecklist(idx)}
                    className="flex items-center gap-2 flex-1 text-left font-medium"
                  >
                    {item.concluido ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span>{item.descricao}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removerItemChecklist(idx)}
                    className="text-slate-400 hover:text-red-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Adicionar novo item ao checklist..."
                value={novoItemChecklist}
                onChange={(e) => setNovoItemChecklist(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={adicionarItemChecklist}
                className="px-3 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Item
              </button>
            </div>
          </div>

          {/* 4. Relatório Técnico */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase text-slate-600">
              4. Relatório Descritivo
            </h3>
            <textarea
              rows={4}
              required
              value={relatorioTexto}
              onChange={(e) => setRelatorioTexto(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          {/* 5. Peças e Materiais */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1">
              <Package className="w-3.5 h-3.5 text-amber-600" /> 5. Peças e Insumos Utilizados
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Adicionar peça ou insumo..."
                value={novaPecaNome}
                onChange={(e) => setNovaPecaNome(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={adicionarPeca}
                className="px-3 py-2 bg-amber-600 text-white text-xs font-bold rounded-xl"
              >
                + Adicionar
              </button>
            </div>
            {pecas.length > 0 && (
              <div className="divide-y border rounded-xl overflow-hidden">
                {pecas.map((p, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-3 py-2 bg-slate-50 text-xs"
                  >
                    <span className="font-semibold text-slate-800">{p.nome}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => alterarQtdPeca(idx, -1)}
                        className="w-6 h-6 rounded bg-white border font-bold"
                      >
                        -
                      </button>
                      <span className="w-5 text-center font-bold">{p.quantidade}</span>
                      <button
                        type="button"
                        onClick={() => alterarQtdPeca(idx, 1)}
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

          {/* 6. Fotos (Remover antigas ou anexar novas) */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1">
              <Camera className="w-3.5 h-3.5 text-purple-600" /> 6. Evidências Fotográficas
            </h3>

            {fotosExistentes.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {fotosExistentes.map((f) => (
                  <div key={f.id} className="relative group rounded-xl overflow-hidden border">
                    <img
                      src={f.url_publica}
                      alt={f.tipo}
                      className="w-full h-20 object-cover"
                    />
                    <span className="absolute bottom-1 left-1 bg-slate-900/80 text-white text-[10px] px-1.5 py-0.5 rounded uppercase font-bold">
                      {f.tipo}
                    </span>
                    <button
                      type="button"
                      onClick={() => removerFotoExistente(f)}
                      title="Excluir foto"
                      className="absolute top-1 right-1 bg-red-600 text-white p-1 rounded-lg shadow"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <label className="border-2 border-dashed border-slate-300 rounded-xl p-3 text-center cursor-pointer hover:bg-slate-50 text-xs">
                <span className="font-bold text-slate-700 block">+ Novas Fotos ANTES</span>
                <span className="text-[11px] text-slate-400">
                  {novasFotosAntes.length > 0
                    ? `${novasFotosAntes.length} selecionada(s)`
                    : 'Clique para anexar'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => setNovasFotosAntes(Array.from(e.target.files || []))}
                  className="hidden"
                />
              </label>
              <label className="border-2 border-dashed border-slate-300 rounded-xl p-3 text-center cursor-pointer hover:bg-slate-50 text-xs">
                <span className="font-bold text-slate-700 block">+ Novas Fotos DEPOIS</span>
                <span className="text-[11px] text-slate-400">
                  {novasFotosDepois.length > 0
                    ? `${novasFotosDepois.length} selecionada(s)`
                    : 'Clique para anexar'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => setNovasFotosDepois(Array.from(e.target.files || []))}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* 7. Status e Pendência */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase text-slate-600">7. Status da OS</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setStatusOS('concluido')}
                className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 ${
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
                className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 ${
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
                placeholder="Motivo da pendência..."
                value={motivoPendencia}
                onChange={(e) => setMotivoPendencia(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-red-300 bg-red-50/40 text-xs"
              />
            )}
          </div>

          {/* 8. Assinante e Assinatura */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase text-slate-600">
              8. Responsável e Assinatura da Loja
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                placeholder="Nome de quem recebeu"
                value={assinanteNome}
                onChange={(e) => setAssinanteNome(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Cargo ou CPF / Matrícula"
                value={assinanteDoc}
                onChange={(e) => setAssinanteDoc(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            {os.assinatura_url && !refazerAssinatura && (
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <img
                  src={os.assinatura_url}
                  alt="Assinatura atual"
                  className="h-12 bg-white border rounded p-1"
                />
                <button
                  type="button"
                  onClick={() => setRefazerAssinatura(true)}
                  className="text-xs font-bold text-blue-600 hover:underline"
                >
                  Refazer Assinatura
                </button>
              </div>
            )}

            {(!os.assinatura_url || refazerAssinatura) && (
              <div className="space-y-1">
                <SignaturePad onChange={setNovaAssinaturaDataUrl} />
                {os.assinatura_url && (
                  <button
                    type="button"
                    onClick={() => {
                      setRefazerAssinatura(false);
                      setNovaAssinaturaDataUrl(null);
                    }}
                    className="text-[11px] text-slate-500 hover:underline"
                  >
                    Manter assinatura original
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Rodapé com botão Excluir OS, Cancelar e Salvar */}
          <div className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t">
            <button
              type="button"
              onClick={handleExcluirOS}
              disabled={excluindo || salvando}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-extrabold disabled:opacity-60 transition"
            >
              <Trash2 className="w-4 h-4" />
              {excluindo ? 'Excluindo...' : 'Excluir OS'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando || excluindo}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold shadow"
              >
                <Save className="w-4 h-4" />
                {salvando ? 'Salvando...' : 'Salvar Alterações na OS'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};