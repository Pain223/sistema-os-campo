import React from 'react';
import { X, Printer, MessageCircle, CheckCircle2, Clock, Store, User, Package, Camera } from 'lucide-react';
import { OrdemServico } from '../../types/database';
import { SERVICO_LABELS, formatarDataHora, calcularDuracao } from '../../lib/utils';

interface ModalComprovanteOSProps {
  os: OrdemServico;
  onClose: () => void;
}

export const ModalComprovanteOS: React.FC<ModalComprovanteOSProps> = ({ os, onClose }) => {
  const servicoInfo = SERVICO_LABELS[os.tipo_servico];
  const fotosAntes = os.os_fotos?.filter((f) => f.tipo === 'antes') || [];
  const fotosDepois = os.os_fotos?.filter((f) => f.tipo === 'depois') || [];

  const enviarWhatsApp = () => {
    const checklistTexto = os.checklist_itens
      .filter((i) => i.concluido)
      .map((i) => `✅ ${i.descricao}`)
      .join('%0A');

    const pecasTexto =
      os.pecas_usadas.length > 0
        ? os.pecas_usadas.map((p) => `• ${p.quantidade}x ${p.nome}`).join('%0A')
        : 'Nenhum material utilizado';

    const msg = `*ORDEM DE SERVIÇO #${String(os.numero_os).padStart(4, '0')}*%0A` +
      `*Loja:* ${os.lojas?.nome || 'N/A'}%0A` +
      `*Serviço:* ${servicoInfo.label}%0A` +
      `*Status:* ${os.status === 'concluido' ? 'Concluído' : 'Pendente / Retorno'}%0A` +
      `*Técnico:* ${os.perfis?.nome || 'Técnico'}%0A` +
      `*Duração:* ${calcularDuracao(os.inicio_em, os.fim_em)}%0A%0A` +
      `*Checklist Executado:*%0A${checklistTexto}%0A%0A` +
      `*Relatório:*%0A${encodeURIComponent(os.relatorio_texto)}%0A%0A` +
      `*Materiais:*%0A${pecasTexto}%0A%0A` +
      `*Recebido por:* ${os.assinante_nome} (${os.assinante_doc})`;

    window.open(`https://wa.me/?text=${msg}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white print:hidden">
          <div className="flex items-center gap-3">
            <span className="font-bold text-lg">
              OS #{String(os.numero_os).padStart(4, '0')}
            </span>
            <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${servicoInfo.badgeClass}`}>
              {servicoInfo.label}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={enviarWhatsApp}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-2 rounded-lg transition"
            >
              <MessageCircle className="w-4 h-4" /> WhatsApp
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold px-3 py-2 rounded-lg transition"
            >
              <Printer className="w-4 h-4" /> Imprimir / PDF
            </button>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto print:max-h-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-4 gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">RELATÓRIO DE ATENDIMENTO TÉCNICO</h2>
              <p className="text-xs text-slate-500">Comprovante Digital de Execução de Serviço</p>
            </div>
            <div className="text-left sm:text-right">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                  os.status === 'concluido'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-red-100 text-red-800'
                }`}
              >
                {os.status === 'concluido' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> CONCLUÍDO
                  </>
                ) : (
                  <>
                    <Clock className="w-3.5 h-3.5" /> PENDENTE / RETORNO
                  </>
                )}
              </span>
              <p className="text-xs text-slate-500 mt-1">
                Duração: <strong>{calcularDuracao(os.inicio_em, os.fim_em)}</strong>
              </p>
            </div>
          </div>

          {os.status === 'pendente' && os.motivo_pendencia && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-xs text-red-800">
              <strong>Motivo da Pendência / Retorno:</strong> {os.motivo_pendencia}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-sm">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase">
                <Store className="w-3.5 h-3.5" /> Unidade / Loja
              </div>
              <p className="font-bold text-slate-900">{os.lojas?.nome}</p>
              <p className="text-xs text-slate-600">{os.lojas?.endereco}</p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase">
                <User className="w-3.5 h-3.5" /> Técnico & Horários
              </div>
              <p className="font-bold text-slate-900">{os.perfis?.nome}</p>
              <p className="text-xs text-slate-600">
                Início: {formatarDataHora(os.inicio_em)} • Fim: {formatarDataHora(os.fim_em)}
              </p>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Checklist de Atividades Realizadas
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {os.checklist_itens.map((item, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2 text-xs p-2.5 rounded-lg border ${
                    item.concluido
                      ? 'bg-emerald-50/60 border-emerald-200 text-slate-800'
                      : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                  }`}
                >
                  <span className="font-bold">{item.concluido ? '✓' : '○'}</span>
                  <span>{item.descricao}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Descrição Técnica do Atendimento
            </h3>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800 whitespace-pre-line">
              {os.relatorio_texto}
            </div>
          </div>

          {os.pecas_usadas && os.pecas_usadas.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" /> Peças e Materiais Utilizados
              </h3>
              <div className="flex flex-wrap gap-2">
                {os.pecas_usadas.map((peca, i) => (
                  <span
                    key={i}
                    className="text-xs bg-slate-100 border border-slate-300 text-slate-800 px-3 py-1 rounded-full font-medium"
                  >
                    {peca.quantidade}x {peca.nome}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(fotosAntes.length > 0 || fotosDepois.length > 0) && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5" /> Evidências Fotográficas
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-semibold text-slate-600 mb-1.5">Antes do Serviço</p>
                  <div className="grid grid-cols-2 gap-2">
                    {fotosAntes.map((f) => (
                      <img
                        key={f.id}
                        src={f.url_publica}
                        alt="Antes"
                        className="w-full h-24 object-cover rounded-lg border"
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-600 mb-1.5">Depois do Serviço</p>
                  <div className="grid grid-cols-2 gap-2">
                    {fotosDepois.map((f) => (
                      <img
                        key={f.id}
                        src={f.url_publica}
                        alt="Depois"
                        className="w-full h-24 object-cover rounded-lg border"
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="border-t pt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400 uppercase font-bold">Assinatura do Responsável na Loja</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5">{os.assinante_nome}</p>
              <p className="text-xs text-slate-500">Cargo / Documento: {os.assinante_doc}</p>
            </div>
            {os.assinatura_url && (
              <div className="border rounded-xl p-2 bg-slate-50">
                <img src={os.assinatura_url} alt="Assinatura" className="h-20 object-contain" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
