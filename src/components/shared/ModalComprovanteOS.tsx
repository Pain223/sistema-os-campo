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
  Eye,
  Wrench,
} from 'lucide-react';
// @ts-ignore
import html2pdf from 'html2pdf.js';
import { OrdemServico, OSFoto, Loja } from '../../types/database';
import { SERVICO_LABELS, formatarDataHora, calcularDuracao } from '../../lib/utils';
import { supabase } from '../../lib/supabase';

type LojaComExtras = Loja & {
  cnpj_cpf?: string | null;
  telefone?: string | null;
  contato_local?: string | null;
};

export interface OrdemServicoComprovante extends OrdemServico {
  codigo_os?: string | null;
  assinatura_base64?: string | null;
  assinatura?: string | null;
  os_fotos?: OSFoto[];
  lojas?: LojaComExtras;
  loja_setores?: { nome: string } | null;
  loja_aparelhos?: { nome: string; marca_modelo?: string | null; quantidade?: number } | null;
}

interface ModalComprovanteOSProps {
  os: OrdemServicoComprovante;
  onClose: () => void;
  somenteVisualizacao?: boolean;
}

const ESTILO_SEM_CORTE: React.CSSProperties = {
  breakInside: 'avoid',
  pageBreakInside: 'avoid',
};

function obterOrigemAssinatura(os: OrdemServicoComprovante): string | null {
  const origem = os.assinatura_url || os.assinatura_base64 || os.assinatura || null;
  if (!origem || typeof origem !== 'string') return null;
  const limpa = origem.trim();
  return limpa.length > 0 ? limpa : null;
}

function extrairCaminhoEvidenciasOS(url: string): string | null {
  const match = url.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/evidencias-os\/([^?]+)/);
  if (match && match[1]) {
    return decodeURIComponent(match[1]);
  }
  const idxAssinaturas = url.indexOf('assinaturas/');
  if (idxAssinaturas !== -1) {
    return decodeURIComponent(url.slice(idxAssinaturas).split('?')[0]);
  }
  const idxFotos = url.indexOf('fotos/');
  if (idxFotos !== -1) {
    return decodeURIComponent(url.slice(idxFotos).split('?')[0]);
  }
  return null;
}

async function aguardarImagemPronta(imgEl: HTMLImageElement | null, timeoutMs = 3000): Promise<void> {
  if (!imgEl) return;
  if (imgEl.complete && imgEl.naturalWidth > 0) {
    if (typeof imgEl.decode === 'function') {
      try {
        await imgEl.decode();
        return;
      } catch {
        // segue com fallback
      }
    }
    return;
  }

  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => resolve(), timeoutMs);
    const limparEResolver = () => {
      window.clearTimeout(timer);
      resolve();
    };
    imgEl.addEventListener('load', limparEResolver, { once: true });
    imgEl.addEventListener('error', limparEResolver, { once: true });
  });
}

async function blobParaPngBase64ComFundoBranco(
  blob: Blob
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<{ dataUrl: string; width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 480;
        const h = img.naturalHeight || 180;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Sem contexto 2D'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: canvas.toDataURL('image/png'), width: w, height: h });
      };
      img.onerror = () => reject(new Error('Falha ao decodificar imagem'));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function carregarImagemComoBase64Seguro(
  url: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!url) return null;

  if (url.startsWith('data:image')) {
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve({
          dataUrl: url,
          width: img.naturalWidth || 480,
          height: img.naturalHeight || 180,
        });
      img.onerror = () => resolve({ dataUrl: url, width: 480, height: 180 });
      img.src = url;
    });
  }

  if (/^[A-Za-z0-9+/=]+$/.test(url.replace(/\s+/g, '')) && url.length > 100) {
    const dataUrl = `data:image/png;base64,${url.replace(/\s+/g, '')}`;
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve({
          dataUrl,
          width: img.naturalWidth || 480,
          height: img.naturalHeight || 180,
        });
      img.onerror = () => resolve({ dataUrl, width: 480, height: 180 });
      img.src = dataUrl;
    });
  }

  try {
    let blob: Blob | null = null;

    const caminho = extrairCaminhoEvidenciasOS(url);
    if (caminho) {
      const { data } = await supabase.storage.from('evidencias-os').download(caminho);
      if (data) blob = data;
    }

    if (!blob) {
      const resp = await fetch(url, { cache: 'no-store' });
      if (resp.ok) blob = await resp.blob();
    }

    if (blob) {
      return await blobParaPngBase64ComFundoBranco(blob);
    }

    return null;
  } catch {
    return null;
  }
}

