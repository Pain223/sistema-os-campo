import React, { useEffect, useState } from 'react';
import {
  Wrench,
  Lock,
  Mail,
  AlertCircle,
  Fingerprint,
  CheckCircle2,
  Smartphone,
  KeyRound,
  ArrowLeft,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

const BIO_STORAGE_KEY = 'os_campo_biometria_v1';

interface DadosBiometriaSalva {
  credentialId: string;
  email: string;
  secretToken: string;
}

function bufferParaBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let str = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    str += String.fromCharCode(bytes[i]);
  }
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlParaBuffer(base64url: string): ArrayBuffer {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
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
  if (nums.startsWith('55') && nums.length >= 12) return `+${nums}`;
  return `+55${nums}`;
}

export const Login: React.FC = () => {
  const [modoLogin, setModoLogin] = useState<'email' | 'celular'>('email');

  // Login E-mail + Senha
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Login Celular + Token SMS
  const [telefone, setTelefone] = useState('');
  const [codigoToken, setCodigoToken] = useState('');
  const [tokenEnviado, setTokenEnviado] = useState(false);

  const [erro, setErro] = useState<string | null>(null);
  const [avisoBio, setAvisoBio] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const [suportaBiometria, setSuportaBiometria] = useState(false);
  const [ativarBiometriaNoLogin, setAtivarBiometriaNoLogin] = useState(false);
  const [biometriaSalva, setBiometriaSalva] = useState<DadosBiometriaSalva | null>(null);

  useEffect(() => {
    const verificarSuporte = async () => {
      if (
        typeof window !== 'undefined' &&
        window.PublicKeyCredential &&
        typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
      ) {
        try {
          const disponivel =
            await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
          setSuportaBiometria(disponivel);
        } catch {
          setSuportaBiometria(false);
        }
      }

      const salvo = localStorage.getItem(BIO_STORAGE_KEY);
      if (salvo) {
        try {
          const parsed = JSON.parse(salvo) as DadosBiometriaSalva;
          setBiometriaSalva(parsed);
          setEmail(parsed.email);
        } catch {
          localStorage.removeItem(BIO_STORAGE_KEY);
        }
      }
    };

    verificarSuporte();
  }, []);

  const registrarCredencialBiometrica = async (
    emailUsuario: string,
    senhaUsuario: string
  ): Promise<boolean> => {
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const userId = new TextEncoder().encode(emailUsuario);

      const credencial = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'OS Campo', id: window.location.hostname },
          user: { id: userId, name: emailUsuario, displayName: emailUsuario },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!credencial) return false;

      const dados: DadosBiometriaSalva = {
        credentialId: bufferParaBase64Url(credencial.rawId),
        email: emailUsuario,
        secretToken: btoa(encodeURIComponent(senhaUsuario)),
      };

      localStorage.setItem(BIO_STORAGE_KEY, JSON.stringify(dados));
      setBiometriaSalva(dados);
      return true;
    } catch {
      return false;
    }
  };

  const handleLoginEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setAvisoBio(null);
    setCarregando(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setErro('E-mail ou senha inválidos. Verifique seus dados e tente novamente.');
      setCarregando(false);
      return;
    }

    if (ativarBiometriaNoLogin && suportaBiometria) {
      const ok = await registrarCredencialBiometrica(email, password);
      if (!ok) {
        setAvisoBio('Login realizado, mas o sensor biométrico foi cancelado ou não autorizado.');
      }
    }

    setCarregando(false);
  };

  const handleEnviarTokenSms = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setAvisoBio(null);

    const digitos = telefone.replace(/\D/g, '');
    if (digitos.length < 10) {
      setErro('Informe um número de celular válido com DDD.');
      return;
    }

    setCarregando(true);
    const telefoneE164 = paraFormatoE164(telefone);

    const { error } = await supabase.auth.signInWithOtp({
      phone: telefoneE164,
    });

    setCarregando(false);

    if (error) {
      setErro(`Não foi possível enviar o SMS: ${error.message}`);
      return;
    }

    setTokenEnviado(true);
    setAvisoBio(`Código de 6 dígitos enviado via SMS para ${telefone}.`);
  };

  const handleConfirmarTokenSms = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);

    if (codigoToken.trim().length < 6) {
      setErro('Digite o código completo de 6 dígitos recebido por SMS.');
      return;
    }

    setCarregando(true);
    const telefoneE164 = paraFormatoE164(telefone);

    const { error } = await supabase.auth.verifyOtp({
      phone: telefoneE164,
      token: codigoToken.trim(),
      type: 'sms',
    });

    setCarregando(false);

    if (error) {
      setErro('Código inválido ou expirado. Verifique o SMS e tente novamente.');
    }
  };

  const handleLoginBiometria = async () => {
    if (!biometriaSalva) return;
    setErro(null);
    setAvisoBio(null);
    setCarregando(true);

    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);

      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId: window.location.hostname,
          allowCredentials: [
            {
              type: 'public-key',
              id: base64UrlParaBuffer(biometriaSalva.credentialId),
              transports: ['internal'],
            },
          ],
          userVerification: 'required',
          timeout: 60000,
        },
      });

      if (!assertion) {
        setErro('Verificação biométrica não concluída.');
        setCarregando(false);
        return;
      }

      const senhaRecuperada = decodeURIComponent(atob(biometriaSalva.secretToken));
      const { error } = await supabase.auth.signInWithPassword({
        email: biometriaSalva.email,
        password: senhaRecuperada,
      });

      if (error) {
        setErro('A senha da conta foi alterada. Entre com e-mail e senha para atualizar a biometria.');
        localStorage.removeItem(BIO_STORAGE_KEY);
        setBiometriaSalva(null);
      }
    } catch {
      setErro('Autenticação biométrica cancelada ou indisponível neste momento.');
    }

    setCarregando(false);
  };

  const removerBiometriaSalva = () => {
    localStorage.removeItem(BIO_STORAGE_KEY);
    setBiometriaSalva(null);
    setAvisoBio('Biometria removida deste aparelho.');
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 bg-blue-600 text-white rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-blue-600/30">
            <Wrench className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">OS Campo</h1>
          <p className="text-sm text-slate-500">
            Sistema Digital de Relatórios e Ordens de Serviço
          </p>
        </div>

        {/* Seletor de Modo de Login */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setModoLogin('email');
              setErro(null);
              setAvisoBio(null);
            }}
            className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              modoLogin === 'email'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Mail className="w-3.5 h-3.5" /> E-mail e Senha
          </button>
          <button
            type="button"
            onClick={() => {
              setModoLogin('celular');
              setErro(null);
              setAvisoBio(null);
            }}
            className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              modoLogin === 'celular'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" /> Celular (SMS)
          </button>
        </div>

        {erro && (
          <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        {avisoBio && (
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs p-3 rounded-xl">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{avisoBio}</span>
          </div>
        )}

        {modoLogin === 'email' ? (
          <>
            {suportaBiometria && biometriaSalva && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <button
                  type="button"
                  onClick={handleLoginBiometria}
                  disabled={carregando}
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition"
                >
                  <Fingerprint className="w-5 h-5" />
                  {carregando ? 'Validando biometria...' : 'Entrar com Digital / Face ID'}
                </button>
                <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
                  <span>Conta vinculada: {biometriaSalva.email}</span>
                  <button
                    type="button"
                    onClick={removerBiometriaSalva}
                    className="text-red-600 hover:underline font-semibold"
                  >
                    Desvincular
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleLoginEmail} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  E-mail de Acesso
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu.email@empresa.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
              </div>

              {suportaBiometria && !biometriaSalva && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50/70 border border-blue-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ativarBiometriaNoLogin}
                    onChange={(e) => setAtivarBiometriaNoLogin(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Fingerprint className="w-4 h-4 text-blue-600 shrink-0" />
                    Ativar acesso por Digital / Face ID neste celular
                  </span>
                </label>
              )}

              <button
                type="submit"
                disabled={carregando}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm shadow-lg shadow-blue-600/20 transition"
              >
                {carregando ? 'Entrando...' : 'Entrar no Sistema'}
              </button>
            </form>
          </>
        ) : !tokenEnviado ? (
          <form onSubmit={handleEnviarTokenSms} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                Número do Celular (com DDD)
              </label>
              <div className="relative">
                <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="tel"
                  required
                  value={telefone}
                  onChange={(e) => setTelefone(formatarTelefoneBR(e.target.value))}
                  placeholder="(11) 99999-9999"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1.5">
                Enviaremos um código token de 6 dígitos por SMS para confirmar seu acesso.
              </p>
            </div>

            <button
              type="submit"
              disabled={carregando}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm shadow-lg shadow-blue-600/20 transition"
            >
              {carregando ? 'Enviando código SMS...' : 'Enviar Token por SMS'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirmarTokenSms} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Código Token (6 dígitos)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setTokenEnviado(false);
                    setCodigoToken('');
                    setErro(null);
                    setAvisoBio(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                >
                  <ArrowLeft className="w-3 h-3" /> Alterar número
                </button>
              </div>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={codigoToken}
                  onChange={(e) => setCodigoToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-base font-extrabold tracking-widest text-center focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={carregando}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm shadow-lg shadow-emerald-600/20 transition"
            >
              {carregando ? 'Validando token...' : 'Confirmar Token e Entrar'}
            </button>

            <button
              type="button"
              disabled={carregando}
              onClick={handleEnviarTokenSms}
              className="w-full py-2 text-xs font-bold text-slate-500 hover:text-slate-800"
            >
              Reenviar código SMS
            </button>
          </form>
        )}
      </div>
    </div>
  );
};