import { TipoServico } from '../types/database';

export const SERVICO_LABELS: Record<
  TipoServico,
  { label: string; badgeClass: string; borderClass: string }
> = {
  instalacao: {
    label: 'Instalação',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    borderClass: 'border-blue-600 bg-blue-50 text-blue-900',
  },
  limpeza: {
    label: 'Limpeza',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    borderClass: 'border-emerald-600 bg-emerald-50 text-emerald-900',
  },
  corretiva: {
    label: 'Corretiva',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    borderClass: 'border-amber-600 bg-amber-50 text-amber-900',
  },
  alteracao: {
    label: 'Alteração',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    borderClass: 'border-purple-600 bg-purple-50 text-purple-900',
  },
};

export function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function calcularDuracao(inicioIso: string, fimIso: string): string {
  const diffMs = Math.max(0, new Date(fimIso).getTime() - new Date(inicioIso).getTime());
  const mins = Math.floor(diffMs / 60000);
  const horas = Math.floor(mins / 60);
  const restoMins = mins % 60;
  if (horas > 0) return `${horas}h ${restoMins}min`;
  return `${Math.max(1, restoMins)} min`;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return await res.blob();
}
