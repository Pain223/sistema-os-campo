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
  Smartphone,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Perfil } from '../../types/database';

interface PerfilComTelefone extends Perfil {
  telefone?: string | null;
}

interface EquipeAdminProps {
  tecnicos: PerfilComTelefone[];
  perfilAtualId?: string;
  onAtualizar: () => void;
}

// Formata visualmente (11) 99999-9999
function formatarTelefoneBR(valor: string): string {
  const nums = valor.replace(/\D/g, '').slice(0, 11);
  if (nums.length <= 2) return nums;
  if (nums.length <= 7) return `(${nums.slice(0, 2)}) ${nums.slice(2)}`;
  return `(${nums.slice(0, 2)}) ${nums.slice(2, 7)}-${nums.slice(7)}`;
}

// Converte para formato E.164 exigido pelo Supabase (+5511999999999)
function paraFormatoE164(telefoneFormatado: string): string {
  const nums = telefoneFormatado.replace(/\D/g, '');
  if (!nums) return '';
  if (nums.startsWith('55') && nums.length >= 12) return `+${nums}`;
  return `+55${nums}`;
}

// Exibe +5511999999999 como (11) 99999-9999
function exibirTelefoneAmigavel(tel?: string | null): string {
  if (!tel) return '';
  const semPais = tel.replace(/^\+?55/, '');
  return formatarTelefoneBR(semPais);
}

