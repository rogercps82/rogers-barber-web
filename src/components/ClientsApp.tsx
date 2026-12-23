import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Calendar,
  Check,
  Copy,
  Gift,
  Home,
  LogOut,
  Receipt,
  Send,
  SlidersHorizontal,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  AppointmentItem,
  BRAND_ASSETS,
  computeAvailableSlots,
  formatCurrency,
  formatDateBr,
  getServiceImage,
  useAppStore,
} from '../data/appStore';
import { AuthUserProfile } from '../data/authTypes';
import {
  AnimatedNumber,
  BrandCrest,
  EnvironmentNote,
  GradientFade,
  LUXURY_EASE,
  MaskLine,
  PreferencesModal,
  ScrollItem,
  SectionHeader,
  SpotlightCard,
  StatusText,
} from './LuxuryUI';
import {
  CrownMinimalIcon,
  ShearsMinimalIcon,
} from './LuxuryIcons';

type ClientTab = 'home' | 'services' | 'barbers' | 'booking' | 'club' | 'profile';

const WEEKDAY_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function formatShortDaysOff(days: number[]): string {
  if (days.length === 0) return 'Todos os dias';
  return `Folga: ${days.map((d) => WEEKDAY_NAMES[d]).join(', ')}`;
}

export function ClientsApp({
  onSwitchToAdmin,
  authUser,
  onSignOut,
  isOwnerPreview = false,
}: {
  onSwitchToAdmin: () => void;
  authUser?: AuthUserProfile | null;
  onSignOut?: () => void;
  isOwnerPreview?: boolean;
}) {
  const {
    state,
    currentClient,
    sfx,
    loginClient,
    registerClient,
    logoutClient,
    updateClientProfile,
    requestAppointment,
    respondToProposal,
    cancelAppointmentClient,
    redeemReward,
    markNotificationsRead,
  } = useAppStore();

  const [tab, setTab] = useState<ClientTab>('home');
  const [preselectedServiceId, setPreselectedServiceId] = useState<string>('');
  const [preselectedBarberId, setPreselectedBarberId] = useState<string | 'any'>('any');
  const [notifOpen, setNotifOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Booking form state
  const tomorrowIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }, []);

  const activeServices = state.services.filter((s) => s.active);
  const activeBarbers = state.barbers.filter((b) => b.active);

  const [bookServiceId, setBookServiceId] = useState(activeServices[0]?.id ?? '');
  const [bookBarberId, setBookBarberId] = useState<string | 'any'>('any');
  const [bookDate, setBookDate] = useState(tomorrowIso);
  const [bookTime, setBookTime] = useState('');
  const [bookCoupon, setBookCoupon] = useState('');
  const [bookNotes, setBookNotes] = useState('');
  const [bookFeedback, setBookFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Auth / Profile edit state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loginEmail, setLoginEmail] = useState('lucas.demo@rogersbarber.local');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regBirth, setRegBirth] = useState('');
  const [authError, setAuthError] = useState('');

  const [editingProfile, setEditingProfile] = useState(false);
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profBirth, setProfBirth] = useState('');
  const [profNotes, setProfNotes] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [receiptApt, setReceiptApt] = useState<AppointmentItem | null>(null);
  const [clubMsg, setClubMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const effectiveServiceId =
    preselectedServiceId && activeServices.some((s) => s.id === preselectedServiceId)
      ? preselectedServiceId
      : activeServices.some((s) => s.id === bookServiceId)
      ? bookServiceId
      : activeServices[0]?.id ?? '';

  const effectiveBarberId =
    preselectedBarberId !== 'any' && activeBarbers.some((b) => b.id === preselectedBarberId)
      ? preselectedBarberId
      : bookBarberId;

  const selectedService = activeServices.find((s) => s.id === effectiveServiceId) ?? null;

  const availableSlots = useMemo(() => {
    if (!selectedService) return [];
    return computeAvailableSlots(state, bookDate, selectedService.durationMinutes, effectiveBarberId);
  }, [state, bookDate, selectedService, effectiveBarberId]);

  const clientNotifications = state.notifications.filter((n) => {
    if (n.recipientId) return n.recipientId === currentClient?.id;
    return n.audience === 'client' || n.audience === 'both';
  });
  const unreadCount = clientNotifications.filter((n) =>
    n.recipientId ? !n.read : !(n.readBy?.includes(currentClient?.id ?? '') || n.read)
  ).length;

  const myAppointments = useMemo(() => {
    if (!currentClient) return [];
    return state.appointments
      .filter((a) => a.clientId === currentClient.id)
      .sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
  }, [state.appointments, currentClient]);

  const myPayments = myAppointments.filter((a) => a.status === 'Concluído');
  const myRedemptions = currentClient
    ? state.redeemedRewards.filter((r) => r.clientId === currentClient.id)
    : [];

  const goBook = (serviceId?: string, barberId?: string | 'any') => {
    if (serviceId) {
      setPreselectedServiceId(serviceId);
      setBookServiceId(serviceId);
    }
    if (barberId) {
      setPreselectedBarberId(barberId);
      setBookBarberId(barberId);
    }
    setBookTime('');
    setBookFeedback(null);
    setTab('booking');
    sfx('tap');
  };

  const handleCopy = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedText(text);
    sfx('tap');
    window.setTimeout(() => setCopiedText(null), 1800);
  };

  const couponPreview = useMemo(() => {
    if (!selectedService || !bookCoupon.trim()) return null;
    const clean = bookCoupon.trim().toUpperCase();
    const c = state.coupons.find(
      (cp) => cp.code.toUpperCase() === clean && cp.active && cp.expiresAt >= new Date().toISOString().slice(0, 10)
    );
    if (!c) return { valid: false, message: 'Cupom não encontrado ou expirado.', discount: 0 };
    if (selectedService.price < c.minSpend) {
      return {
        valid: false,
        message: `Valor mínimo: ${formatCurrency(c.minSpend)}.`,
        discount: 0,
      };
    }
    const discount =
      c.discountType === 'percent'
        ? Number(((selectedService.price * c.discountValue) / 100).toFixed(2))
        : Math.min(selectedService.price, c.discountValue);
    return {
      valid: true,
      message: `${c.code} aplicado (-${formatCurrency(discount)})`,
      discount,
    };
  }, [bookCoupon, selectedService, state.coupons]);

  const handleBookingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService || !bookTime) {
      setBookFeedback({ type: 'err', text: 'Selecione um horário disponível antes de enviar.' });
      sfx('error');
      return;
    }
    const result = requestAppointment({
      serviceId: selectedService.id,
      barberId: effectiveBarberId,
      date: bookDate,
      time: bookTime,
      couponCode: bookCoupon,
      notes: bookNotes,
    });
    if (result.ok) {
      setBookFeedback({
        type: 'ok',
        text: `Solicitação enviada para aprovação! Serviço: ${selectedService.name} em ${formatDateBr(bookDate)} às ${bookTime}. Você será notificado assim que o ADM ou barbeiro aprovar.`,
      });
      setBookTime('');
      setBookCoupon('');
      setBookNotes('');
    } else {
      setBookFeedback({ type: 'err', text: result.error ?? 'Não foi possível enviar a solicitação.' });
    }
  };

  const navItems: { id: ClientTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Início', icon: <Home size={18} strokeWidth={1.5} /> },
    { id: 'services', label: 'Serviços', icon: <ShearsMinimalIcon size={18} /> },
    { id: 'barbers', label: 'Barbeiros', icon: <Users size={18} strokeWidth={1.5} /> },
    { id: 'booking', label: 'Agendar', icon: <Calendar size={18} strokeWidth={1.5} /> },
    { id: 'club', label: 'Clube', icon: <CrownMinimalIcon size={18} /> },
    { id: 'profile', label: 'Perfil', icon: <User size={18} strokeWidth={1.5} /> },
  ];

  // Quick horizontal date strip (next 14 days)
  const upcomingDates = useMemo(() => {
    const list: { iso: string; weekday: string; day: string; closed: boolean }[] = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const closed =
        state.settings.closedWeekdays.includes(d.getDay()) ||
        state.settings.holidays.includes(iso);
      list.push({
        iso,
        weekday: WEEKDAY_NAMES[d.getDay()],
        day: String(d.getDate()).padStart(2, '0'),
        closed,
      });
    }
    return list;
  }, [state.settings.closedWeekdays, state.settings.holidays]);

  return (
    <div className="ambient-obsidian-bg flex min-h-screen flex-col overflow-x-clip bg-[#050506] text-[#F7F4EE]">
      {/* Single clean Top Bar (3 zones) */}
      <header className="no-print sticky top-0 z-30 border-b border-white/[0.08] bg-[#050506]/82 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:h-[68px] sm:gap-6 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setTab('home');
              sfx('switch');
            }}
            className="flex min-w-0 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap sm:gap-3"
          >
            <BrandCrest size={34} className="sm:h-[38px] sm:w-[38px]" />
            <span className="font-display text-[13px] font-bold tracking-[0.06em] text-[#F7E4B4] sm:text-lg sm:tracking-[0.11em]">
              ROGER&apos;S BARBER
            </span>
          </button>

          {/* Zone 2: Desktop Navigation Links with sliding layoutId underline */}
          <nav className="hidden items-center gap-6 md:flex">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    sfx('switch');
                  }}
                  className={`relative cursor-pointer py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-[#F7E4B4]' : 'text-[#A09D96] hover:text-[#F7F4EE]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="client-nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#E2C480] via-[#F7E4B4] to-[#E2C480]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Action + Compact Utility Triggers */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(true);
                markNotificationsRead('client', currentClient?.id);
                sfx('notify');
              }}
              aria-label="Notificações"
              className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#A09D96] transition-colors hover:bg-[#151519] hover:text-[#F7E4B4]"
            >
              <Bell size={18} strokeWidth={1.5} />
              {unreadCount > 0 && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E2C480] px-1 text-[10px] font-bold text-[#050506] tabular-nums"
                >
                  {unreadCount}
                </motion.span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setPrefsOpen(true);
                sfx('tap');
              }}
              aria-label="Som e acessibilidade"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#A09D96] transition-colors hover:bg-[#151519] hover:text-[#F7E4B4]"
            >
              <SlidersHorizontal size={18} strokeWidth={1.5} />
            </button>
            {isOwnerPreview && (
              <button
                type="button"
                onClick={onSwitchToAdmin}
                className="min-h-[38px] shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/[0.14] bg-[#0E0E11] px-2.5 text-[11px] font-semibold text-[#F7E4B4] transition-all hover:border-[#E2C480] hover:bg-[#1D1D22] sm:min-h-[40px] sm:px-3.5 sm:text-xs"
              >
                <span className="sm:hidden">ADM</span>
                <span className="hidden sm:inline">Voltar ao ADM</span>
              </button>
            )}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sair da conta"
                title="Sair"
                className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.1] bg-[#0E0E11] px-2.5 text-[11px] font-semibold text-[#A09D96] transition-all hover:border-[#E2C480]/50 hover:text-[#F7F4EE] sm:min-h-[40px] sm:px-3 sm:text-xs"
              >
                <LogOut size={15} strokeWidth={1.6} />
                <span className="hidden sm:inline">Sair</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content with smooth opacity-gradient view transitions */}
      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 pb-24 pt-8 sm:px-6 sm:pt-10 md:pb-16">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            className="w-full min-w-0"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.42, ease: LUXURY_EASE }}
          >
        {/* HOME */}
        {tab === 'home' && (
          <div className="space-y-14 sm:space-y-20">
            {/* Editorial split 2-column hero — individual text, value & photo choreography */}
            <section className="grid w-full min-w-0 items-center gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="flex min-w-0 flex-col justify-center space-y-5 sm:space-y-6 lg:col-span-6">
                <ScrollItem variant="hero" kind="text" exitDirection="left" index={0}>
                  <GradientFade delay={0.04} y={10} duration={0.65}>
                    <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#E2C480] sm:text-[11px] sm:tracking-[0.26em]">
                      <span className="h-px w-6 shrink-0 bg-[#E2C480]/75 sm:w-8" />
                      <span>Alta Barbearia · Experiência Exclusiva</span>
                    </div>
                  </GradientFade>
                </ScrollItem>

                <ScrollItem variant="hero" kind="text" exitDirection="left" index={1}>
                  <h1 className="font-display text-[clamp(1.85rem,6.5vw,3.25rem)] font-bold leading-[1.12] tracking-[0.01em] text-[#F7F4EE]">
                    <MaskLine delay={0.08}>O ritual do homem</MaskLine>
                    <MaskLine delay={0.18}>que valoriza</MaskLine>
                    <MaskLine delay={0.28} className="text-[#F7E4B4]">
                      cada detalhe.
                    </MaskLine>
                  </h1>
                </ScrollItem>

                <ScrollItem variant="hero" kind="text" exitDirection="left" index={2}>
                  <GradientFade delay={0.32} y={14} duration={0.78}>
                    <p className="max-w-lg text-sm leading-[1.7] text-[#A09D96] sm:text-[15px]">
                      Precisão técnica, toalha quente e ambiente arquitetônico exclusivo. Solicite
                      seu horário com aprovação direta da nossa equipe e acumule benefícios no
                      Clube Roger&apos;s.
                    </p>
                  </GradientFade>
                </ScrollItem>

                <ScrollItem variant="hero" kind="card" exitDirection="left" index={3}>
                  <GradientFade delay={0.4} y={14} duration={0.75}>
                    <div className="flex flex-col items-stretch gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                      <button
                        type="button"
                        onClick={() => goBook()}
                        className="btn-gold-luxury inline-flex min-h-[50px] cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-xl px-7 text-sm font-bold"
                      >
                        <Calendar size={17} strokeWidth={1.7} />
                        Reservar horário
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTab('services');
                          sfx('switch');
                        }}
                        className="inline-flex min-h-[50px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/[0.12] bg-[#0E0E11]/80 px-6 text-sm font-semibold text-[#F7F4EE] transition-colors hover:border-[#E2C480]/55 hover:text-[#F7E4B4]"
                      >
                        Ver serviços
                      </button>
                    </div>
                  </GradientFade>
                </ScrollItem>

                {/* Crisp responsive hairline service bar — each value animates individually */}
                <dl className="grid grid-cols-1 gap-3 border-t border-white/[0.08] pt-5 min-[420px]:grid-cols-3 sm:gap-4 sm:pt-6">
                  <ScrollItem variant="hero" kind="value" exitDirection="left" index={1}>
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                      Funcionamento
                    </dt>
                    <dd className="mt-1 text-xs font-semibold tabular-nums text-[#F7F4EE] sm:text-sm">
                      {state.settings.openTime}–{state.settings.closeTime}
                    </dd>
                  </ScrollItem>
                  <ScrollItem variant="hero" kind="value" exitDirection="left" index={2}>
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                      Equipe
                    </dt>
                    <dd className="mt-1 text-xs font-semibold tabular-nums text-[#F7F4EE] sm:text-sm">
                      {activeBarbers.length} mestres
                    </dd>
                  </ScrollItem>
                  <ScrollItem variant="hero" kind="value" exitDirection="left" index={3}>
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                      Cancelamento
                    </dt>
                    <dd className="mt-1 text-xs font-semibold tabular-nums text-[#F7F4EE] sm:text-sm">
                      Até {state.settings.cancellationHoursLimit}h antes
                    </dd>
                  </ScrollItem>
                </dl>
              </div>

              <ScrollItem
                variant="hero"
                kind="card"
                exitDirection="right"
                index={1}
                className="lg:col-span-6"
              >
                <GradientFade
                  delay={0.14}
                  duration={0.92}
                  y={22}
                  className="relative min-h-[260px] overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0E0E11] shadow-[0_36px_80px_-28px_rgba(0,0,0,0.95)] sm:min-h-[340px] lg:min-h-[460px]"
                >
                  <img
                    src={BRAND_ASSETS.hero}
                    alt="Interior arquitetônico Roger's Barber"
                    referrerPolicy="no-referrer"
                    className="animate-ken-burns h-full w-full object-cover lg:absolute lg:inset-0"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#050506]/92 via-[#050506]/20 to-transparent" />
                  <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#F7E4B4]/45 to-transparent" />
                  <div className="absolute bottom-5 left-5 right-5 border-t border-white/[0.12] pt-3.5 sm:bottom-6 sm:left-6 sm:right-6 sm:pt-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#E2C480]">
                      Lounge Principal
                    </p>
                    <p className="font-display mt-1 text-lg font-bold text-[#F7F4EE] sm:text-xl">
                      Seu estilo. Sua assinatura.
                    </p>
                    <p className="mt-0.5 text-xs text-[#C8C4BC]">{state.settings.address}</p>
                  </div>
                </GradientFade>
              </ScrollItem>
            </section>

            {/* Full-width hairline metrics strip — each metric & value animates individually */}
            <section className="grid divide-y divide-white/[0.08] border-y border-white/[0.08] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <ScrollItem kind="value" exitDirection="left" index={0} className="py-5 sm:py-6 sm:pr-8">
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#A09D96]">
                  Saldo Clube Roger&apos;s
                </p>
                <p className="font-display mt-2 text-2xl font-bold text-[#F7E4B4] sm:text-3xl">
                  {currentClient ? (
                    <AnimatedNumber
                      value={currentClient.loyaltyPoints}
                      format={(n) => `${Math.round(n)} pts`}
                    />
                  ) : (
                    'Entre para ver'
                  )}
                </p>
              </ScrollItem>
              <ScrollItem kind="value" exitDirection="right" index={1} className="py-5 sm:px-8 sm:py-6">
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#A09D96]">
                  Agendamentos ativos
                </p>
                <p className="font-display mt-2 text-2xl font-bold text-[#F7F4EE] sm:text-3xl">
                  <AnimatedNumber
                    value={
                      myAppointments.filter(
                        (a) =>
                          a.status === 'Pendente' ||
                          a.status === 'Confirmado' ||
                          a.status === 'Aguardando cliente'
                      ).length
                    }
                  />
                </p>
              </ScrollItem>
              <ScrollItem kind="value" exitDirection="left" index={2} className="py-5 sm:py-6 sm:pl-8">
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#A09D96]">
                  Cupom disponível
                </p>
                <p className="font-display mt-2 text-2xl font-bold tracking-wider text-[#F7E4B4] sm:text-3xl">
                  {state.coupons.find((c) => c.active)?.code ?? 'Consulte o Clube'}
                </p>
              </ScrollItem>
            </section>

            {/* Featured Services — heading & EACH service card animate independently */}
            <section className="space-y-7">
              <ScrollItem kind="text" exitDirection="left">
                <SectionHeader
                  eyebrow="Curadoria"
                  title="Menu de cuidados"
                  description="Valores e duração sincronizados diretamente com o painel administrativo."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setTab('services');
                        sfx('switch');
                      }}
                      className="cursor-pointer whitespace-nowrap border-b border-[#E2C480]/50 pb-0.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#E2C480] transition-colors hover:border-[#F7E4B4] hover:text-[#F7E4B4]"
                    >
                      Ver todos os serviços
                    </button>
                  }
                />
              </ScrollItem>

              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
                {activeServices.slice(0, 3).map((srv, idx) => {
                  const img = getServiceImage(srv.imageKey);
                  return (
                    <ScrollItem
                      key={srv.id}
                      kind="card"
                      exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                      index={idx}
                      className="h-full"
                    >
                      <SpotlightCard className="flex h-full flex-col rounded-2xl">
                        <div className="aspect-[16/10] w-full overflow-hidden bg-[#151519]">
                          {img ? (
                            <img
                              src={img}
                              alt={srv.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-[#E2C480]">
                              <ShearsMinimalIcon size={36} />
                            </div>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col p-5 sm:p-6">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                            {srv.category} · {srv.durationMinutes} min
                          </p>
                          <div className="mt-2 flex items-baseline justify-between gap-3">
                            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
                              {srv.name}
                            </h3>
                            <span className="shrink-0 text-sm font-bold tabular-nums text-[#F7E4B4]">
                              {formatCurrency(srv.price)}
                            </span>
                          </div>
                          <p className="mt-3 flex-1 text-sm leading-relaxed text-[#C8C4BC]">
                            {srv.description}
                          </p>
                          <button
                            type="button"
                            onClick={() => goBook(srv.id)}
                            className="mt-6 min-h-[44px] w-full cursor-pointer rounded-xl border border-white/[0.12] text-xs font-bold uppercase tracking-[0.12em] text-[#F7E4B4] transition-all hover:border-[#E2C480] hover:bg-[#E2C480] hover:text-[#050506]"
                          >
                            Agendar serviço
                          </button>
                        </div>
                      </SpotlightCard>
                    </ScrollItem>
                  );
                })}
              </div>
            </section>

            {/* Barbers preview — heading & EACH barber card animate independently */}
            <section className="space-y-7">
              <ScrollItem kind="text" exitDirection="right">
                <SectionHeader
                  eyebrow="Especialistas"
                  title="Nossa equipe"
                  description="Escolha seu barbeiro de confiança ou deixe o sistema selecionar o próximo horário livre."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setTab('barbers');
                        sfx('switch');
                      }}
                      className="cursor-pointer whitespace-nowrap border-b border-[#E2C480]/50 pb-0.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#E2C480] transition-colors hover:border-[#F7E4B4] hover:text-[#F7E4B4]"
                    >
                      Ver perfis completos
                    </button>
                  }
                />
              </ScrollItem>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
                {activeBarbers.map((barber, idx) => (
                  <ScrollItem
                    key={barber.id}
                    kind="card"
                    exitDirection={idx % 2 === 0 ? 'right' : 'left'}
                    index={idx}
                  >
                    <button
                      type="button"
                      onClick={() => goBook(undefined, barber.id)}
                      className="block w-full cursor-pointer text-left"
                    >
                      <SpotlightCard className="flex items-center gap-4 rounded-2xl p-4 sm:p-5">
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E2C480]/25 bg-[#151519]">
                          {barber.imageUrl ? (
                            <img
                              src={barber.imageUrl}
                              alt={barber.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-[#E2C480]">
                              {barber.initials}
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate font-display text-base font-bold text-[#F7F4EE]">
                            {barber.name}
                          </h3>
                          <p className="truncate text-xs font-medium text-[#E2C480]">
                            {barber.title}
                          </p>
                          <p className="mt-1 text-xs tabular-nums text-[#A09D96]">
                            {barber.workStart}–{barber.workEnd}
                          </p>
                        </div>
                      </SpotlightCard>
                    </button>
                  </ScrollItem>
                ))}
              </div>
            </section>

            <ScrollItem kind="text" variant="enterOnly">
              <EnvironmentNote text="Modo local sincronizado: agendamentos criados aqui aparecem instantaneamente no Painel ADM (inclusive entre abas do navegador). Credenciais Supabase ainda não foram configuradas neste ambiente." />
            </ScrollItem>
          </div>
        )}

        {/* SERVICES */}
        {tab === 'services' && (
          <div className="space-y-8">
            <ScrollItem variant="hero" kind="text" exitDirection="left">
              <SectionHeader
                eyebrow="Menu Completo"
                title="Serviços e Rituais"
                description="Escolha o atendimento desejado. Alterações de preços feitas no ADM refletem aqui na hora."
              />
            </ScrollItem>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              {activeServices.map((srv, idx) => {
                const img = getServiceImage(srv.imageKey);
                return (
                  <ScrollItem
                    key={srv.id}
                    kind="card"
                    exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                    index={idx}
                    className="h-full"
                  >
                    <SpotlightCard className="flex h-full flex-col overflow-hidden rounded-2xl sm:flex-row">
                      <div className="aspect-[16/10] w-full shrink-0 overflow-hidden bg-[#151519] sm:aspect-auto sm:w-48">
                        {img ? (
                          <img
                            src={img}
                            alt={srv.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[#E2C480]">
                            <ShearsMinimalIcon size={32} />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col p-5 sm:p-6">
                        <ScrollItem kind="text" exitDirection={idx % 2 === 0 ? 'left' : 'right'} index={idx} className="flex-1">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                            {srv.category} · {srv.durationMinutes} min
                          </p>
                          <div className="mt-1.5 flex items-baseline justify-between gap-3">
                            <h2 className="font-display text-lg font-bold text-[#F7F4EE]">
                              {srv.name}
                            </h2>
                            <ScrollItem
                              kind="value"
                              exitDirection={idx % 2 === 0 ? 'right' : 'left'}
                              index={idx + 1}
                              className="shrink-0"
                            >
                              <span className="text-base font-bold tabular-nums text-[#F7E4B4]">
                                {formatCurrency(srv.price)}
                              </span>
                            </ScrollItem>
                          </div>
                          <p className="mt-3 text-sm leading-relaxed text-[#C8C4BC]">
                            {srv.description}
                          </p>
                        </ScrollItem>
                        <button
                          type="button"
                          onClick={() => goBook(srv.id)}
                          className="btn-gold-luxury mt-5 min-h-[44px] w-full cursor-pointer rounded-xl text-xs font-bold uppercase tracking-[0.12em]"
                        >
                          Escolher horário
                        </button>
                      </div>
                    </SpotlightCard>
                  </ScrollItem>
                );
              })}
            </div>
          </div>
        )}

        {/* BARBERS */}
        {tab === 'barbers' && (
          <div className="space-y-8">
            <ScrollItem variant="hero" kind="text" exitDirection="left">
              <SectionHeader
                eyebrow="Especialistas"
                title="Mestres Barbeiros"
                description="Conheça as especialidades e disponibilidade de cada profissional."
              />
            </ScrollItem>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
              {activeBarbers.map((b, idx) => (
                <ScrollItem
                  key={b.id}
                  kind="card"
                  exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                  index={idx}
                  className="h-full"
                >
                  <SpotlightCard className="flex h-full flex-col rounded-2xl">
                    <div className="aspect-[4/5] w-full overflow-hidden bg-[#151519]">
                      {b.imageUrl ? (
                        <img
                          src={b.imageUrl}
                          alt={b.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#1D1D22] to-[#0A0A0C]">
                          <span className="font-display text-5xl font-bold text-[#E2C480]">
                            {b.initials}
                          </span>
                          <span className="mt-2 text-xs text-[#A09D96]">Retrato em preparação</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col p-5 sm:p-6">
                      <ScrollItem kind="text" exitDirection={idx % 2 === 0 ? 'left' : 'right'} index={idx} className="flex-1">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#E2C480]">
                          {b.title}
                        </p>
                        <h2 className="font-display mt-1 text-xl font-bold text-[#F7F4EE]">
                          {b.name}
                        </h2>
                        <p className="mt-3 text-sm leading-relaxed text-[#C8C4BC]">{b.bio}</p>
                      </ScrollItem>
                      <div className="mt-5 space-y-1 border-t border-white/[0.08] pt-4 text-xs text-[#A09D96]">
                        <p>{b.specialties.join(' · ')}</p>
                        <p className="tabular-nums">
                          {b.workStart}–{b.workEnd} · {formatShortDaysOff(b.daysOff)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => goBook(undefined, b.id)}
                        className="mt-5 min-h-[44px] w-full cursor-pointer rounded-xl border border-white/[0.12] text-xs font-bold uppercase tracking-[0.1em] text-[#F7E4B4] transition-all hover:border-[#E2C480] hover:bg-[#E2C480] hover:text-[#050506]"
                      >
                        Agendar com {b.name.split(' ')[0]}
                      </button>
                    </div>
                  </SpotlightCard>
                </ScrollItem>
              ))}
            </div>
          </div>
        )}

        {/* BOOKING */}
        {tab === 'booking' && (
          <div className="grid w-full min-w-0 gap-8 lg:grid-cols-12 lg:gap-10">
            <form
              onSubmit={handleBookingSubmit}
              className="w-full min-w-0 space-y-8 lg:col-span-8"
            >
              <ScrollItem variant="hero" kind="text" exitDirection="left">
                <SectionHeader
                  eyebrow="Reserva"
                  title="Agendar horário"
                  description="Toda solicitação passa por aprovação do ADM ou barbeiro antes de ser confirmada."
                />
              </ScrollItem>

              {!currentClient && (
                <ScrollItem kind="card" exitDirection="right" className="w-full min-w-0">
                  <div className="surface-obsidian rounded-2xl p-5">
                    <p className="text-sm text-[#F7F4EE]">
                      Para enviar uma solicitação de agendamento, acesse ou crie seu perfil na aba{' '}
                      <button
                        type="button"
                        onClick={() => setTab('profile')}
                        className="cursor-pointer font-bold text-[#F7E4B4] underline"
                      >
                        Perfil
                      </button>
                      .
                    </p>
                  </div>
                </ScrollItem>
              )}

              {/* Step 1: Service — each heading & service card animates individually */}
              <div className="w-full min-w-0 space-y-3">
                <ScrollItem kind="text" exitDirection="left">
                  <h2 className="text-sm font-semibold text-[#F7E4B4]">01. Escolha o serviço</h2>
                </ScrollItem>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  {activeServices.map((srv, idx) => {
                    const selected = srv.id === effectiveServiceId;
                    return (
                      <ScrollItem
                        key={srv.id}
                        kind="card"
                        exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                        index={idx}
                        className="min-w-0"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setPreselectedServiceId(srv.id);
                            setBookServiceId(srv.id);
                            setBookTime('');
                            setBookFeedback(null);
                            sfx('tap');
                          }}
                          className={`flex min-h-[64px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border p-4 text-left transition-colors ${
                            selected
                              ? 'border-[#E2C480] bg-[#1B1812]'
                              : 'border-white/[0.08] bg-[#121216] hover:border-[#E2C480]/55'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#F7F4EE]">{srv.name}</div>
                            <div className="mt-0.5 text-xs text-[#A09D96]">
                              {srv.durationMinutes} min
                            </div>
                          </div>
                          <ScrollItem kind="value" exitDirection={idx % 2 === 0 ? 'right' : 'left'} index={idx + 1} className="shrink-0">
                            <div className="text-sm font-bold text-[#F7E4B4] tabular-nums">
                              {formatCurrency(srv.price)}
                            </div>
                          </ScrollItem>
                        </button>
                      </ScrollItem>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Barber — each heading & barber button animates individually */}
              <div className="w-full min-w-0 space-y-3">
                <ScrollItem kind="text" exitDirection="right">
                  <h2 className="text-sm font-semibold text-[#F7E4B4]">02. Profissional</h2>
                </ScrollItem>
                <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
                  <ScrollItem kind="card" exitDirection="left" index={0} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreselectedBarberId('any');
                        setBookBarberId('any');
                        setBookTime('');
                        sfx('tap');
                      }}
                      className={`min-h-[52px] w-full cursor-pointer rounded-xl border px-4 text-left text-sm font-semibold transition-colors ${
                        effectiveBarberId === 'any'
                          ? 'border-[#E2C480] bg-[#1B1812] text-[#F7E4B4]'
                          : 'border-white/[0.08] bg-[#121216] text-[#C8C4BC] hover:border-[#E2C480]/55'
                      }`}
                    >
                      Qualquer profissional disponível
                    </button>
                  </ScrollItem>
                  {activeBarbers.map((b, idx) => (
                    <ScrollItem
                      key={b.id}
                      kind="card"
                      exitDirection={(idx + 1) % 2 === 0 ? 'left' : 'right'}
                      index={idx + 1}
                      className="min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPreselectedBarberId(b.id);
                          setBookBarberId(b.id);
                          setBookTime('');
                          sfx('tap');
                        }}
                        className={`min-h-[52px] w-full cursor-pointer rounded-xl border px-4 text-left transition-colors ${
                          effectiveBarberId === b.id
                            ? 'border-[#E2C480] bg-[#1B1812]'
                            : 'border-white/[0.08] bg-[#121216] hover:border-[#E2C480]/55'
                        }`}
                      >
                        <div className="text-sm font-semibold text-[#F7F4EE]">{b.name}</div>
                        <div className="text-xs text-[#A09D96]">{b.title}</div>
                      </button>
                    </ScrollItem>
                  ))}
                </div>
              </div>

              {/* Step 3: Visual Calendar — constrained with w-full min-w-0 max-w-full to prevent grid blowout */}
              <div className="w-full min-w-0 max-w-full space-y-3">
                <ScrollItem kind="text" exitDirection="left" className="w-full min-w-0 max-w-full">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-sm font-semibold text-[#F7E4B4]">03. Data</h2>
                    <input
                      type="date"
                      value={bookDate}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => {
                        if (e.target.value) {
                          setBookDate(e.target.value);
                          setBookTime('');
                          sfx('tap');
                        }
                      }}
                      className="h-10 max-w-full rounded-lg border border-white/[0.08] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
                      aria-label="Escolher outra data"
                    />
                  </div>
                </ScrollItem>
                <ScrollItem kind="card" exitDirection="left" className="w-full min-w-0 max-w-full">
                  <div className="scroll-strip flex w-full min-w-0 max-w-full gap-2 overflow-x-auto pb-2">
                    {upcomingDates.map((d) => {
                      const active = bookDate === d.iso;
                      return (
                        <button
                          key={d.iso}
                          type="button"
                          disabled={d.closed}
                          onClick={() => {
                            setBookDate(d.iso);
                            setBookTime('');
                            sfx('tap');
                          }}
                          className={`flex h-16 min-w-[58px] shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl border transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                            active
                              ? 'border-[#E2C480] bg-[#E2C480] text-[#050506]'
                              : 'border-white/[0.08] bg-[#121216] text-[#F7F4EE] hover:border-[#E2C480]/55'
                          }`}
                        >
                          <span className="text-[11px] font-medium">{d.weekday}</span>
                          <span className="text-base font-bold tabular-nums">{d.day}</span>
                        </button>
                      );
                    })}
                  </div>
                </ScrollItem>
              </div>

              {/* Step 4: Real computed slots */}
              <div className="w-full min-w-0 space-y-3">
                <ScrollItem kind="text" exitDirection="right">
                  <h2 className="text-sm font-semibold text-[#F7E4B4]">
                    04. Horários disponíveis em {formatDateBr(bookDate)}
                  </h2>
                </ScrollItem>
                <ScrollItem kind="card" exitDirection="right" className="w-full min-w-0">
                  {availableSlots.length === 0 ? (
                    <p className="rounded-xl border border-white/[0.08] bg-[#121216] p-4 text-sm text-[#A09D96]">
                      Barbearia fechada ou profissional de folga nesta data. Selecione outro dia.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {availableSlots.map((slot) => {
                        const active = bookTime === slot.time;
                        return (
                          <button
                            key={slot.time}
                            type="button"
                            disabled={!slot.available}
                            onClick={() => {
                              setBookTime(slot.time);
                              setBookFeedback(null);
                              sfx('tap');
                            }}
                            className={`min-h-[44px] min-w-[72px] cursor-pointer rounded-xl border px-3 text-sm font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:line-through disabled:opacity-35 ${
                              active
                                ? 'border-[#E2C480] bg-[#E2C480] text-[#050506]'
                                : 'border-white/[0.08] bg-[#121216] text-[#F7F4EE] hover:border-[#E2C480]'
                            }`}
                          >
                            {slot.time}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </ScrollItem>
              </div>

              {/* Coupon & Notes */}
              <div className="grid w-full min-w-0 gap-4 sm:grid-cols-2">
                <ScrollItem kind="card" variant="enterOnly" index={0} className="min-w-0">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#A09D96]">Cupom promocional (opcional)</span>
                    <input
                      type="text"
                      value={bookCoupon}
                      onChange={(e) => setBookCoupon(e.target.value.toUpperCase())}
                      placeholder="Ex.: BEMVINDO10"
                      className="mt-1.5 h-12 w-full rounded-xl border border-white/[0.08] bg-[#121216] px-4 text-sm text-[#F7F4EE] placeholder-[#75726C] focus:border-[#E2C480]"
                    />
                    {couponPreview && (
                      <span
                        className={`mt-1 block text-xs ${
                          couponPreview.valid ? 'text-[#79CFA0]' : 'text-[#E97C72]'
                        }`}
                      >
                        {couponPreview.message}
                      </span>
                    )}
                  </label>
                </ScrollItem>

                <ScrollItem kind="card" variant="enterOnly" index={1} className="min-w-0">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#A09D96]">Observações para o barbeiro</span>
                    <input
                      type="text"
                      value={bookNotes}
                      onChange={(e) => setBookNotes(e.target.value)}
                      placeholder="Preferência de corte, toalha..."
                      className="mt-1.5 h-12 w-full rounded-xl border border-white/[0.08] bg-[#121216] px-4 text-sm text-[#F7F4EE] placeholder-[#75726C] focus:border-[#E2C480]"
                    />
                  </label>
                </ScrollItem>
              </div>

              {bookFeedback && (
                <div
                  className={`rounded-xl border p-4 text-sm ${
                    bookFeedback.type === 'ok'
                      ? 'border-[#3E6D50] bg-[#14251B] text-[#CDEFD9]'
                      : 'border-[#7C403B] bg-[#261514] text-[#F5C7C2]'
                  }`}
                >
                  {bookFeedback.text}
                </div>
              )}

              <button
                type="submit"
                disabled={!currentClient}
                className="btn-gold-luxury inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send size={16} strokeWidth={1.6} />
                Solicitar agendamento para aprovação
              </button>
            </form>

            {/* Summary Sidebar */}
            <aside className="w-full min-w-0 lg:col-span-4">
              <div className="sticky top-24">
                <ScrollItem variant="hero" kind="card" exitDirection="right" index={1} className="w-full min-w-0">
                  <div className="surface-obsidian space-y-4 rounded-2xl p-5 sm:p-6">
                    <ScrollItem variant="hero" kind="text" exitDirection="right" index={0}>
                      <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                        Resumo da solicitação
                      </h2>
                    </ScrollItem>
                    <dl className="space-y-3 border-t border-white/[0.08] pt-4 text-sm">
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#A09D96]">Serviço</dt>
                        <dd className="text-right font-semibold text-[#F7F4EE]">
                          {selectedService?.name ?? '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#A09D96]">Profissional</dt>
                        <dd className="text-right font-semibold text-[#F7F4EE]">
                          {effectiveBarberId === 'any'
                            ? 'Qualquer livre'
                            : activeBarbers.find((b) => b.id === effectiveBarberId)?.name ?? '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#A09D96]">Data e hora</dt>
                        <dd className="text-right font-semibold text-[#F7F4EE] tabular-nums">
                          {formatDateBr(bookDate)} {bookTime ? `· ${bookTime}` : '· —'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#A09D96]">Subtotal</dt>
                        <dd className="font-semibold text-[#F7F4EE] tabular-nums">
                          {selectedService ? formatCurrency(selectedService.price) : '—'}
                        </dd>
                      </div>
                      {couponPreview?.valid && (
                        <div className="flex justify-between gap-2 text-[#79CFA0]">
                          <dt>Desconto</dt>
                          <dd className="tabular-nums">-{formatCurrency(couponPreview.discount)}</dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-2 border-t border-white/[0.08] pt-3 text-base">
                        <dt className="font-bold text-[#F7F4EE]">Total estimado</dt>
                        <dd className="font-bold text-[#F7E4B4] tabular-nums">
                          <ScrollItem variant="hero" kind="value" exitDirection="right" index={2}>
                            {selectedService
                              ? formatCurrency(
                                  Math.max(
                                    0,
                                    selectedService.price - (couponPreview?.valid ? couponPreview.discount : 0)
                                  )
                                )
                              : '—'}
                          </ScrollItem>
                        </dd>
                      </div>
                    </dl>
                    <p className="text-xs leading-relaxed text-[#A09D96]">
                      Nenhum valor é cobrado agora. Seu horário só estará confirmado após aprovação
                      da barbearia no Painel ADM.
                    </p>
                  </div>
                </ScrollItem>
              </div>
            </aside>
          </div>
        )}

        {/* CLUB */}
        {tab === 'club' && (
          <div className="space-y-12">
            <div className="grid gap-6 lg:grid-cols-12">
              <ScrollItem variant="hero" kind="card" exitDirection="left" index={0} className="lg:col-span-7">
                <div className="surface-obsidian flex h-full flex-col justify-between rounded-2xl p-6">
                  <ScrollItem variant="hero" kind="text" exitDirection="left" index={0}>
                    <p className="text-xs font-medium text-[#E2C480]">Clube Roger&apos;s</p>
                    <h1 className="font-display mt-1 text-3xl font-bold text-[#F7F4EE]">
                      Fidelidade e benefícios exclusivos
                    </h1>
                    <p className="mt-2 text-sm text-[#A09D96]">
                      A cada R$ 1,00 concluído você acumula {state.settings.pointsPerReal} ponto(s)
                      para trocar por cortes, acabamentos e descontos.
                    </p>
                  </ScrollItem>
                  <ScrollItem variant="hero" kind="value" exitDirection="left" index={2} className="mt-6 flex items-baseline gap-3">
                    <span className="font-display text-4xl font-bold text-[#F7E4B4] tabular-nums">
                      <AnimatedNumber value={currentClient ? currentClient.loyaltyPoints : 0} />
                    </span>
                    <span className="text-sm text-[#A09D96]">pontos disponíveis</span>
                  </ScrollItem>
                </div>
              </ScrollItem>

              {/* Indique e Ganhe */}
              <ScrollItem variant="hero" kind="card" exitDirection="right" index={1} className="lg:col-span-5">
                <div className="surface-obsidian flex h-full flex-col justify-between rounded-2xl p-6">
                  <ScrollItem variant="hero" kind="text" exitDirection="right" index={1}>
                    <div className="flex items-center gap-2 text-[#E2C480]">
                      <Gift size={20} />
                      <span className="text-sm font-bold">Indique e Ganhe</span>
                    </div>
                    <p className="mt-2 text-sm text-[#C8C4BC]">
                      Compartilhe seu código com amigos e ganhe{' '}
                      <strong className="text-[#F7E4B4]">
                        +{state.settings.referralBonusPoints} pontos
                      </strong>{' '}
                      a cada indicação concluída.
                    </p>
                  </ScrollItem>
                  {currentClient ? (
                    <div className="mt-5 space-y-2">
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.14] bg-[#0E0E11] px-4 py-3">
                        <span className="font-mono text-base font-bold tracking-wider text-[#F7E4B4]">
                          {currentClient.referralCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(currentClient.referralCode)}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#E2C480] hover:text-[#F7E4B4]"
                        >
                          {copiedText === currentClient.referralCode ? (
                            <>
                              <Check size={14} /> Copiado
                            </>
                          ) : (
                            <>
                              <Copy size={14} /> Copiar
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-[#A09D96]">
                        Indicações confirmadas: {currentClient.referralsCount}
                      </p>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setTab('profile')}
                      className="mt-5 min-h-[44px] cursor-pointer rounded-xl border border-white/[0.14] text-xs font-bold text-[#F7E4B4]"
                    >
                      Entre para gerar seu código
                    </button>
                  )}
                </div>
              </ScrollItem>
            </div>

            {clubMsg && (
              <div
                className={`rounded-xl border p-4 text-sm ${
                  clubMsg.type === 'ok'
                    ? 'border-[#3E6D50] bg-[#14251B] text-[#CDEFD9]'
                    : 'border-[#7C403B] bg-[#261514] text-[#F5C7C2]'
                }`}
              >
                {clubMsg.text}
              </div>
            )}

            {/* Rewards — heading & EACH reward card animate independently */}
            <section className="space-y-4">
              <ScrollItem kind="text" exitDirection="left">
                <h2 className="font-display text-xl font-bold text-[#F7F4EE]">
                  Resgatar benefícios
                </h2>
              </ScrollItem>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {state.rewards
                  .filter((r) => r.active)
                  .map((r, idx) => {
                    const canRedeem = (currentClient?.loyaltyPoints ?? 0) >= r.pointsCost;
                    return (
                      <ScrollItem
                        key={r.id}
                        kind="card"
                        exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                        index={idx}
                        className="h-full"
                      >
                        <div className="surface-obsidian flex h-full flex-col justify-between rounded-2xl p-5">
                          <div>
                            <p className="text-xs font-bold tabular-nums text-[#E2C480]">
                              {r.pointsCost} pontos
                            </p>
                            <h3 className="mt-2 font-display text-lg font-bold text-[#F7F4EE]">
                              {r.title}
                            </h3>
                            <p className="mt-1.5 text-sm text-[#A09D96]">{r.description}</p>
                          </div>
                          <button
                            type="button"
                            disabled={!currentClient || !canRedeem}
                            onClick={() => {
                              const idemKey = `rdm-${currentClient?.id ?? 'anon'}-${r.id}-${Math.floor(Date.now() / 5000)}`;
                              const res = redeemReward(r.id, idemKey);
                              if (res.ok) {
                                sfx('confirm');
                                setClubMsg({
                                  type: 'ok',
                                  text: `Resgate realizado! Apresente o voucher ${res.code} na recepção.`,
                                });
                              } else {
                                sfx('error');
                                setClubMsg({ type: 'err', text: res.error ?? 'Erro ao resgatar.' });
                              }
                            }}
                            className="mt-5 min-h-[44px] w-full cursor-pointer rounded-xl bg-[#E2C480] text-xs font-bold text-[#050506] transition-colors hover:bg-[#F7E4B4] disabled:cursor-not-allowed disabled:bg-[#1D1D22] disabled:text-[#75726C]"
                          >
                            {canRedeem ? 'Resgatar agora' : 'Pontos insuficientes'}
                          </button>
                        </div>
                      </ScrollItem>
                    );
                  })}
              </div>
            </section>

            {/* Active coupons — heading & EACH coupon card animate independently */}
            <section className="space-y-4">
              <ScrollItem kind="text" variant="enterOnly">
                <h2 className="font-display text-xl font-bold text-[#F7F4EE]">
                  Cupons e promoções ativas
                </h2>
              </ScrollItem>
              <div className="grid gap-4 md:grid-cols-2">
                {state.coupons
                  .filter((c) => c.active)
                  .map((c, idx) => (
                    <ScrollItem
                      key={c.id}
                      kind="card"
                      variant="enterOnly"
                      index={idx}
                    >
                      <div className="surface-obsidian flex flex-col items-start justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center">
                        <div className="min-w-0">
                          <p className="font-mono text-base font-bold text-[#F7E4B4]">{c.code}</p>
                          <p className="mt-1 text-sm text-[#C8C4BC]">{c.description}</p>
                          <p className="mt-1 text-xs text-[#A09D96]">
                            Mínimo {formatCurrency(c.minSpend)} · Válido até {formatDateBr(c.expiresAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(c.code)}
                          className="min-h-[40px] w-full shrink-0 cursor-pointer rounded-lg border border-white/[0.14] px-3.5 text-xs font-semibold text-[#F7E4B4] hover:border-[#E2C480] sm:w-auto"
                        >
                          {copiedText === c.code ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    </ScrollItem>
                  ))}
              </div>
            </section>

            {myRedemptions.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-xl font-bold text-[#F7F4EE]">Meus vouchers</h2>
                <div className="divide-y divide-white/[0.08] rounded-2xl border border-white/[0.08] bg-[#121216]">
                  {myRedemptions.map((rdm) => (
                    <div key={rdm.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div>
                        <div className="text-sm font-semibold text-[#F7F4EE]">{rdm.title}</div>
                        <div className="text-xs text-[#A09D96]">
                          Resgatado em {formatDateBr(rdm.date)} · {rdm.pointsCost} pts
                        </div>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#F7E4B4]">{rdm.code}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* PROFILE / AUTH / HISTORY / RECEIPTS */}
        {tab === 'profile' && (
          <div className="space-y-10">
            {!currentClient ? (
              <div className="surface-obsidian mx-auto max-w-md rounded-2xl p-6">
                <div className="flex flex-col items-center text-center">
                  <BrandCrest size={72} />
                  <h1 className="font-display mt-4 text-2xl font-bold text-[#F7F4EE]">
                    {authMode === 'login' ? 'Acessar sua conta' : 'Criar cadastro'}
                  </h1>
                  <p className="mt-1 text-xs text-[#A09D96]">
                    Autenticação local de demonstração (Supabase não configurado neste ambiente).
                  </p>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-[#0E0E11] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthError('');
                      sfx('tap');
                    }}
                    className={`min-h-[40px] cursor-pointer rounded-lg text-xs font-semibold ${
                      authMode === 'login'
                        ? 'bg-[#E2C480] text-[#050506]'
                        : 'text-[#A09D96]'
                    }`}
                  >
                    Entrar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setAuthError('');
                      sfx('tap');
                    }}
                    className={`min-h-[40px] cursor-pointer rounded-lg text-xs font-semibold ${
                      authMode === 'register'
                        ? 'bg-[#E2C480] text-[#050506]'
                        : 'text-[#A09D96]'
                    }`}
                  >
                    Cadastrar
                  </button>
                </div>

                {authMode === 'login' ? (
                  <form
                    className="mt-5 space-y-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const ok = loginClient(loginEmail);
                      if (!ok) setAuthError('E-mail não encontrado na base local.');
                    }}
                  >
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">E-mail cadastrado</span>
                      <input
                        type="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        className="mt-1.5 h-12 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-4 text-sm text-[#F7F4EE]"
                        required
                      />
                    </label>
                    {authError && <p className="text-xs text-[#E97C72]">{authError}</p>}
                    <button
                      type="submit"
                      className="min-h-[48px] w-full cursor-pointer rounded-xl bg-[#E2C480] text-sm font-bold text-[#050506]"
                    >
                      Entrar
                    </button>
                    {!authUser && (
                      <div className="border-t border-white/[0.08] pt-3 text-xs text-[#A09D96]">
                        Contas locais de exemplo:
                        {state.clients
                          .filter((c) => !c.archived)
                          .slice(0, 3)
                          .map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => loginClient(c.email)}
                              className="mt-1 block cursor-pointer text-left text-[#E2C480] hover:underline"
                            >
                              {c.name} · {c.email}
                            </button>
                          ))}
                      </div>
                    )}
                  </form>
                ) : (
                  <form
                    className="mt-5 space-y-3.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const res = registerClient({
                        name: regName,
                        phone: regPhone,
                        email: regEmail,
                        birthDate: regBirth,
                      });
                      if (!res.ok) setAuthError(res.error ?? 'Erro ao cadastrar.');
                    }}
                  >
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">Nome completo</span>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">Telefone / WhatsApp</span>
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="(11) 99999-9999"
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">E-mail</span>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">Data de nascimento</span>
                      <input
                        type="date"
                        value={regBirth}
                        onChange={(e) => setRegBirth(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    {authError && <p className="text-xs text-[#E97C72]">{authError}</p>}
                    <button
                      type="submit"
                      className="mt-2 min-h-[48px] w-full cursor-pointer rounded-xl bg-[#E2C480] text-sm font-bold text-[#050506]"
                    >
                      Criar conta
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <>
                <ScrollItem variant="hero" kind="card" exitDirection="left">
                  <div className="surface-obsidian flex flex-wrap items-center justify-between gap-4 rounded-2xl p-6">
                    <div className="flex items-center gap-4">
                      <BrandCrest size={60} />
                      <ScrollItem variant="hero" kind="text" exitDirection="left" index={1}>
                        <h1 className="font-display text-2xl font-bold text-[#F7F4EE]">
                          {currentClient.name}
                        </h1>
                        <p className="text-xs text-[#A09D96]">
                          {currentClient.email} · {currentClient.phone}
                        </p>
                        <ScrollItem variant="hero" kind="value" exitDirection="right" index={2}>
                          <p className="mt-1 text-xs font-semibold text-[#F7E4B4] tabular-nums">
                            <AnimatedNumber value={currentClient.loyaltyPoints} /> pts no Clube Roger&apos;s
                          </p>
                        </ScrollItem>
                      </ScrollItem>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setProfName(currentClient.name);
                          setProfPhone(currentClient.phone);
                          setProfEmail(currentClient.email);
                          setProfBirth(currentClient.birthDate);
                          setProfNotes(currentClient.notes);
                          setEditingProfile((v) => !v);
                          setProfileMsg('');
                        }}
                        className="min-h-[42px] cursor-pointer rounded-xl border border-white/[0.14] px-4 text-xs font-semibold text-[#F7E4B4] hover:border-[#E2C480]"
                      >
                        {editingProfile ? 'Fechar edição' : 'Editar dados'}
                      </button>
                      <button
                        type="button"
                        onClick={onSignOut ?? logoutClient}
                        className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/[0.08] px-4 text-xs font-semibold text-[#A09D96] hover:text-[#F7F4EE]"
                      >
                        <LogOut size={15} />
                        Sair
                      </button>
                    </div>
                  </div>
                </ScrollItem>

                {editingProfile && (
                  <form
                    className="surface-obsidian grid gap-4 rounded-2xl p-6 sm:grid-cols-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      updateClientProfile(currentClient.id, {
                        name: profName.trim(),
                        phone: profPhone.trim(),
                        email: profEmail.trim(),
                        birthDate: profBirth,
                        notes: profNotes.trim(),
                      });
                      setEditingProfile(false);
                      setProfileMsg('Dados atualizados com sucesso.');
                    }}
                  >
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">Nome</span>
                      <input
                        type="text"
                        required
                        value={profName}
                        onChange={(e) => setProfName(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">Telefone</span>
                      <input
                        type="tel"
                        value={profPhone}
                        onChange={(e) => setProfPhone(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">E-mail</span>
                      <input
                        type="email"
                        required
                        value={profEmail}
                        onChange={(e) => setProfEmail(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-[#A09D96]">Nascimento</span>
                      <input
                        type="date"
                        value={profBirth}
                        onChange={(e) => setProfBirth(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-xs text-[#A09D96]">Preferências de atendimento</span>
                      <input
                        type="text"
                        value={profNotes}
                        onChange={(e) => setProfNotes(e.target.value)}
                        className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </label>
                    <div className="flex justify-end sm:col-span-2">
                      <button
                        type="submit"
                        className="min-h-[44px] cursor-pointer rounded-xl bg-[#E2C480] px-6 text-sm font-bold text-[#050506]"
                      >
                        Salvar alterações
                      </button>
                    </div>
                  </form>
                )}

                {profileMsg && (
                  <p className="rounded-xl border border-[#3E6D50] bg-[#14251B] p-3.5 text-sm text-[#CDEFD9]">
                    {profileMsg}
                  </p>
                )}

                {/* Appointment History */}
                <section className="space-y-4">
                  <ScrollItem kind="text" exitDirection="left">
                    <h2 className="font-display text-xl font-bold text-[#F7F4EE]">
                      Histórico de agendamentos
                    </h2>
                  </ScrollItem>
                  {myAppointments.length === 0 ? (
                    <ScrollItem kind="card" exitDirection="left">
                      <div className="surface-obsidian rounded-2xl p-6 text-sm text-[#A09D96]">
                        Você ainda não possui agendamentos.{' '}
                        <button
                          type="button"
                          onClick={() => goBook()}
                          className="cursor-pointer font-semibold text-[#E2C480] underline"
                        >
                          Fazer primeiro agendamento
                        </button>
                      </div>
                    </ScrollItem>
                  ) : (
                    <div className="space-y-3">
                      {myAppointments.map((apt, idx) => (
                        <ScrollItem
                          key={apt.id}
                          kind="card"
                          exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                          index={idx}
                        >
                          <div className="surface-obsidian rounded-2xl p-5">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <h3 className="text-base font-bold text-[#F7F4EE]">
                                  {apt.serviceName}
                                </h3>
                                <p className="mt-0.5 text-xs text-[#A09D96]">
                                  {formatDateBr(apt.date)} às {apt.time} · {apt.barberName} ·{' '}
                                  <span className="font-semibold text-[#F7E4B4] tabular-nums">
                                    {formatCurrency(apt.finalPrice)}
                                  </span>
                                </p>
                                {apt.rejectionReason && (
                                  <p className="mt-2 text-xs text-[#E97C72]">
                                    Motivo: {apt.rejectionReason}
                                  </p>
                                )}
                                {apt.status === 'Aguardando cliente' &&
                                  apt.proposedDate &&
                                  apt.proposedTime && (
                                    <div className="mt-3 rounded-xl border border-[#44677C] bg-[#111C23] p-3 text-xs text-[#CDE7F5]">
                                      A barbearia sugeriu novo horário:{' '}
                                      <strong>
                                        {formatDateBr(apt.proposedDate)} às {apt.proposedTime}
                                      </strong>
                                      <div className="mt-2.5 flex flex-wrap gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            respondToProposal(apt.id, true);
                                            sfx('confirm');
                                          }}
                                          className="min-h-[38px] cursor-pointer rounded-lg bg-[#E2C480] px-4 font-bold text-[#050506]"
                                        >
                                          Aceitar novo horário
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            respondToProposal(apt.id, false);
                                            sfx('tap');
                                          }}
                                          className="min-h-[38px] cursor-pointer rounded-lg border border-white/[0.14] px-4 text-[#F7F4EE]"
                                        >
                                          Recusar
                                        </button>
                                      </div>
                                    </div>
                                  )}
                              </div>
                              <div className="flex flex-col items-end gap-2">
                                <StatusText status={apt.status} />
                                {(apt.status === 'Pendente' || apt.status === 'Confirmado') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const res = cancelAppointmentClient(apt.id);
                                      if (!res.ok) setProfileMsg(res.error ?? '');
                                    }}
                                    className="cursor-pointer text-xs font-semibold text-[#E97C72] hover:underline"
                                  >
                                    Cancelar
                                  </button>
                                )}
                                {apt.status === 'Concluído' && (
                                  <button
                                    type="button"
                                    onClick={() => setReceiptApt(apt)}
                                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#E2C480] hover:underline"
                                  >
                                    <Receipt size={14} /> Comprovante
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </ScrollItem>
                      ))}
                    </div>
                  )}
                </section>

                {/* Payment History */}
                <section className="space-y-4">
                  <h2 className="font-display text-xl font-bold text-[#F7F4EE]">
                    Pagamentos e comprovantes
                  </h2>
                  {myPayments.length === 0 ? (
                    <p className="text-sm text-[#A09D96]">
                      Comprovantes aparecerão após a conclusão dos atendimentos no ADM.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#121216]">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-white/[0.08] text-xs text-[#A09D96]">
                          <tr>
                            <th className="px-4 py-3 font-medium">Data</th>
                            <th className="px-4 py-3 font-medium">Serviço</th>
                            <th className="px-4 py-3 font-medium">Método</th>
                            <th className="px-4 py-3 text-right font-medium">Valor</th>
                            <th className="px-4 py-3 text-right font-medium">Recibo</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.08]">
                          {myPayments.map((p) => (
                            <tr key={p.id}>
                              <td className="px-4 py-3 tabular-nums text-[#C8C4BC]">
                                {formatDateBr(p.date)}
                              </td>
                              <td className="px-4 py-3 font-semibold text-[#F7F4EE]">
                                {p.serviceName}
                              </td>
                              <td className="px-4 py-3 text-[#A09D96]">
                                {p.paymentMethod ?? 'PIX'}
                              </td>
                              <td className="px-4 py-3 text-right font-bold text-[#F7E4B4] tabular-nums">
                                {formatCurrency(p.finalPrice)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setReceiptApt(p)}
                                  className="cursor-pointer text-xs font-semibold text-[#E2C480] hover:underline"
                                >
                                  Ver
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Tab Bar with sliding active indicator */}
      <nav
        aria-label="Navegação Clientes"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-6 border-t border-white/[0.08] bg-[#0A0A0C]/95 px-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl md:hidden no-print"
      >
        {navItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                sfx('switch');
              }}
              className="relative flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-0.5"
            >
              {active && (
                <motion.span
                  layoutId="client-mobile-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-x-1.5 top-0.5 h-[2px] rounded-full bg-[#E2C480]"
                />
              )}
              <span className={active ? 'text-[#F7E4B4]' : 'text-[#A09D96]'}>{item.icon}</span>
              <span
                className={`text-[10px] font-medium ${
                  active ? 'text-[#F7E4B4]' : 'text-[#A09D96]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Animated Notifications Drawer */}
      <AnimatePresence>
        {notifOpen && (
          <motion.div
            key="notif-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setNotifOpen(false)}
            className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-md no-print"
          >
            <motion.div
              key="notif-drawer"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.34, ease: LUXURY_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-md flex-col border-l border-white/[0.08] bg-[#0E0E11]"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] p-5">
                <h2 className="font-display text-lg font-bold text-[#F7E4B4]">Notificações</h2>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Fechar notificações"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#A09D96] hover:bg-[#151519] hover:text-[#F7F4EE]"
                >
                  <X size={20} strokeWidth={1.5} />
                </button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {clientNotifications.length === 0 ? (
                  <p className="text-sm text-[#A09D96]">Nenhuma notificação por enquanto.</p>
                ) : (
                  clientNotifications.map((n, idx) => (
                    <motion.div
                      key={n.id}
                      initial={{ opacity: 0, x: 16 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.2), ease: LUXURY_EASE }}
                      className="surface-obsidian rounded-xl p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#F7F4EE]">{n.title}</span>
                        <span className="text-[11px] tabular-nums text-[#A09D96]">
                          {new Date(n.createdAt).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#C8C4BC]">{n.body}</p>
                    </motion.div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Receipt Modal */}
      <AnimatePresence>
        {receiptApt && (
          <motion.div
            key="receipt-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setReceiptApt(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          >
            <motion.div
              key="receipt-card"
              initial={{ opacity: 0, scale: 0.93, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.28, ease: LUXURY_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="surface-obsidian w-full max-w-sm rounded-2xl p-6"
            >
              <div className="flex flex-col items-center border-b border-white/[0.08] pb-4 text-center">
                <BrandCrest size={56} showSweep />
                <h3 className="font-display mt-3 text-lg font-bold text-[#F7E4B4]">
                  Comprovante Demonstrativo
                </h3>
                <p className="text-xs text-[#A09D96]">Roger&apos;s Barber · Registro Local</p>
              </div>
              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[#A09D96]">Protocolo</dt>
                  <dd className="font-mono text-[#F7F4EE]">{receiptApt.id.toUpperCase()}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#A09D96]">Cliente</dt>
                  <dd className="text-[#F7F4EE]">{receiptApt.clientName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#A09D96]">Serviço</dt>
                  <dd className="text-[#F7F4EE]">{receiptApt.serviceName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#A09D96]">Profissional</dt>
                  <dd className="text-[#F7F4EE]">{receiptApt.barberName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#A09D96]">Data</dt>
                  <dd className="tabular-nums text-[#F7F4EE]">
                    {formatDateBr(receiptApt.date)} · {receiptApt.time}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#A09D96]">Pagamento</dt>
                  <dd className="text-[#F7F4EE]">{receiptApt.paymentMethod ?? 'PIX'}</dd>
                </div>
                <div className="flex justify-between border-t border-white/[0.08] pt-2.5 text-sm font-bold">
                  <dt className="text-[#F7F4EE]">Total</dt>
                  <dd className="text-[#F7E4B4] tabular-nums">
                    {formatCurrency(receiptApt.finalPrice)}
                  </dd>
                </div>
              </dl>
              <div className="mt-6 flex gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[42px] flex-1 cursor-pointer rounded-xl border border-white/[0.14] text-xs font-semibold text-[#F7E4B4]"
                >
                  Imprimir / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptApt(null)}
                  className="btn-gold-luxury min-h-[42px] flex-1 cursor-pointer rounded-xl text-xs font-bold"
                >
                  Fechar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <PreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} />
    </div>
  );
}
