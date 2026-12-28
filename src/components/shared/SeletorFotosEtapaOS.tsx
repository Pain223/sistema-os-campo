import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, X } from 'lucide-react';

interface SeletorFotosEtapaOSProps {
  titulo: string;
  arquivos: File[];
  onChange: (novos: File[]) => void;
  maxFotos?: number;
  maxMb?: number;
  disabled?: boolean;
  badgePerfil?: string;
}

const ACCEPT_GALERIA =
  'image/jpeg,image/jpg,image/png,image/webp,image/heic,image/heif,image/*';

export const SeletorFotosEtapaOS: React.FC<SeletorFotosEtapaOSProps> = ({
  titulo,
  arquivos,
  onChange,
  maxFotos = 12,
  maxMb = 10,
  disabled = false,
  badgePerfil,
}) => {
  const galeriaRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [previews, setPreviews] = useState<{ key: string; url: string }[]>([]);

  useEffect(() => {
    const itens = arquivos.map((file) => ({
      key: `${file.name}-${file.size}-${file.lastModified}`,
      url: URL.createObjectURL(file),
    }));
    setPreviews(itens);
    return () => {
      itens.forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, [arquivos]);

  const adicionar = (lista: FileList | null) => {
    if (!lista || lista.length === 0) return;

    const recebidos = Array.from(lista);
    const validos: File[] = [];
    const avisos: string[] = [];

    for (const file of recebidos) {
      const ehImagem =
        file.type.startsWith('image/') ||
        /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.name);

      if (!ehImagem) {
        avisos.push(`"${file.name}" não é imagem.`);
        continue;
      }
      if (file.size > maxMb * 1024 * 1024) {
        avisos.push(`"${file.name}" passa de ${maxMb} MB.`);
        continue;
      }
      validos.push(file);
    }

    const espaco = Math.max(0, maxFotos - arquivos.length);
    let selecionados = validos;
    if (validos.length > espaco) {
      selecionados = validos.slice(0, espaco);
      avisos.push(`Limite de ${maxFotos} fotos atingido.`);
    }

    setErro(avisos.length > 0 ? avisos.join(' ') : null);
    if (selecionados.length > 0) {
      onChange([...arquivos, ...selecionados]);
    }
  };

  const remover = (idx: number) => {
    onChange(arquivos.filter((_, i) => i !== idx));
  };

  const bloqueado = disabled || arquivos.length >= maxFotos;

  return (
    <div className="border-2 border-dashed border-slate-300 rounded-xl p-3 space-y-2.5 bg-slate-50/50">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-slate-800">{titulo}</span>
        <div className="flex items-center gap-1.5">
          {badgePerfil && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
              {badgePerfil}
            </span>
          )}
          <span className="text-[11px] font-semibold text-slate-500">
            {arquivos.length}/{maxFotos}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={bloqueado}
          onClick={() => galeriaRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-white hover:bg-blue-50 text-slate-800 hover:text-blue-700 border border-slate-300 text-xs font-bold transition disabled:opacity-50"
        >
          <ImagePlus className="w-3.5 h-3.5 shrink-0" />
          Selecionar da galeria
        </button>

        <button
          type="button"
          disabled={bloqueado}
          onClick={() => cameraRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition disabled:opacity-50"
        >
          <Camera className="w-3.5 h-3.5 shrink-0" />
          Câmera
        </button>
      </div>

      <input
        ref={galeriaRef}
        type="file"
        accept={ACCEPT_GALERIA}
        multiple
        disabled={bloqueado}
        aria-label={`Selecionar fotos da galeria para ${titulo}`}
        className="sr-only"
        onChange={(e) => {
          adicionar(e.target.files);
          e.target.value = '';
        }}
      />

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        disabled={bloqueado}
        aria-label={`Tirar foto com a câmera para ${titulo}`}
        className="sr-only"
        onChange={(e) => {
          adicionar(e.target.files);
          e.target.value = '';
        }}
      />

      {erro && (
        <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          {erro}
        </p>
      )}

      {previews.length > 0 && (
        <div className="grid grid-cols-3 gap-2 pt-1">
          {previews.map((item, idx) => (
            <div
              key={item.key}
              className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 bg-slate-900"
            >
              <img
                src={item.url}
                alt={`${titulo} ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => remover(idx)}
                title="Remover foto"
                className="absolute top-1 right-1 p-1 rounded-full bg-slate-950/80 text-white hover:bg-red-600 transition"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};