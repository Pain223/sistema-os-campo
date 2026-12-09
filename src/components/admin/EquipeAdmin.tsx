import React, { useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Users,
  UserPlus,
  Mail,
  Lock,
  User,
  ShieldCheck,
  Wrench,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Perfil } from '../../types/database';
import { registrarLog } from '../../lib/auditoria';

interface EquipeAdminProps {
  tecnicos: Perfil[];
  perfilAtualId?: string;
  onAtualizar: () => void;
}

export const EquipeAdmin: React.FC<EquipeAdminProps> = ({
  tecnicos,
  perfilAtualId,
  onAtualizar,
}) => {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [role, setRole] = useState<'tecnico' | 'admin'>('tecnico');

  const [cadastrando, setCadastrando] = useState(false);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);
  const [alterandoId, setAlterandoId] = useState<string | null>(null);

  const cadastrarFuncionario = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensagemSucesso(null);
    setMensagemErro(null);

    if (senha.length < 6) {
      setMensagemErro('A senha inicial deve ter no mínimo 6 caracteres.');
      return;
    }

    setCadastrando(true);
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

      const supabaseCadastro = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });

      const { data, error } = await supabaseCadastro.auth.signUp({
        email: email.trim(),
        password: senha,
        options: {
          data: {
            nome: nome.trim(),
            role,
          },
        },
      });

      if (error) {
        if (error.message.toLowerCase().includes('already registered')) {
          setMensagemErro('Este e-mail já está cadastrado no sistema.');
        } else {
          setMensagemErro(`Erro ao cadastrar: ${error.message}`);
        }
        return;
      }

      if (data.user) {
        await supabase.from('perfis').upsert({
          id: data.user.id,
          nome: nome.trim(),
          email: email.trim(),
          role,
          ativo: true,
        });
      }

      await registrarLog({
        evento: 'create',
        modulo: 'equipe',
        descricao: `Cadastrou o funcionário "${nome.trim()}" (${email.trim()}) como ${
          role === 'admin' ? 'Administrador' : 'Técnico'
        }.`,
        detalhes: {
          funcionario_id: data.user?.id || null,
          funcionario_email: email.trim(),
          role,
        },
      });

      setMensagemSucesso(
        `Funcionário "${nome.trim()}" (${role === 'admin' ? 'Administrador' : 'Técnico'}) cadastrado com sucesso!`
      );
      setNome('');
      setEmail('');
      setSenha('');
      setRole('tecnico');
      onAtualizar();
    } catch (err) {
      console.error(err);
      setMensagemErro('Erro inesperado ao cadastrar funcionário.');
    } finally {
      setCadastrando(false);
    }
  };

  const alternarAtivo = async (func: Perfil) => {
    if (func.id === perfilAtualId) {
      alert('Você não pode desativar o seu próprio usuário enquanto está logado.');
      return;
    }

    const novoStatusAtivo = !func.ativo;
    setAlterandoId(func.id);
    const { error } = await supabase
      .from('perfis')
      .update({ ativo: novoStatusAtivo })
      .eq('id', func.id);
    setAlterandoId(null);

    if (error) {
      alert('Erro ao atualizar status do funcionário.');
      return;
    }

    await registrarLog({
      evento: 'update',
      modulo: 'equipe',
      descricao: `${novoStatusAtivo ? 'Ativou' : 'Bloqueou'} o acesso de "${func.nome}" (${func.email}).`,
      detalhes: {
        funcionario_id: func.id,
        ativo: novoStatusAtivo,
      },
    });

    onAtualizar();
  };

  const alternarCargo = async (func: Perfil, novoRole: 'admin' | 'tecnico') => {
    if (func.id === perfilAtualId) {
      alert('Você não pode alterar o cargo da sua própria conta.');
      return;
    }

    setAlterandoId(func.id);
    const { error } = await supabase
      .from('perfis')
      .update({ role: novoRole })
      .eq('id', func.id);
    setAlterandoId(null);

    if (error) {
      alert('Erro ao alterar perfil de acesso.');
      return;
    }

    await registrarLog({
      evento: 'update',
      modulo: 'equipe',
      descricao: `Alterou o cargo de "${func.nome}" (${func.email}) para ${
        novoRole === 'admin' ? 'Administrador' : 'Técnico'
      }.`,
      detalhes: {
        funcionario_id: func.id,
        role_anterior: func.role,
        role_novo: novoRole,
      },
    });

    onAtualizar();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4 h-fit">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-blue-600" /> Novo Funcionário
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Crie o login de técnicos ou administradores sem sair do painel.
          </p>
        </div>

        {mensagemErro && (
          <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{mensagemErro}</span>
          </div>
        )}

        {mensagemSucesso && (
          <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs p-3 rounded-xl">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{mensagemSucesso}</span>
          </div>
        )}

        <form onSubmit={cadastrarFuncionario} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
              Nome Completo *
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                required
                placeholder="Ex.: Carlos Silva"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
              E-mail de Login *
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="email"
                required
                placeholder="carlos@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
              Senha Inicial (mín. 6 dígitos) *
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                required
                minLength={6}
                placeholder="Ex.: 123456"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1.5">
              Tipo de Acesso *
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRole('tecnico')}
                className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  role === 'tecnico'
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" /> Técnico
              </button>
              <button
                type="button"
                onClick={() => setRole('admin')}
                className={`py-2.5 px-3 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  role === 'admin'
                    ? 'border-purple-600 bg-purple-50 text-purple-800'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Admin
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={cadastrando}
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold text-xs rounded-xl shadow transition"
          >
            {cadastrando ? 'Criando acesso...' : 'Cadastrar Funcionário'}
          </button>
        </form>
      </div>

      <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" /> Equipe Cadastrada ({tecnicos.length})
          </h2>
          <p className="text-xs text-slate-500">
            Gerencie permissões e ative ou bloqueie o acesso dos colaboradores.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {tecnicos.map((func) => {
            const ativo = func.ativo !== false;
            return (
              <div
                key={func.id}
                className={`py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                  !ativo ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-sm text-slate-900">{func.nome}</p>
                    {func.role === 'admin' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                        <ShieldCheck className="w-3 h-3" /> Admin
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                        <Wrench className="w-3 h-3" /> Técnico
                      </span>
                    )}
                    {!ativo && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                        Inativo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{func.email}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    disabled={alterandoId === func.id || func.id === perfilAtualId}
                    value={func.role}
                    onChange={(e) =>
                      alternarCargo(func, e.target.value as 'admin' | 'tecnico')
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-semibold disabled:opacity-50"
                  >
                    <option value="tecnico">Técnico</option>
                    <option value="admin">Admin</option>
                  </select>

                  <button
                    type="button"
                    disabled={alterandoId === func.id || func.id === perfilAtualId}
                    onClick={() => alternarAtivo(func)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition disabled:opacity-50 ${
                      ativo
                        ? 'bg-red-50 hover:bg-red-100 text-red-700'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {ativo ? (
                      <>
                        <XCircle className="w-3.5 h-3.5" /> Bloquear
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Ativar
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};