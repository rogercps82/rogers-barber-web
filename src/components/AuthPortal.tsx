import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  Play,
  Shield,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import {
  bootstrapLocalPreviewOwner,
  getPasswordStrength,
  getRemainingCooldownSeconds,
  hasLocalOwnerConfigured,
  isSupabaseAuthActive,
  registerClientAccount,
  requestPasswordRecovery,
  signInWithEmail,
  updateRecoveredPassword,
  validateEmail,
} from '../data/authService';
import { AuthUserProfile } from '../data/authTypes';
import { useAppStore } from '../data/appStore';
import { CrownMinimalIcon, DiamondAccent } from './LuxuryIcons';
import { BrandCrest, LUXURY_EASE, PreferencesModal } from './LuxuryUI';

type PortalView = 'choose' | 'client' | 'admin' | 'recovery-reset';
type ClientFormTab = 'login' | 'register' | 'forgot';
type AdminFormTab = 'login' | 'forgot' | 'bootstrap';

interface AuthPortalProps {
  initialView?: PortalView;
  notice?: string | null;
  onAuthenticated: (user: AuthUserProfile) => void;
  onReplaySplash: () => void;
  onRecoveryComplete?: () => void;
}

export function AuthPortal({
  initialView = 'choose',
  notice,
  onAuthenticated,
  onReplaySplash,
  onRecoveryComplete,
}: AuthPortalProps) {
  const { sfx } = useAppStore();
  // The recovery form is shown only when App.tsx has validated the one-time
  // Supabase recovery credential and explicitly passes initialView='recovery-reset'.
  // A URL path alone is never proof of an authenticated recovery session.
  const [view, setView] = useState<PortalView>(initialView);
  const [clientTab, setClientTab] = useState<ClientFormTab>('login');
  const [adminTab, setAdminTab] = useState<AdminFormTab>(() =>
    !isSupabaseAuthActive() && !hasLocalOwnerConfigured() ? 'bootstrap' : 'login'
  );
  const [prefsOpen, setPrefsOpen] = useState(false);

  // Shared UI states
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [cooldown, setCooldown] = useState(() => getRemainingCooldownSeconds());

  // Form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');

  const supabaseActive = isSupabaseAuthActive();
  const passwordStrength = getPasswordStrength(password);
  const emailValid = email.length === 0 || validateEmail(email);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      const rem = getRemainingCooldownSeconds();
      setCooldown(rem);
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const resetMessages = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const openView = (next: PortalView) => {
    resetMessages();
    setShowPassword(false);
    setShowConfirm(false);
    setPassword('');
    setConfirmPassword('');
    if (next === 'admin') {
      setAdminTab(!supabaseActive && !hasLocalOwnerConfigured() ? 'bootstrap' : 'login');
    }
    setView(next);
    sfx('switch');
  };

  const handleClientLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    const res = await signInWithEmail(email, password, 'client');
    setLoading(false);
    if (res.cooldownSeconds) setCooldown(res.cooldownSeconds);
    if (!res.ok || !res.user) {
      setErrorMsg(res.error ?? 'Falha ao entrar.');
      return;
    }
    sfx('confirm');
    onAuthenticated(res.user);
  };

  const handleClientRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (password !== confirmPassword) {
      setErrorMsg('As senhas digitadas não coincidem.');
      return;
    }
    setLoading(true);
    const res = await registerClientAccount({ fullName, email, phone, password });
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Não foi possível criar seu cadastro.');
      return;
    }
    sfx('confirm');
    if (res.user) {
      onAuthenticated(res.user);
    } else {
      setSuccessMsg(res.message ?? 'Verifique seu e-mail para confirmar o cadastro.');
      setClientTab('login');
      setPassword('');
      setConfirmPassword('');
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    const res = await signInWithEmail(email, password, 'admin');
    setLoading(false);
    if (res.cooldownSeconds) setCooldown(res.cooldownSeconds);
    if (!res.ok || !res.user) {
      setErrorMsg(res.error ?? 'Acesso negado.');
      return;
    }
    sfx('confirm');
    onAuthenticated(res.user);
  };

  const handleOwnerBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (password !== confirmPassword) {
      setErrorMsg('As senhas digitadas não coincidem.');
      return;
    }
    setLoading(true);
    const res = await bootstrapLocalPreviewOwner({ fullName, email, password });
    setLoading(false);
    if (!res.ok || !res.user) {
      setErrorMsg(res.error ?? 'Não foi possível configurar o proprietário.');
      return;
    }
    sfx('confirm');
    onAuthenticated(res.user);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    const res = await requestPasswordRecovery(email);
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Não foi possível enviar o link.');
      return;
    }
    sfx('notify');
    setSuccessMsg(res.message ?? 'Instruções enviadas.');
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (password !== confirmPassword) {
      setErrorMsg('As senhas digitadas não coincidem.');
      return;
    }
    setLoading(true);
    const res = await updateRecoveredPassword(password);
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Não foi possível atualizar a senha.');
      return;
    }
    sfx('confirm');
    setSuccessMsg('Senha atualizada com sucesso. Entre com sua nova credencial.');
    setPassword('');
    setConfirmPassword('');
    setView('client');
    setClientTab('login');
    onRecoveryComplete?.();
  };

  return (
    <div className="ambient-obsidian-bg relative flex min-h-screen flex-col overflow-x-clip bg-[#050506] text-[#F7F4EE]">
      {/* Subtle architectural background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(60% 42% at 50% 0%, rgba(226,196,128,0.09) 0%, transparent 70%), radial-gradient(40% 35% at 88% 92%, rgba(226,196,128,0.05) 0%, transparent 75%)',
        }}
      />

      {/* Compact Luxury Header */}
      <header className="relative z-20 mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:h-20 sm:px-6">
        <button
          type="button"
          onClick={() => openView('choose')}
          className="flex min-w-0 cursor-pointer items-center gap-2.5 whitespace-nowrap"
        >
          <BrandCrest size={34} />
          <span className="font-display text-sm font-bold tracking-[0.14em] text-[#F7E4B4] sm:text-base">
            ROGER&apos;S BARBER
          </span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              sfx('switch');
              onReplaySplash();
            }}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B0D]/80 px-3 text-xs font-medium text-[#C8C4BC] backdrop-blur-md transition-colors hover:border-[#E2C480]/55 hover:text-[#F7E4B4]"
          >
            <Play size={13} strokeWidth={1.8} className="text-[#E2C480]" />
            <span className="hidden sm:inline">Rever abertura</span>
            <span className="sm:hidden">Abertura</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPrefsOpen(true);
              sfx('tap');
            }}
            aria-label="Som e acessibilidade"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/[0.1] bg-[#0B0B0D]/80 text-[#A09D96] backdrop-blur-md transition-colors hover:border-[#E2C480]/55 hover:text-[#F7E4B4]"
          >
            <SlidersHorizontal size={17} strokeWidth={1.6} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 pb-12 pt-4 sm:px-6">
        {notice && (
          <div className="mb-6 flex w-full max-w-2xl items-center gap-2.5 rounded-xl border border-[#7C5A2C] bg-[#1C160C] px-4 py-3 text-xs text-[#F7E4B4]">
            <AlertCircle size={16} className="shrink-0 text-[#E2C480]" />
            <span>{notice}</span>
          </div>
        )}

        <AnimatePresence mode="wait">
          {/* =============================================================== */}
          {/* VIEW 1: ACCESS CHOICE                                           */}
          {/* =============================================================== */}
          {view === 'choose' && (
            <motion.section
              key="view-choose"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.45, ease: LUXURY_EASE }}
              className="w-full space-y-10"
            >
              <div className="flex flex-col items-center text-center">
                <BrandCrest
                  size={84}
                  showSweep
                  className="shadow-[0_24px_60px_-18px_rgba(226,196,128,0.3)]"
                />
                <div className="mt-5 flex items-center gap-3">
                  <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#E2C480]/65" />
                  <DiamondAccent size={6} className="text-[#E2C480]" />
                  <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#E2C480]/65" />
                </div>
                <h1 className="font-display mt-4 text-[clamp(1.75rem,5vw,2.6rem)] font-bold leading-tight text-[#F7F4EE] [text-wrap:balance]">
                  Selecione seu acesso
                </h1>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#A09D96]">
                  Ambientes separados para clientes e equipe administrativa, protegidos pelo mesmo
                  sistema de autenticação e permissões.
                </p>
              </div>

              <div className="grid w-full items-stretch gap-5 md:grid-cols-2 md:gap-6">
                {/* CLIENTES */}
                <button
                  type="button"
                  onClick={() => openView('client')}
                  className="surface-obsidian group flex cursor-pointer flex-col justify-between rounded-2xl p-6 text-left transition-all duration-300 hover:-translate-y-1 hover:border-[#E2C480]/45 sm:p-8"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2C480]/25 bg-[#16130D] text-[#E2C480]">
                        <CrownMinimalIcon size={22} />
                      </span>
                      <span className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#A09D96]">
                        Área do Cliente
                      </span>
                    </div>
                    <h2 className="font-display mt-6 text-2xl font-bold text-[#F7E4B4]">
                      Clientes
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#C8C4BC]">
                      Consulte serviços e barbeiros, solicite horários, acompanhe pontos do clube,
                      cupons e comprovantes.
                    </p>
                    <p className="mt-4 text-xs text-[#A09D96]">
                      Entrar na conta · Criar cadastro · Recuperar senha
                    </p>
                  </div>
                  <div className="mt-7 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#F7E4B4] transition-transform duration-200 group-hover:translate-x-1">
                    Acessar Clientes
                    <ArrowRight size={15} />
                  </div>
                </button>

                {/* ADMINISTRAÇÃO */}
                <button
                  type="button"
                  onClick={() => openView('admin')}
                  className="surface-obsidian group flex cursor-pointer flex-col justify-between rounded-2xl p-6 text-left transition-all duration-300 hover:-translate-y-1 hover:border-[#E2C480]/45 sm:p-8"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.12] bg-[#141418] text-[#E2C480]">
                        <Shield size={22} strokeWidth={1.6} />
                      </span>
                      <span className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#A09D96]">
                        Acesso Restrito
                      </span>
                    </div>
                    <h2 className="font-display mt-6 text-2xl font-bold text-[#F7F4EE]">
                      Administração
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#C8C4BC]">
                      Painel exclusivo para proprietário, barbeiros e funcionários autorizados
                      conforme permissões validadas.
                    </p>
                    <p className="mt-4 text-xs text-[#A09D96]">
                      Login administrativo · Sem cadastro público
                    </p>
                  </div>
                  <div className="mt-7 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#E2C480] transition-transform duration-200 group-hover:translate-x-1">
                    Acessar Painel ADM
                    <ArrowRight size={15} />
                  </div>
                </button>
              </div>
            </motion.section>
          )}

          {/* =============================================================== */}
          {/* VIEW 2: CLIENT AUTH FLOW                                        */}
          {/* =============================================================== */}
          {view === 'client' && (
            <motion.section
              key="view-client"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.42, ease: LUXURY_EASE }}
              className="w-full max-w-md"
            >
              <button
                type="button"
                onClick={() => openView('choose')}
                className="mb-5 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#A09D96] transition-colors hover:text-[#F7E4B4]"
              >
                <ArrowLeft size={15} />
                Voltar à escolha de acesso
              </button>

              <div className="surface-obsidian rounded-2xl p-6 sm:p-8">
                <div className="flex flex-col items-center text-center">
                  <BrandCrest size={60} />
                  <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#E2C480]">
                    Área do Cliente
                  </p>
                  <h1 className="font-display mt-1 text-2xl font-bold text-[#F7F4EE]">
                    {clientTab === 'login'
                      ? 'Entrar na conta'
                      : clientTab === 'register'
                      ? 'Criar cadastro'
                      : 'Recuperar senha'}
                  </h1>
                </div>

                {/* Segmented Tabs */}
                <div className="mt-6 grid grid-cols-3 gap-1 rounded-xl border border-white/[0.06] bg-[#0B0B0E] p-1">
                  {(
                    [
                      { id: 'login', label: 'Entrar' },
                      { id: 'register', label: 'Cadastrar' },
                      { id: 'forgot', label: 'Recuperar' },
                    ] as const
                  ).map((item) => {
                    const active = clientTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          resetMessages();
                          setClientTab(item.id);
                          sfx('tap');
                        }}
                        className={`min-h-[40px] cursor-pointer rounded-lg text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#E2C480] text-[#050506]'
                            : 'text-[#A09D96] hover:text-[#F7F4EE]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <FeedbackBanner error={errorMsg} success={successMsg} cooldown={cooldown} />

                {clientTab === 'login' && (
                  <form className="mt-5 space-y-4" onSubmit={handleClientLogin} noValidate>
                    <LuxuryInput
                      label="E-mail"
                      type="email"
                      icon={<Mail size={16} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="seu@email.com"
                      autoComplete="email"
                      invalid={!emailValid}
                      errorHint={!emailValid ? 'Digite um endereço de e-mail válido.' : undefined}
                      required
                    />
                    <LuxuryPasswordInput
                      label="Senha"
                      value={password}
                      onChange={setPassword}
                      show={showPassword}
                      onToggleShow={() => setShowPassword((v) => !v)}
                      placeholder="Sua senha"
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="submit"
                      disabled={loading || cooldown > 0}
                      className="btn-gold-luxury mt-2 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold uppercase tracking-[0.14em] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                      {cooldown > 0 ? `Aguarde ${cooldown}s` : 'Entrar como Cliente'}
                    </button>
                  </form>
                )}

                {clientTab === 'register' && (
                  <form className="mt-5 space-y-3.5" onSubmit={handleClientRegister} noValidate>
                    <LuxuryInput
                      label="Nome completo"
                      type="text"
                      icon={<User size={16} />}
                      value={fullName}
                      onChange={setFullName}
                      placeholder="Seu nome completo"
                      autoComplete="name"
                      required
                    />
                    <LuxuryInput
                      label="Telefone / WhatsApp"
                      type="tel"
                      icon={<Phone size={16} />}
                      value={phone}
                      onChange={setPhone}
                      placeholder="(11) 99999-9999"
                      autoComplete="tel"
                    />
                    <LuxuryInput
                      label="E-mail"
                      type="email"
                      icon={<Mail size={16} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="seu@email.com"
                      autoComplete="email"
                      invalid={!emailValid}
                      errorHint={!emailValid ? 'Digite um endereço de e-mail válido.' : undefined}
                      required
                    />
                    <div className="space-y-2">
                      <LuxuryPasswordInput
                        label="Criar senha"
                        value={password}
                        onChange={setPassword}
                        show={showPassword}
                        onToggleShow={() => setShowPassword((v) => !v)}
                        placeholder="Mínimo 8 caracteres"
                        autoComplete="new-password"
                        required
                      />
                      {password.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex gap-1">
                            {[1, 2, 3, 4, 5].map((lvl) => (
                              <span
                                key={lvl}
                                className={`h-1 flex-1 rounded-full transition-colors ${
                                  lvl <= passwordStrength.score
                                    ? passwordStrength.score <= 2
                                      ? 'bg-[#E97C72]'
                                      : passwordStrength.score === 3
                                      ? 'bg-[#EBB85E]'
                                      : 'bg-[#79CFA0]'
                                    : 'bg-white/[0.08]'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-[11px] text-[#A09D96]">
                            Força da senha: <span className="text-[#F7E4B4]">{passwordStrength.label}</span>
                          </p>
                        </div>
                      )}
                    </div>
                    <LuxuryPasswordInput
                      label="Confirmar senha"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      show={showConfirm}
                      onToggleShow={() => setShowConfirm((v) => !v)}
                      placeholder="Repita sua senha"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-gold-luxury mt-2 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold uppercase tracking-[0.14em] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                      Criar minha conta
                    </button>
                    <p className="pt-1 text-center text-[11px] text-[#A09D96]">
                      Novas contas públicas são criadas exclusivamente com perfil de Cliente.
                    </p>
                  </form>
                )}

                {clientTab === 'forgot' && (
                  <form className="mt-5 space-y-4" onSubmit={handleForgotPassword} noValidate>
                    <p className="text-xs leading-relaxed text-[#A09D96]">
                      Informe seu e-mail cadastrado para receber o link seguro de redefinição de
                      senha.
                    </p>
                    <LuxuryInput
                      label="E-mail cadastrado"
                      type="email"
                      icon={<Mail size={16} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="seu@email.com"
                      autoComplete="email"
                      invalid={!emailValid}
                      required
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-gold-luxury inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold uppercase tracking-[0.14em] disabled:opacity-50"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                      Enviar link de recuperação
                    </button>
                  </form>
                )}
              </div>
            </motion.section>
          )}

          {/* =============================================================== */}
          {/* VIEW 3: ADMIN AUTH FLOW (NO PUBLIC REGISTRATION)                */}
          {/* =============================================================== */}
          {view === 'admin' && (
            <motion.section
              key="view-admin"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.42, ease: LUXURY_EASE }}
              className="w-full max-w-md"
            >
              <button
                type="button"
                onClick={() => openView('choose')}
                className="mb-5 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#A09D96] transition-colors hover:text-[#F7E4B4]"
              >
                <ArrowLeft size={15} />
                Voltar à escolha de acesso
              </button>

              <div className="surface-obsidian rounded-2xl p-6 sm:p-8">
                <div className="flex flex-col items-center text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E2C480]/30 bg-[#15120C] text-[#E2C480]">
                    <Shield size={26} strokeWidth={1.6} />
                  </div>
                  <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#E2C480]">
                    Acesso Restrito · Equipe
                  </p>
                  <h1 className="font-display mt-1 text-2xl font-bold text-[#F7F4EE]">
                    {adminTab === 'bootstrap'
                      ? 'Configurar Proprietário'
                      : adminTab === 'forgot'
                      ? 'Recuperar acesso ADM'
                      : 'Login Administrativo'}
                  </h1>
                  <p className="mt-1.5 text-xs text-[#A09D96]">
                    {adminTab === 'bootstrap'
                      ? 'Primeiro acesso em modo local: defina a conta do proprietário. Este formulário trava automaticamente após concluído.'
                      : 'Proprietário, barbeiros e funcionários autorizados. Sem cadastro público.'}
                  </p>
                </div>

                <FeedbackBanner error={errorMsg} success={successMsg} cooldown={cooldown} />

                {adminTab === 'bootstrap' && (
                  <form className="mt-5 space-y-3.5" onSubmit={handleOwnerBootstrap} noValidate>
                    <LuxuryInput
                      label="Nome do proprietário"
                      type="text"
                      icon={<User size={16} />}
                      value={fullName}
                      onChange={setFullName}
                      placeholder="Ex.: Roger"
                      required
                    />
                    <LuxuryInput
                      label="E-mail administrativo"
                      type="email"
                      icon={<Mail size={16} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="admin@rogersbarber.com"
                      invalid={!emailValid}
                      required
                    />
                    <LuxuryPasswordInput
                      label="Senha do proprietário"
                      value={password}
                      onChange={setPassword}
                      show={showPassword}
                      onToggleShow={() => setShowPassword((v) => !v)}
                      placeholder="Mínimo 8 caracteres"
                      autoComplete="new-password"
                      required
                    />
                    <LuxuryPasswordInput
                      label="Confirmar senha"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      show={showConfirm}
                      onToggleShow={() => setShowConfirm((v) => !v)}
                      placeholder="Repita a senha"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-gold-luxury mt-2 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold uppercase tracking-[0.14em] disabled:opacity-50"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                      Criar acesso do Proprietário
                    </button>
                  </form>
                )}

                {adminTab === 'login' && (
                  <form className="mt-5 space-y-4" onSubmit={handleAdminLogin} noValidate>
                    <LuxuryInput
                      label="E-mail corporativo"
                      type="email"
                      icon={<Mail size={16} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="equipe@rogersbarber.com"
                      autoComplete="email"
                      invalid={!emailValid}
                      required
                    />
                    <LuxuryPasswordInput
                      label="Senha"
                      value={password}
                      onChange={setPassword}
                      show={showPassword}
                      onToggleShow={() => setShowPassword((v) => !v)}
                      placeholder="Sua senha"
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="submit"
                      disabled={loading || cooldown > 0}
                      className="btn-gold-luxury mt-2 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold uppercase tracking-[0.14em] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                      {cooldown > 0 ? `Aguarde ${cooldown}s` : 'Entrar no Painel ADM'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setAdminTab('forgot');
                      }}
                      className="mx-auto block cursor-pointer pt-1 text-xs font-medium text-[#A09D96] hover:text-[#F7E4B4]"
                    >
                      Esqueci minha senha
                    </button>
                  </form>
                )}

                {adminTab === 'forgot' && (
                  <form className="mt-5 space-y-4" onSubmit={handleForgotPassword} noValidate>
                    <LuxuryInput
                      label="E-mail corporativo"
                      type="email"
                      icon={<Mail size={16} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="equipe@rogersbarber.com"
                      invalid={!emailValid}
                      required
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-gold-luxury inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold uppercase tracking-[0.14em] disabled:opacity-50"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                      Enviar link de recuperação
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setAdminTab('login');
                      }}
                      className="mx-auto block cursor-pointer text-xs font-medium text-[#A09D96] hover:text-[#F7E4B4]"
                    >
                      Voltar ao login administrativo
                    </button>
                  </form>
                )}
              </div>
            </motion.section>
          )}

          {/* =============================================================== */}
          {/* VIEW 4: PASSWORD RECOVERY CALLBACK                              */}
          {/* =============================================================== */}
          {view === 'recovery-reset' && (
            <motion.section
              key="view-recovery"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.42, ease: LUXURY_EASE }}
              className="w-full max-w-md"
            >
              <div className="surface-obsidian rounded-2xl p-6 sm:p-8">
                <div className="flex flex-col items-center text-center">
                  <KeyRound size={28} className="text-[#E2C480]" />
                  <h1 className="font-display mt-3 text-2xl font-bold text-[#F7F4EE]">
                    Definir nova senha
                  </h1>
                </div>
                <FeedbackBanner error={errorMsg} success={successMsg} cooldown={0} />
                <form className="mt-5 space-y-4" onSubmit={handlePasswordReset} noValidate>
                  <LuxuryPasswordInput
                    label="Nova senha"
                    value={password}
                    onChange={setPassword}
                    show={showPassword}
                    onToggleShow={() => setShowPassword((v) => !v)}
                    placeholder="Mínimo 8 caracteres"
                    autoComplete="new-password"
                    required
                  />
                  <LuxuryPasswordInput
                    label="Confirmar nova senha"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    show={showConfirm}
                    onToggleShow={() => setShowConfirm((v) => !v)}
                    placeholder="Repita a nova senha"
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-gold-luxury inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold uppercase tracking-[0.14em]"
                  >
                    {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                    Salvar nova senha
                  </button>
                </form>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Honest connection status footer */}
        <footer className="mt-10 max-w-xl text-center text-[11px] leading-relaxed text-[#8E8A82]">
          {supabaseActive
            ? 'Autenticação conectada ao Supabase Auth com validação de perfil e políticas RLS no servidor.'
            : 'Modo local de pré-visualização: variáveis VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY não estão configuradas neste ambiente. As senhas de teste são armazenadas apenas como hash local.'}
        </footer>
      </main>

      <PreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} />
    </div>
  );
}

