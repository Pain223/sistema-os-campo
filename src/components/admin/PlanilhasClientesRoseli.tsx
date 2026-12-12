import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { registrarLog } from '../../lib/auditoria';

export interface ClientePlanilhaItem {
  id?: string;
  nome: string;
  razao_social?: string | null;
  cnpj_cpf?: string | null;
  telefone?: string | null;
  endereco: string;
  observacoes?: string | null;
}

interface LinhaPreviaCliente {
  nome: string;
  razao_social: string;
  cnpj_cpf: string;
  telefone: string;
  endereco: string;
  observacoes: string;
  valido: boolean;
  motivoErro?: string;
}

interface PlanilhasClientesRoseliProps {
  clientes: ClientePlanilhaItem[];
  onAtualizar: () => Promise<void> | void;
}

export const PlanilhasClientesRoseli: React.FC<PlanilhasClientesRoseliProps> = ({
  clientes,
  onAtualizar,
}) => {
  const [linhasPrevia, setLinhasPrevia] = useState<LinhaPreviaCliente[]>([]);
  const [nomeArquivo, setNomeArquivo] = useState<string>('');
  const [importando, setImportando] = useState(false);
  const [mensagem, setMensagem] = useState<{
    tipo: 'sucesso' | 'erro';
    texto: string;
  } | null>(null);

  const baixarModelo = () => {
    const exemplo = [
      {
        nome: 'Loja Exemplo Centro',
        razao_social: 'Exemplo Comercio Ltda',
        cnpj_cpf: '00.000.000/0001-00',
        telefone: '(11) 99999-9999',
        endereco: 'Rua Principal, 100 - Centro',
        observacoes: 'Falar com gerente local',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(exemplo);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Modelo_Clientes');
    XLSX.writeFile(wb, 'modelo-importacao-clientes.xlsx');
  };

  const exportarClientesExcel = () => {
    const dadosExportacao = clientes.map((c) => ({
      nome: c.nome || '',
      razao_social: c.razao_social || '',
      cnpj_cpf: c.cnpj_cpf || '',
      telefone: c.telefone || '',
      endereco: c.endereco || '',
      observacoes: c.observacoes || '',
    }));

    const ws = XLSX.utils.json_to_sheet(dadosExportacao);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Clientes');
    const dataHoje = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `clientes-plataforma-${dataHoje}.xlsx`);

    registrarLog({
      evento: 'create',
      modulo: 'lojas',
      descricao: `Exportou planilha Excel (.xlsx) com ${dadosExportacao.length} cliente(s).`,
      detalhes: { quantidade: dadosExportacao.length },
    });
  };

  const lerArquivoExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    setMensagem(null);
    if (!arquivo) return;

    setNomeArquivo(arquivo.name);

    try {
      const buffer = await arquivo.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const primeiraAba = workbook.SheetNames[0];
      const planilha = workbook.Sheets[primeiraAba];
      const linhasBrutas = XLSX.utils.sheet_to_json<Record<string, unknown>>(planilha, {
        defval: '',
      });

      const normalizadas: LinhaPreviaCliente[] = linhasBrutas
        .map((row) => {
          const nome = String(
            row.nome ?? row.Nome ?? row['Nome Fantasia'] ?? row['Cliente'] ?? ''
          ).trim();
          const razao_social = String(
            row.razao_social ?? row['Razao Social'] ?? row['Razão Social'] ?? ''
          ).trim();
          const cnpj_cpf = String(
            row.cnpj_cpf ?? row.CNPJ ?? row.CPF ?? row['CNPJ/CPF'] ?? ''
          ).trim();
          const telefone = String(
            row.telefone ?? row.Telefone ?? row.WhatsApp ?? row.Celular ?? ''
          ).trim();
          const endereco = String(
            row.endereco ?? row.Endereco ?? row['Endereço'] ?? ''
          ).trim();
          const observacoes = String(
            row.observacoes ?? row.Observacoes ?? row['Observações'] ?? row.Obs ?? ''
          ).trim();

          const faltaNome = !nome;
          const faltaEndereco = !endereco;
          const valido = !faltaNome && !faltaEndereco;

          let motivoErro = '';
          if (faltaNome && faltaEndereco) {
            motivoErro = 'Faltam nome e endereço';
          } else if (faltaNome) {
            motivoErro = 'Falta nome';
          } else if (faltaEndereco) {
            motivoErro = 'Falta endereço';
          }

          return {
            nome,
            razao_social,
            cnpj_cpf,
            telefone,
            endereco,
            observacoes,
            valido,
            motivoErro,
          };
        })
        .filter(
          (l) =>
            l.nome ||
            l.razao_social ||
            l.cnpj_cpf ||
            l.telefone ||
            l.endereco ||
            l.observacoes
        );

      setLinhasPrevia(normalizadas);
      if (normalizadas.length === 0) {
        setMensagem({
          tipo: 'erro',
          texto: 'Nenhuma linha preenchida foi encontrada na planilha.',
        });
      }
    } catch {
      setLinhasPrevia([]);
      setMensagem({
        tipo: 'erro',
        texto: 'Não foi possível ler o arquivo. Confira se é um .xlsx, .xls ou .csv válido.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const importarLinhasValidas = async () => {
    const validas = linhasPrevia.filter((l) => l.valido);
    if (validas.length === 0) return;

    setImportando(true);
    setMensagem(null);

    const payload = validas.map((item) => ({
      nome: item.nome,
      razao_social: item.razao_social || null,
      cnpj_cpf: item.cnpj_cpf || null,
      telefone: item.telefone || null,
      endereco: item.endereco,
      observacoes: item.observacoes || null,
    }));

    const { error } = await supabase.from('lojas').insert(payload);

    if (error) {
      setMensagem({
        tipo: 'erro',
        texto: `Erro ao importar clientes: ${error.message}`,
      });
    } else {
      registrarLog({
        evento: 'create',
        modulo: 'lojas',
        descricao: `Importou ${validas.length} cliente(s) via planilha Excel (${nomeArquivo}).`,
        detalhes: { importados: validas.length, arquivo: nomeArquivo },
      });
      setLinhasPrevia([]);
      setNomeArquivo('');
      setMensagem({
        tipo: 'sucesso',
        texto: `${validas.length} cliente(s) importado(s) com sucesso para a plataforma!`,
      });
      await onAtualizar();
    }

    setImportando(false);
  };

  const totalValidas = linhasPrevia.filter((l) => l.valido).length;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
          Planilhas de Clientes (Excel)
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Área exclusiva para importar planilhas do Excel para a plataforma e exportar a base de
          clientes.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Exportar e Modelo */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div>
            <h3 className="font-extrabold text-slate-900 text-sm">
              Exportar Clientes & Baixar Modelo
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Baixe todos os {clientes.length} cliente(s) cadastrados em formato Excel (.xlsx) ou
              baixe o modelo pronto para preencher.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={exportarClientesExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition"
            >
              <Download className="w-4 h-4" /> Exportar Clientes (.xlsx)
            </button>

            <button
              type="button"
              onClick={baixarModelo}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl border border-slate-300 transition"
            >
              <FileSpreadsheet className="w-4 h-4" /> Baixar Modelo (.xlsx)
            </button>
          </div>
        </div>

        {/* Importar Planilha */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div>
            <h3 className="font-extrabold text-slate-900 text-sm">
              Importar Planilha do Excel para a Plataforma
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Selecione o arquivo (.xlsx, .xls ou .csv). Colunas obrigatórias: <strong>nome</strong> e{' '}
              <strong>endereco</strong>.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl cursor-pointer transition">
            <Upload className="w-4 h-4" /> Selecionar Planilha Excel
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={lerArquivoExcel}
              className="hidden"
            />
          </label>

          {nomeArquivo && (
            <p className="text-xs text-slate-600 font-semibold">Arquivo selecionado: {nomeArquivo}</p>
          )}
        </div>
      </div>

      {mensagem && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            mensagem.tipo === 'sucesso'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {mensagem.tipo === 'sucesso' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{mensagem.texto}</span>
        </div>
      )}

      {linhasPrevia.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm">
                Prévia da Importação ({totalValidas} válida(s) de {linhasPrevia.length} linha(s))
              </h3>
              <p className="text-xs text-slate-500">
                Confira os dados antes de enviar para a plataforma.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLinhasPrevia([]);
                  setNomeArquivo('');
                }}
                className="px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Limpar
              </button>
              <button
                type="button"
                disabled={totalValidas === 0 || importando}
                onClick={importarLinhasValidas}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold rounded-xl transition"
              >
                {importando ? 'Importando...' : `Confirmar Importação (${totalValidas})`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Nome</th>
                  <th className="py-2.5 px-3">Endereço</th>
                  <th className="py-2.5 px-3">Telefone</th>
                  <th className="py-2.5 px-3">CNPJ/CPF</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {linhasPrevia.map((linha, idx) => (
                  <tr key={idx} className={linha.valido ? '' : 'bg-red-50/60'}>
                    <td className="py-2.5 px-3 font-bold whitespace-nowrap">
                      {linha.valido ? (
                        <span className="text-emerald-700">OK</span>
                      ) : (
                        <span className="text-red-700">{linha.motivoErro}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">
                      {linha.nome || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{linha.endereco || '-'}</td>
                    <td className="py-2.5 px-3 text-slate-600">{linha.telefone || '-'}</td>
                    <td className="py-2.5 px-3 text-slate-600">{linha.cnpj_cpf || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};