export const ModalComprovanteOS: React.FC<ModalComprovanteOSProps> = ({
  os,
  onClose,
  somenteVisualizacao = false,
}) => {
  const areaImpressaoRef = useRef<HTMLDivElement>(null);
  const imgAssinaturaRef = useRef<HTMLImageElement>(null);
  const boxAssinaturaRef = useRef<HTMLDivElement>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);

  const origemAssinatura = obterOrigemAssinatura(os);
  const [assinaturaBase64, setAssinaturaBase64] = useState<string | null>(null);
  const [assinaturaDims, setAssinaturaDims] = useState<{ width: number; height: number } | null>(
    null
  );
  const [assinaturaCarregada, setAssinaturaCarregada] = useState(false);
  const [fotosBase64, setFotosBase64] = useState<Record<string, string>>({});

  const codigoExibido = os.codigo_os || `OS-${String(os.numero_os).padStart(4, '0')}`;
  const duracaoFormatada = calcularDuracao(os.inicio_em, os.fim_em);

  const fotosAntes = (os.os_fotos || []).filter((f) => f.tipo === 'antes');
  const fotosDepois = (os.os_fotos || []).filter((f) => f.tipo === 'depois');
  const fotosOrdenadas = [...fotosAntes, ...fotosDepois];

  useEffect(() => {
    let ativo = true;
    setAssinaturaCarregada(false);
    setAssinaturaBase64(null);
    setAssinaturaDims(null);

    const prepararImagens = async () => {
      if (origemAssinatura) {
        const resAssinatura = await carregarImagemComoBase64Seguro(origemAssinatura);
        if (ativo && resAssinatura) {
          setAssinaturaBase64(resAssinatura.dataUrl);
          setAssinaturaDims({ width: resAssinatura.width, height: resAssinatura.height });
        }
      }

      if (os.os_fotos && os.os_fotos.length > 0) {
        const mapa: Record<string, string> = {};
        await Promise.all(
          os.os_fotos.map(async (f) => {
            const resFoto = await carregarImagemComoBase64Seguro(f.url_publica);
            if (resFoto) mapa[f.id] = resFoto.dataUrl;
          })
        );
        if (ativo) setFotosBase64(mapa);
      }
    };

    prepararImagens();
    return () => {
      ativo = false;
    };
  }, [origemAssinatura, os.os_fotos]);

  const srcAssinaturaExibicao = assinaturaBase64 || origemAssinatura || undefined;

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

  const handleAbrirWhatsAppDireto = () => {
    if (somenteVisualizacao) return;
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

  const handlePdfOuCompartilharArquivo = async (compartilharNoCelular: boolean) => {
    if (somenteVisualizacao || !areaImpressaoRef.current) return;
    setGerandoPdf(true);

    const imgEl = imgAssinaturaRef.current;
    const prevVisibility = imgEl ? imgEl.style.visibility : '';

    try {
      let dadosAssinatura = assinaturaBase64
        ? {
            dataUrl: assinaturaBase64,
            width: assinaturaDims?.width || 480,
            height: assinaturaDims?.height || 180,
          }
        : null;

      if (origemAssinatura && (!dadosAssinatura || !dadosAssinatura.dataUrl.startsWith('data:'))) {
        const carregada = await carregarImagemComoBase64Seguro(origemAssinatura);
        if (carregada) {
          dadosAssinatura = carregada;
          setAssinaturaBase64(carregada.dataUrl);
          setAssinaturaDims({ width: carregada.width, height: carregada.height });
        }
      }

      if (os.os_fotos && os.os_fotos.length > 0) {
        const mapaAtualizado: Record<string, string> = { ...fotosBase64 };
        let alterouFoto = false;
        await Promise.all(
          os.os_fotos.map(async (f) => {
            if (!mapaAtualizado[f.id] || !mapaAtualizado[f.id].startsWith('data:')) {
              const resFoto = await carregarImagemComoBase64Seguro(f.url_publica);
              if (resFoto) {
                mapaAtualizado[f.id] = resFoto.dataUrl;
                alterouFoto = true;
              }
            }
          })
        );
        if (alterouFoto) {
          setFotosBase64(mapaAtualizado);
        }
      }

      // Calcula a posição da caixa de assinatura antes de ocultar o <img> para o html2canvas
      let alvoPdf: {
        pagina: number;
        xMm: number;
        yMm: number;
        boxWMm: number;
        boxHMm: number;
      } | null = null;

      const margemMm = 6;
      if (areaImpressaoRef.current && (imgEl || boxAssinaturaRef.current)) {
        const areaRect = areaImpressaoRef.current.getBoundingClientRect();
        const refRect = (imgEl || boxAssinaturaRef.current)!.getBoundingClientRect();

        if (areaRect.width > 0 && refRect.width > 0 && refRect.height > 0) {
          const pageWidthMm = 210;
          const pageHeightMm = 297;
          const printableWidthMm = pageWidthMm - margemMm * 2;
          const printableHeightMm = pageHeightMm - margemMm * 2;
          const pxToMm = printableWidthMm / areaRect.width;

          const relTopMm = (refRect.top - areaRect.top) * pxToMm;
          const relLeftMm = (refRect.left - areaRect.left) * pxToMm;
          const boxWMm = refRect.width * pxToMm;
          const boxHMm = refRect.height * pxToMm;

          const pagina = Math.max(1, Math.floor(relTopMm / printableHeightMm) + 1);
          const yNaPaginaMm = relTopMm - (pagina - 1) * printableHeightMm;

          alvoPdf = {
            pagina,
            xMm: margemMm + relLeftMm,
            yMm: margemMm + yNaPaginaMm,
            boxWMm,
            boxHMm,
          };
        }
      }

      // Oculta o <img> durante a captura do html2canvas para não gerar quadrado vazio nem sobreposição errada
      if (imgEl && dadosAssinatura?.dataUrl) {
        imgEl.style.visibility = 'hidden';
      }

      if (areaImpressaoRef.current) {
        const imgs = Array.from(areaImpressaoRef.current.querySelectorAll('img')).filter(
          (el) => el !== imgEl
        );
        await Promise.all(imgs.map((el) => aguardarImagemPronta(el)));
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
      }

      const nomeArquivo = `${codigoExibido}_${(os.lojas?.nome || 'Cliente')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30)}.pdf`;

      const opcoes = {
        margin: margemMm,
        filename: nomeArquivo,
        image: { type: 'jpeg' as const, quality: 0.88 },
        html2canvas: { scale: 1.7, useCORS: true, allowTaint: true, logging: false },
        jsPDF: { unit: 'mm' as const, format: 'a4' as const, orientation: 'portrait' as const },
      };

      const worker = html2pdf().set(opcoes).from(areaImpressaoRef.current).toPdf();
      const pdfDoc = await worker.get('pdf');

      // Reproduz a assinatura diretamente no PDF dentro da área exata da caixa, mantendo proporção
      if (dadosAssinatura?.dataUrl && dadosAssinatura.dataUrl.startsWith('data:image') && pdfDoc && alvoPdf) {
        try {
          const totalPaginas = pdfDoc.internal.getNumberOfPages();
          if (alvoPdf.pagina <= totalPaginas) {
            pdfDoc.setPage(alvoPdf.pagina);
            const natW = dadosAssinatura.width || 480;
            const natH = dadosAssinatura.height || 180;
            const scale = Math.min(alvoPdf.boxWMm / natW, alvoPdf.boxHMm / natH);
            const drawW = natW * scale;
            const drawH = natH * scale;
            const drawX = alvoPdf.xMm + (alvoPdf.boxWMm - drawW) / 2;
            const drawY = alvoPdf.yMm + (alvoPdf.boxHMm - drawH) / 2;

            pdfDoc.setFillColor(255, 255, 255);
            pdfDoc.rect(alvoPdf.xMm, alvoPdf.yMm, alvoPdf.boxWMm, alvoPdf.boxHMm, 'F');
            pdfDoc.addImage(dadosAssinatura.dataUrl, 'PNG', drawX, drawY, drawW, drawH);
          }
        } catch {
          // segue com o PDF gerado
        }
      }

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
      if (imgEl) {
        imgEl.style.visibility = prevVisibility;
      }
      setGerandoPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
        {/* Barra superior de ações */}
        <div className="bg-slate-900 text-white px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-slate-800">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-blue-400 font-bold">
              {somenteVisualizacao
                ? 'Visualização de Ordem de Serviço (Somente Leitura)'
                : 'Comprovante Oficial de Atendimento'}
            </span>
            <h2 className="text-base font-extrabold">{codigoExibido}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {somenteVisualizacao ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold border border-slate-700">
                <Eye className="w-3.5 h-3.5 text-blue-400" />
                Modo Consulta
              </span>
            ) : (
              <>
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
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 text-white text-xs font-bold transition"
                >
                  <FileDown className="w-4 h-4" />
                  <span className="hidden sm:inline">Baixar PDF</span>
                </button>
              </>
            )}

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

        {/* Documento formatado */}
        <div className="overflow-y-auto flex-1 bg-slate-100/60 p-2 sm:p-4">
          <div
            ref={areaImpressaoRef}
            className="p-4 sm:p-5 space-y-4 text-slate-800 bg-white rounded-xl border border-slate-200 shadow-sm"
          >
            {/* Cabeçalho executivo da OS */}
            <div
              style={ESTILO_SEM_CORTE}
              className="rounded-xl bg-slate-900 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-4 border-blue-600"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-blue-400">
                  <Wrench className="w-3.5 h-3.5" /> Sistema OS Campo
                </div>
                <h1 className="text-xl font-black tracking-tight text-white">
                  ORDEM DE SERVIÇO
                </h1>
                <p className="text-xs text-slate-300">
                  Relatório Técnico de Atendimento em Campo
                </p>
              </div>
              <div className="sm:text-right">
                <span className="inline-block px-3.5 py-1.5 rounded-lg bg-blue-600 text-white font-black text-sm tracking-wide shadow-sm">
                  {codigoExibido}
                </span>
                <p className="text-[11px] text-slate-300 mt-1.5">
                  Emissão: {formatarDataHora(os.criado_em)}
                </p>
              </div>
            </div>

            {/* Dados do Cliente e Atendimento */}
            <div
              style={ESTILO_SEM_CORTE}
              className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs"
            >
              <div className="space-y-1">
                <p className="font-extrabold uppercase tracking-wider text-blue-700 flex items-center gap-1.5 pb-0.5 border-b border-slate-200">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" /> Dados do Cliente
                </p>
                <p className="font-extrabold text-sm text-slate-900 pt-1">{os.lojas?.nome}</p>
                {os.lojas?.cnpj_cpf && (
                  <p className="text-slate-600">
                    <strong className="text-slate-700">CNPJ/CPF:</strong> {os.lojas.cnpj_cpf}
                  </p>
                )}
                <p className="text-slate-600">{os.lojas?.endereco}</p>
                {os.lojas?.telefone && (
                  <p className="text-slate-600">
                    <strong className="text-slate-700">Tel.:</strong> {os.lojas.telefone}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <p className="font-extrabold uppercase tracking-wider text-blue-700 pb-0.5 border-b border-slate-200">
                  Detalhes Técnicos
                </p>
                <p className="pt-1">
                  <strong className="text-slate-700">Técnico:</strong>{' '}
                  {os.perfis?.nome || 'Não informado'}
                </p>
                <p>
                  <strong className="text-slate-700">Tipo de Serviço:</strong>{' '}
                  <span className="font-bold text-blue-800">
                    {SERVICO_LABELS[os.tipo_servico].label}
                  </span>
                </p>
                {os.loja_setores?.nome && (
                  <p>
                    <strong className="text-slate-700">Setor:</strong> {os.loja_setores.nome}
                  </p>
                )}
                {os.loja_aparelhos?.nome && (
                  <p>
                    <strong className="text-slate-700">Equipamento:</strong> (
                    {os.loja_aparelhos.quantidade || 1}x) {os.loja_aparelhos.nome}
                    {os.loja_aparelhos.marca_modelo ? ` — ${os.loja_aparelhos.marca_modelo}` : ''}
                  </p>
                )}
                <p>
                  <strong className="text-slate-700">Início:</strong> {formatarDataHora(os.inicio_em)}{' '}
                  • <strong className="text-slate-700">Duração:</strong> {duracaoFormatada}
                </p>
              </div>
            </div>

            {/* Status */}
            <div
              style={ESTILO_SEM_CORTE}
              className={`px-4 py-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                os.status === 'concluido'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span className="font-extrabold tracking-wide flex items-center gap-1.5">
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
                <span className="font-semibold">Motivo: {os.motivo_pendencia}</span>
              )}
            </div>

            {/* Checklist */}
            {Array.isArray(os.checklist_itens) && os.checklist_itens.length > 0 && (
              <div style={ESTILO_SEM_CORTE} className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <span className="w-1.5 h-4 rounded-full bg-blue-600 inline-block" />
                  Checklist de Verificação
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {os.checklist_itens.map((item, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-xs ${
                        item.concluido
                          ? 'bg-emerald-50/40 border-emerald-200/80 text-slate-800'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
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
            <div style={ESTILO_SEM_CORTE} className="space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <span className="w-1.5 h-4 rounded-full bg-blue-600 inline-block" />
                Relatório Técnico Descritivo
              </h3>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs leading-relaxed whitespace-pre-wrap text-slate-800">
                {os.relatorio_texto}
              </div>
            </div>

            {/* Peças Utilizadas */}
            {Array.isArray(os.pecas_usadas) && os.pecas_usadas.length > 0 && (
              <div style={ESTILO_SEM_CORTE} className="space-y-1.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-blue-600" /> Peças e Materiais Utilizados
                </h3>
                <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                  {os.pecas_usadas.map((p, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between px-3.5 py-2 border-b border-slate-100 last:border-b-0 bg-white even:bg-slate-50/60"
                    >
                      <span className="font-medium text-slate-800">{p.nome}</span>
                      <span className="font-extrabold text-blue-800 bg-blue-50 px-2 py-0.5 rounded">
                        Qtd: {p.quantidade}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 1) Assinatura e Validação acima das fotos, sem quebrar ao meio entre páginas */}
            <div
              style={ESTILO_SEM_CORTE}
              className="pt-4 border-t-2 border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center text-xs bg-slate-50/70 p-4 rounded-xl"
            >
              <div className="space-y-1">
                <p className="font-extrabold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-emerald-600" /> Validação do Cliente
                </p>
                <p className="pt-0.5">
                  <strong className="text-slate-700">Recebido por:</strong> {os.assinante_nome}
                </p>
                <p>
                  <strong className="text-slate-700">Cargo / Documento:</strong> {os.assinante_doc}
                </p>
              </div>

              <div className="text-center">
                {srcAssinaturaExibicao ? (
                  <div
                    ref={boxAssinaturaRef}
                    className="inline-block border border-slate-300 rounded-xl px-4 py-2 bg-white shadow-2xs"
                  >
                    <img
                      ref={imgAssinaturaRef}
                      src={srcAssinaturaExibicao}
                      alt="Assinatura do responsável"
                      loading="eager"
                      onLoad={() => setAssinaturaCarregada(true)}
                      onError={() => {
                        const el = imgAssinaturaRef.current;
                        if (el && assinaturaBase64 && el.src !== assinaturaBase64) {
                          el.src = assinaturaBase64;
                        } else {
                          setAssinaturaCarregada(false);
                        }
                      }}
                      className="h-16 w-[180px] max-w-[210px] mx-auto object-contain bg-white block"
                    />
                    <p className="text-[10px] font-semibold text-slate-500 border-t border-slate-200 mt-1 pt-1">
                      {assinaturaCarregada
                        ? 'Assinatura Digital do Responsável'
                        : 'Assinatura Digital (carregando...)'}
                    </p>
                  </div>
                ) : (
                  <p className="text-slate-400 italic">Assinatura não capturada</p>
                )}
              </div>
            </div>

            {/* 2) Evidências Fotográficas embaixo, grandes, sem cortar e na ordem (Antes -> Depois) */}
            {fotosOrdenadas.length > 0 && (
              <div className="space-y-3 pt-1">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-blue-600" /> Registro Fotográfico
                </h3>
                <div className="space-y-4">
                  {fotosOrdenadas.map((foto, index) => {
                    const ehAntes = foto.tipo === 'antes';
                    return (
                      <div
                        key={foto.id}
                        style={ESTILO_SEM_CORTE}
                        className={`w-full border rounded-xl overflow-hidden bg-white text-center shadow-2xs ${
                          ehAntes ? 'border-slate-200' : 'border-emerald-200/80'
                        }`}
                      >
                        <img
                          src={fotosBase64[foto.id] || foto.url_publica}
                          alt={`${ehAntes ? 'Antes' : 'Depois'} ${index + 1}`}
                          loading="eager"
                          className="w-full max-h-[620px] object-contain bg-slate-50 mx-auto block"
                        />
                        <span
                          className={`block py-1.5 text-[11px] font-extrabold uppercase border-t ${
                            ehAntes
                              ? 'bg-slate-100 text-slate-700 border-slate-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                          }`}
                        >
                          {ehAntes ? 'Antes do Serviço' : 'Depois do Serviço'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};