function FeedbackBanner({
  error,
  success,
  cooldown,
}: {
  error: string | null;
  success: string | null;
  cooldown: number;
}) {
  if (!error && !success && cooldown <= 0) return null;
  return (
    <div className="mt-4 space-y-2">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#7C403B] bg-[#241312] p-3 text-xs leading-relaxed text-[#F5C7C2]"
        >
          <AlertCircle size={15} className="mt-0.5 shrink-0 text-[#E97C72]" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[#3E6D50] bg-[#13241A] p-3 text-xs leading-relaxed text-[#CDEFD9]"
        >
          <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#79CFA0]" />
          <span>{success}</span>
        </div>
      )}
    </div>
  );
}

function LuxuryInput({
  label,
  type,
  icon,
  value,
  onChange,
  placeholder,
  autoComplete,
  invalid,
  errorHint,
  required,
}: {
  label: string;
  type: string;
  icon: React.ReactNode;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  autoComplete?: string;
  invalid?: boolean;
  errorHint?: string;
  required?: boolean;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-[#C8C4BC]">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A09D96]">
          {icon}
        </span>
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          className={`h-12 w-full rounded-xl border bg-[#0B0B0E] pl-10 pr-4 text-sm text-[#F7F4EE] placeholder-[#6E6B66] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] transition-all focus:outline-none ${
            invalid
              ? 'border-[#8C4540] focus:border-[#E97C72]'
              : 'border-white/[0.12] focus:border-[#E2C480] focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_0_0_2px_rgba(226,196,128,0.18)]'
          }`}
        />
      </div>
      {errorHint && <span className="block text-[11px] text-[#E97C72]">{errorHint}</span>}
    </label>
  );
}

function LuxuryPasswordInput({
  label,
  value,
  onChange,
  show,
  onToggleShow,
  placeholder,
  autoComplete,
  required,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  show: boolean;
  onToggleShow: () => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-[#C8C4BC]">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A09D96]">
          <Lock size={16} />
        </span>
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#0B0B0E] pl-10 pr-12 text-sm text-[#F7F4EE] placeholder-[#6E6B66] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] transition-all focus:border-[#E2C480] focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_0_0_2px_rgba(226,196,128,0.18)] focus:outline-none"
        />
        <button
          type="button"
          onClick={onToggleShow}
          aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
          className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#A09D96] transition-colors hover:text-[#F7E4B4]"
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </label>
  );
}
