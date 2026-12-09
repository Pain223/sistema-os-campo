import React, { useEffect, useRef, useState } from 'react';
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
  Share2,
} from 'lucide-react';
// @ts-ignore
import html2pdf from 'html2pdf.js';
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

// Converte qualquer URL externa (Supabase Storage) para DataURL Base64 local, evitando bloqueio CORS no PDF
async function urlParaBase64(url: string): Promise<string> {
  if (!url || url.startsWith('data:')) return url;
  try {
    const response = await fetch(url, { mode: 'cors', cache: 'no-store' });
    if (!response.ok) return url;
    const blob = await response.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve((reader.result as string) || url);
      reader.onerror = () => resolve(url);
      reader.readAsDataURL(blob);
    });
  } catch {
    return url;
  }
}

export const ModalComprovanteOS: React.FC<ModalComprovanteOSProps> = ({ os, onClose }) => {
  const areaImpressaoRef = useRef<HTMLDivElement>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);

  // Estados locais com imagens em Base64 garantidas para o PDF
  const [assinaturaBase64, setAssinaturaBase64] = useState<string | null>(
    os.assinatura_url || null
  );
  const [fotosBase64, setFotosBase64] = useState<Record<string, string>>({});

  const codigoExibido = os.codigo_os || `OS-${String(os.numero_os).padStart(4, '0')}`;
  const duracaoFormatada = calcularDuracao(os.inicio_em, os.fim_em);
  const fotosAntes = (os.os_fotos || []).filter((f) => f.tipo === 'antes');
  const fotosDepois = (os.os_fotos || []).filter((f) => f.tipo === 'depois');

  // Pré-carrega assinatura e fotos em Base64 assim que o modal abre
  useEffect(() => {
    let ativo = true;

    const carregarImagensLocais = async () => {
      if (os.assinatura_url) {
        const b64Assinatura = await urlParaBase64(os.assinatura_url);
        if (ativo) setAssinaturaBase64(b64Assinatura);
      }

      if (os.os_fotos && os.os_fotos.length > 0) {
        const mapa: Record<string, string> = {};
        await Promise.all(
          os.os_fotos.map(async (f) => {
            mapa[f.id] = await urlParaBase64(f.url_publica);
          })
        );
        if (ativo) setFotosBase64(mapa);
      }
    };

    carregarImagensLocais();
    return () => {
      ativo = false;
    };
  }, [os.assinatura_url, os.os_fotos]);

  // Monta a mensagem completa para o WhatsApp começando com *ORDEM DE SERVIÇO*
  const montarMensagemWhatsApp = () => {
    const linhas: string[] = [
      '*ORDEM DE SERVIÇO*',
      '',
      `*Número:* ${codigoExibido}`,
      `*Cliente:* ${os.lojas?.nome || 'Não informado'}`,
      `*Data:* ${formatarDataHora(os.criado_em)}`,
      `*Serviço:* ${SERVICO_LABELS[os.tipo_servico].label}`,
      `*Status:* ${os.status === 'concluido' ? 'Concluído ✅' : 'Pendente / Retorno ⚠️'}`,
    ];

    if (os.loja_setores?.nome) {
      linhas.push(`*Setor:* ${os.loja_setores.nome}`);
    }

    if (os.loja_aparelhos?.nome) {
      const modelo = os.loja_aparelhos.marca_modelo ? ` (${os.loja_aparelhos.marca_modelo})` : '';
      linhas.push(
        `*Equipamento:* ${os.loja_aparelhos.quantidade || 1}x ${os.loja_aparelhos.nome}${modelo}`
      );
    }

    linhas.push('', '*Relatório Técnico:*', os.relatorio_texto);

    if (Array.isArray(os.pecas_usadas) && os.pecas_usadas.length > 0) {
      linhas.push('', '*Peças / Materiais Utilizados:*');
      os.pecas_usadas.forEach((p) => {
        linhas.push(`• ${p.quantidade}x ${p.nome}`);
      });
    }

    if (os.status === 'pendente' && os.motivo_pendencia) {
      linhas.push('', `*Motivo da Pendência:* ${os.motivo_pendencia}`);
    }

    linhas.push(
      '',
      `*Técnico:* ${os.perfis?.nome || 'Equipe Técnica'}`,
      `*Recebido por:* ${os.assinante_nome} (${os.assinante_doc})`
    );

    return linhas.join('\n');
  };

  // Abre o WhatsApp IMEDIATAMENTE no clique
  const handleAbrirWhatsAppDireto = () => {
    const mensagem = montarMensagemWhatsApp();
    const telefoneLimpo = (os.lojas?.telefone || os.lojas?.contato_local || '').replace(/\D/g, '');
    const numeroWhatsApp =
      telefoneLimpo.length >= 10
        ? telefoneLimpo.startsWith('55')
          ? telefoneLimpo
          : `55${telefoneLimpo}`
        : '';

    const urlWhatsApp = numeroWhatsApp
      ? `https://wa.me/${numeroWhatsApp}?text=${encodeURIComponent(mensagem)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(mensagem)}`;

    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = urlWhatsApp;
    } else {
      window.open(urlWhatsApp, '_blank', 'noopener,noreferrer');
    }
  };

  // Gera o arquivo .PDF com a assinatura garantida e compartilha/baixa
  const handlePdfOuCompartilharArquivo = async (compartilharNoCelular: boolean) => {
    if (!areaImpressaoRef.current) return;
    setGerandoPdf(true);

    try {
      // Garante que a assinatura já esteja convertida em Base64 antes de capturar o PDF
      if (os.assinatura_url && (!assinaturaBase64 || !assinaturaBase64.startsWith('data:'))) {
        const b64 = await urlParaBase64(os.assinatura_url);
        setAssinaturaBase64(b64);
        await new Promise((r) => setTimeout(r, 120));
      }

      const nomeArquivo = `${codigoExibido}_${(os.lojas?.nome || 'Cliente')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30)}.pdf`;

      const opcoes = {
        margin: 8,
        filename: nomeArquivo,
        image: { type: 'jpeg' as const, quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm' as const, format: 'a4' as const, orientation: 'portrait' as const },
      };

      const worker = html2pdf().set(opcoes).from(areaImpressaoRef.current);
      const pdfBlob: Blob = await worker.outputPdf('blob');
      const arquivoPdf = new File([pdfBlob], nomeArquivo, { type: 'application/pdf' });

      if (
        compartilharNoCelular &&
        navigator.canShare &&
        navigator.canShare({ files: [arquivoPdf] })
      ) {
        await navigator.share({
          files: [arquivoPdf],
          title: `ORDEM DE SERVIÇO - ${codigoExibido}`,
        });
        return;
      }

      const url = URL.createObjectURL(arquivoPdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = arquivoPdf.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      alert('Não foi possível gerar o PDF automático neste navegador. Use a opção Imprimir.');
      window.print();
    } finally {
      setGerandoPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Barra superior de ações */}
        <div className="bg-slate-900 text-white px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-blue-400 font-bold">
              Comprovante Oficial de Atendimento
            </span>
            <h2 className="text-base font-extrabold">{codigoExibido}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAbrirWhatsAppDireto}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition shadow"
            >
              <MessageCircle className="w-4 h-4" />
              Enviar Mensagem
            </button>

            <button
              type="button"
              onClick={() => handlePdfOuCompartilharArquivo(true)}
              disabled={gerandoPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold transition shadow"
            >
              <Share2 className="w-4 h-4" />
              {gerandoPdf ? 'Gerando PDF...' : 'Enviar PDF'}
            </button>

            <button
              type="button"
              onClick={() => handlePdfOuCompartilharArquivo(false)}
              disabled={gerandoPdf}
              title="Baixar arquivo PDF"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-60 text-white text-xs font-bold transition"
            >
              <FileDown className="w-4 h-4" />
              <span className="hidden sm:inline">Baixar PDF</span>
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

        {/* Documento formatado para visualização e geração do PDF */}
        <div className="overflow-y-auto flex-1 bg-white">
          <div ref={areaImpressaoRef} className="p-6 space-y-5 text-slate-800 bg-white">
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
                        src={fotosBase64[foto.id] || foto.url_publica}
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
                {assinaturaBase64 ? (
                  <div className="inline-block border border-slate-300 rounded-xl p-2 bg-slate-50">
                    <img
                      src={assinaturaBase64}
                      alt="Assinatura do responsável"
                      className="h-16 mx-auto object-contain"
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
    </div>
  );
};