export const EquipeAdmin: React.FC<EquipeAdminProps> = ({
  tecnicos,
  perfilAtualId,
  onAtualizar,
}) => {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [senha, setSenha] = useState('');
  const [role, setRole] = useState<'tecnico' | 'admin'>('tecnico');

  const [cadastrando, setCadastrando] = useState(false);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);
  const [alterandoId, setAlterandoId] = useState<string | null>(null);

  // Edição rápida de telefone na lista
  const [editandoTelefoneId, setEditandoTelefoneId] = useState<string | null>(null);
  const [telefoneEditado, setTelefoneEditado] = useState('');

  const cadastrarFuncionario = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensagemSucesso(null);
    setMensagemErro(null);

    const emailLimpo = email.trim().toLowerCase();
    const telefoneE164 = paraFormatoE164(telefone);
    const digitosTel = telefone.replace(/\D/g, '');

    if (!emailLimpo && !telefoneE164) {
      setMensagemErro('Informe pelo menos um E-mail ou um Número de Celular.');
      return;
    }

    if (digitosTel && digitosTel.length < 10) {
      setMensagemErro('Informe um número de celular válido com DDD (10 ou 11 dígitos).');
      return;
    }

    if (emailLimpo && senha.length < 6) {
      setMensagemErro('Para acesso com e-mail, a senha inicial deve ter no mínimo 6 caracteres.');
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

      // Gera uma senha interna forte caso o cadastro seja exclusivo por celular (SMS)
      const senhaFinal =
        senha.trim().length >= 6
          ? senha.trim()
          : `Sms#${Math.random().toString(36).slice(2, 10)}99`;

      const credenciais: {
        email?: string;
        phone?: string;
        password: string;
        options: { data: { nome: string; role: 'tecnico' | 'admin'; telefone?: string } };
      } = {
        password: senhaFinal,
        options: {
          data: {
            nome: nome.trim(),
            role,
            ...(telefoneE164 ? { telefone: telefoneE164 } : {}),
          },
        },
      };

      if (emailLimpo) {
        credenciais.email = emailLimpo;
      } else if (telefoneE164) {
        credenciais.phone = telefoneE164;
      }

      const { data, error } = await supabaseCadastro.auth.signUp(
        credenciais as Parameters<typeof supabaseCadastro.auth.signUp>[0]
      );

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes('already registered') || msg.includes('already exists')) {
          setMensagemErro('Este e-mail ou número de celular já está cadastrado no sistema.');
        } else {
          setMensagemErro(`Erro ao cadastrar: ${error.message}`);
        }
        return;
      }

      if (data.user) {
        await supabase.from('perfis').upsert({
          id: data.user.id,
          nome: nome.trim(),
          email: emailLimpo || null,
          telefone: telefoneE164 || null,
          role,
          ativo: true,
        });
      }

      setMensagemSucesso(
        `Colaborador "${nome.trim()}" (${role === 'admin' ? 'Administrador' : 'Técnico'}) cadastrado com sucesso!`
      );
      setNome('');
      setEmail('');
      setTelefone('');
      setSenha('');
      setRole('tecnico');
      onAtualizar();
    } catch (err) {
      console.error(err);
      setMensagemErro('Erro inesperado ao cadastrar colaborador.');
    } finally {
      setCadastrando(false);
    }
  };

  const iniciarEdicaoTelefone = (func: PerfilComTelefone) => {
    setEditandoTelefoneId(func.id);
    setTelefoneEditado(exibirTelefoneAmigavel(func.telefone));
  };

  const salvarTelefoneEditado = async (funcId: string) => {
    const digitos = telefoneEditado.replace(/\D/g, '');
    if (digitos && digitos.length < 10) {
      alert('Digite um número válido com DDD (10 ou 11 dígitos) ou deixe vazio para remover.');
      return;
    }

    const novoE164 = digitos ? paraFormatoE164(telefoneEditado) : null;
    setAlterandoId(funcId);
    const { error } = await supabase
      .from('perfis')
      .update({ telefone: novoE164 })
      .eq('id', funcId);
    setAlterandoId(null);

    if (error) {
      alert('Não foi possível salvar o telefone. Verifique se este número já não pertence a outro usuário.');
      return;
    }

    setEditandoTelefoneId(null);
    onAtualizar();
  };

  const alternarAtivo = async (func: PerfilComTelefone) => {
    if (func.id === perfilAtualId) {
      alert('Você não pode desativar o seu próprio usuário enquanto está logado.');
      return;
    }

    setAlterandoId(func.id);
    const { error } = await supabase
      .from('perfis')
      .update({ ativo: !func.ativo })
      .eq('id', func.id);
    setAlterandoId(null);

    if (error) {
      alert('Erro ao atualizar status do funcionário.');
      return;
    }

    onAtualizar();
  };

  const alternarCargo = async (func: PerfilComTelefone, novoRole: 'admin' | 'tecnico') => {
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

    onAtualizar();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Formulário de Cadastro Rápido */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4 h-fit">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-blue-600" /> Novo Funcionário
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cadastre o acesso por e-mail, número de celular (SMS) ou ambos.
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
              Celular com DDD (para Login via SMS)
            </label>
            <div className="relative">
              <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="tel"
                placeholder="(11) 99999-9999"
                value={telefone}
                onChange={(e) => setTelefone(formatarTelefoneBR(e.target.value))}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
              E-mail de Login (opcional se informar celular)
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="email"
                placeholder="carlos@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          {email.trim().length > 0 && (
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
          )}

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

      {/* Lista de Funcionários Cadastrados */}
      <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-600" /> Equipe Cadastrada ({tecnicos.length})
            </h2>
            <p className="text-xs text-slate-500">
              Gerencie permissões, números de celular e ative ou bloqueie colaboradores.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {tecnicos.map((func) => {
            const ativo = func.ativo !== false;
            const telExibicao = exibirTelefoneAmigavel(func.telefone);
            const editandoTel = editandoTelefoneId === func.id;

            return (
              <div
                key={func.id}
                className={`py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                  !ativo ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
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

                  {func.email && <p className="text-xs text-slate-500">{func.email}</p>}

                  {editandoTel ? (
                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="tel"
                        placeholder="(11) 99999-9999"
                        value={telefoneEditado}
                        onChange={(e) => setTelefoneEditado(formatarTelefoneBR(e.target.value))}
                        className="px-2.5 py-1 rounded-lg border border-blue-400 text-xs w-40"
                      />
                      <button
                        type="button"
                        onClick={() => salvarTelefoneEditado(func.id)}
                        className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                        title="Salvar telefone"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditandoTelefoneId(null)}
                        className="p-1.5 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300"
                        title="Cancelar"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                        <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                        {telExibicao || 'Sem celular vinculado'}
                      </span>
                      <button
                        type="button"
                        onClick={() => iniciarEdicaoTelefone(func)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                      >
                        <Pencil className="w-3 h-3" /> {telExibicao ? 'Editar' : '+ Adicionar'}
                      </button>
                    </div>
                  )}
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