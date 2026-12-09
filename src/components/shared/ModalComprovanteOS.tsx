import React, { useRef, useState } from 'react';
import {
  X,
  FileDown,
  MessageCircle,
  CheckCircle2,
  Clock,
  CheckSquare,
  Square,
  Package,
  Camera,
  Building2,
  UserCheck,
  Printer,
} from 'lucide-react';
import { OrdemServico, OSFoto, Loja } from '../../types/database';
import { SERVICO_LABELS, formatarDataHora, calcularDuracao } from '../../lib/utils';

type LojaComExtras = Loja & {
  cnpj_cpf?: string | null;
  telefone?: string | null;
  contato_local?: string | null;
};

export interface OrdemServicoComprovante extends OrdemServico {
  codigo_os?: string | null;
  os_fotos?: OSFoto[];
  lojas?: LojaComExtras;
  loja_setores?: { nome: string } | null;
  loja_aparelhos?: { nome: string; marca_modelo?: string | null; quantidade?: number } | null;
}

interface ModalComprovanteOSProps {
  os: OrdemServicoComprovante;
  onClose: () => void;
}

export const ModalComprovanteOS: React.FC<ModalComprovanteOSProps> = ({ os, onClose }) => {
  const areaImpressaoRef = useRef<HTMLDivElement>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);

  const codigoExibido = os.codigo_os || `OS-${String(os.numero_os).padStart(4, '0')}`;
  const duracaoFormatada = calcularDuracao(os.inicio_em, os.fim_em);
  const fotosAntes = (os.os_fotos || []).filter((f) => f.tipo === 'antes');
  const fotosDepois = (os.os_fotos || []).filter((f) => f.tipo === 'depois');

  // Exportar / Imprimir PDF limpo da Ordem de Serviço
  const handleExportarPDF = () => {
    setGerandoPdf(true);
    const tituloOriginal = document.title;
    document.title = `${codigoExibido} - ${os.lojas?.nome || 'Comprovante'}`;

    setTimeout(() => {
      window.print();
      document.title = tituloOriginal;
      setGerandoPdf(false);
    }, 150);
  };

  // Compartilhar no WhatsApp com a mensagem "*ORDEM DE SERVIÇO*"
  const handleEnviarWhatsAppCliente = () => {
    const mensagemWhatsApp = '*ORDEM DE SERVIÇO*';

    const telefoneLimpo = (os.lojas?.telefone || os.lojas?.contato_local || '').replace(/\D/g, '');
    const numeroWhatsApp =
      telefoneLimpo.length >= 10
        ? telefoneLimpo.startsWith('55')
          ? telefoneLimpo
          : `55${telefoneLimpo}`
        : '';

    const urlWhatsApp = numeroWhatsApp
      ? `https://wa.me/${numeroWhatsApp}?text=${encodeURIComponent(mensagemWhatsApp)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(mensagemWhatsApp)}`;

    window.open(urlWhatsApp, '_blank', 'noopener,noreferrer');
  };

  return (
    <>
      {/* Estilo exclusivo para impressão / Exportação em PDF */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #area-impressao-os,
          #area-impressao-os * {
            visibility: visible !important;
          }
          #area-impressao-os {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: #ffffff !important;
            padding: 16px !important;
            box-shadow: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
        <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
          {/* Barra superior de ações (não sai no PDF) */}
          <div className="no-print bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-blue-400 font-bold">
                Comprovante Oficial de Atendimento
              </span>
              <h2 className="text-base font-extrabold">{codigoExibido}</h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportarPDF}
                disabled={gerandoPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition shadow"
              >
                <FileDown className="w-4 h-4" />
                {gerandoPdf ? 'Preparando PDF...' : 'Exportar PDF'}
              </button>

              <button
                type="button"
                onClick={handleEnviarWhatsAppCliente}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition shadow"
              >
                <MessageCircle className="w-4 h-4" />
                Enviar no WhatsApp
              </button>

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Aviso rápido para envio do PDF junto no WhatsApp */}
          <div className="no-print bg-emerald-50 border-b border-emerald-200 px-5 py-2 text-[11px] text-emerald-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Dica:</strong> Clique em <strong>Exportar PDF</strong> (Salvar como PDF) e
              depois em <strong>Enviar no WhatsApp</strong> para anexar o arquivo junto com a
              mensagem <strong>*ORDEM DE SERVIÇO*</strong>.
            </span>
            <button
              type="button"
              onClick={handleExportarPDF}
              className="inline-flex items-center gap-1 font-extrabold text-emerald-700 underline"
            >
              <Printer className="w-3.5 h-3.5" /> Baixar PDF agora
            </button>
          </div>

          {/* Documento formatado para visualização e PDF */}
          <div
            id="area-impressao-os"
            ref={areaImpressaoRef}
            className="p-6 space-y-5 overflow-y-auto flex-1 text-slate-800 bg-white"
          >
            {/* Cabeçalho da OS */}
            <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-black tracking-tight text-slate-900">
                  ORDEM DE SERVIÇO
                </h1>
                <p className="text-xs text-slate-500">
                  Relatório Técnico de Atendimento em Campo
                </p>
              </div>
              <div className="sm:text-right">
                <span className="inline-block px-3 py-1 rounded-lg bg-slate-900 text-white font-black text-sm">
                  {codigoExibido}
                </span>
                <p className="text-xs text-slate-500 mt-1">
                  Emissão: {formatarDataHora(os.criado_em)}
                </p>
              </div>
            </div>

            {/* Dados do Cliente e Atendimento */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
              <div className="space-y-1">
                <p className="font-extrabold uppercase text-slate-500 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" /> Dados do Cliente
                </p>
                <p className="font-bold text-sm text-slate-900">{os.lojas?.nome}</p>
                {os.lojas?.cnpj_cpf && (
                  <p className="text-slate-600">CNPJ/CPF: {os.lojas.cnpj_cpf}</p>
                )}
                <p className="text-slate-600">{os.lojas?.endereco}</p>
                {os.lojas?.telefone && <p className="text-slate-600">Tel.: {os.lojas.telefone}</p>}
              </div>

              <div className="space-y-1">
                <p className="font-extrabold uppercase text-slate-500">Detalhes Técnicos</p>
                <p>
                  <strong>Técnico:</strong> {os.perfis?.nome || 'Não informado'}
                </p>
                <p>
                  <strong>Tipo de Serviço:</strong> {SERVICO_LABELS[os.tipo_servico].label}
                </p>
                {os.loja_setores?.nome && (
                  <p>
                    <strong>Setor:</strong> {os.loja_setores.nome}
                  </p>
                )}
                {os.loja_aparelhos?.nome && (
                  <p>
                    <strong>Equipamento:</strong> ({os.loja_aparelhos.quantidade || 1}x){' '}
                    {os.loja_aparelhos.nome}
                    {os.loja_aparelhos.marca_modelo ? ` — ${os.loja_aparelhos.marca_modelo}` : ''}
                  </p>
                )}
                <p>
                  <strong>Início:</strong> {formatarDataHora(os.inicio_em)} •{' '}
                  <strong>Duração:</strong> {duracaoFormatada}
                </p>
              </div>
            </div>

            {/* Status */}
            <div
              className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                os.status === 'concluido'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span className="font-extrabold flex items-center gap-1.5">
                {os.status === 'concluido' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" /> STATUS: CONCLUÍDO
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4 text-red-600" /> STATUS: PENDENTE / RETORNO
                  </>
                )}
              </span>
              {os.status === 'pendente' && os.motivo_pendencia && (
                <span>Motivo: {os.motivo_pendencia}</span>
              )}
            </div>

            {/* Checklist */}
            {Array.isArray(os.checklist_itens) && os.checklist_itens.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Checklist de Verificação
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {os.checklist_itens.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 text-xs"
                    >
                      {item.concluido ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>{item.descricao}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Relatório Técnico */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Relatório Técnico Descritivo
              </h3>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs leading-relaxed whitespace-pre-wrap">
                {os.relatorio_texto}
              </div>
            </div>

            {/* Peças Utilizadas */}
            {Array.isArray(os.pecas_usadas) && os.pecas_usadas.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                  <Package className="w-3.5 h-3.5 text-amber-600" /> Peças e Materiais Utilizados
                </h3>
                <div className="border rounded-xl overflow-hidden text-xs">
                  {os.pecas_usadas.map((p, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between px-3.5 py-2 border-b last:border-b-0 bg-white"
                    >
                      <span className="font-medium">{p.nome}</span>
                      <span className="font-extrabold">Qtd: {p.quantidade}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Evidências Fotográficas */}
            {(fotosAntes.length > 0 || fotosDepois.length > 0) && (
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                  <Camera className="w-3.5 h-3.5 text-purple-600" /> Registro Fotográfico
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[...fotosAntes, ...fotosDepois].map((foto) => (
                    <div
                      key={foto.id}
                      className="border rounded-xl overflow-hidden bg-slate-50 text-center"
                    >
                      <img
                        src={foto.url_publica}
                        alt={foto.tipo}
                        className="w-full h-32 object-cover"
                      />
                      <span className="block py-1 text-[10px] font-extrabold uppercase text-slate-600">
                        {foto.tipo === 'antes' ? 'Antes do Serviço' : 'Depois do Serviço'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Assinatura e Validação */}
            <div className="pt-3 border-t border-slate-300 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center text-xs">
              <div className="space-y-1">
                <p className="font-extrabold uppercase text-slate-500 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" /> Validação do Cliente
                </p>
                <p>
                  <strong>Recebido por:</strong> {os.assinante_nome}
                </p>
                <p>
                  <strong>Cargo / Documento:</strong> {os.assinante_doc}
                </p>
              </div>

              <div className="text-center">
                {os.assinatura_url ? (
                  <div className="inline-block border border-slate-300 rounded-xl p-2 bg-slate-50">
                    <img
                      src={os.assinatura_url}
                      alt="Assinatura do responsável"
                      className="h-16 mx-auto"
                    />
                    <p className="text-[10px] text-slate-500 border-t border-slate-300 mt-1 pt-1">
                      Assinatura Digital do Responsável
                    </p>
                  </div>
                ) : (
                  <p className="text-slate-400 italic">Assinatura não capturada</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};