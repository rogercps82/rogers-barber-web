import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  CalendarClock,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  Lock,
  LogOut,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AppointmentItem,
  AppointmentStatus,
  BarberItem,
  CouponItem,
  formatCurrency,
  formatDateBr,
  PaymentMethod,
  ServiceItem,
  useAppStore,
} from '../data/appStore';
import { getSupabaseConfig, testSupabaseConnection } from '../data/supabaseClient';
import {
  AdminModuleKey,
  AuthUserProfile,
  canAccessAdminModule,
  getFirstAllowedModule,
  ROLE_LABELS,
} from '../data/authTypes';
import { UserManagementPanel } from './UserManagementPanel';
import {
  AnimatedNumber,
  BrandCrest,
  EnvironmentNote,
  LUXURY_EASE,
  PreferencesModal,
  ScrollItem,
  SpotlightCard,
  StatusText,
} from './LuxuryUI';
import { CrownMinimalIcon, ShearsMinimalIcon } from './LuxuryIcons';
import { RevenueChart } from './RevenueChart';

type AdminSection = AdminModuleKey;

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PAYMENT_METHODS: PaymentMethod[] = [
  'PIX',
  'Cartão Crédito',
  'Cartão Débito',
  'Dinheiro',
];

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  // UTF-8 BOM + semicolon separator for seamless Microsoft Excel PT-BR import
  const content =
    '\uFEFF' + [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminApp({
  onSwitchToClients,
  authUser,
  onSignOut,
}: {
  onSwitchToClients: () => void;
  authUser: AuthUserProfile;
  onSignOut: () => void;
}) {
  const store = useAppStore();
  const { state, sfx } = store;

  const isOwner = authUser.role === 'owner';
  const isBarber = authUser.role === 'barber';
  const isStaff = authUser.role === 'staff';
  const canManagePrices = isOwner || authUser.permissions.managePrices;
  const canApprove = isOwner || authUser.permissions.approveAppointments;
  const canViewFinance = isOwner || (isStaff && authUser.permissions.finance);
  const canManageTeam = isOwner || (isStaff && authUser.permissions.team);
  const canMoveInventory =
    isOwner || authUser.permissions.moveInventory || authUser.permissions.inventory;
  const canViewInventoryCosts =
    isOwner ||
    (isStaff &&
      (authUser.permissions.viewInventoryCosts ||
        authUser.permissions.editInventoryPrices ||
        authUser.permissions.finance));
  const canEditInventoryPrices =
    isOwner ||
    (isStaff &&
      (authUser.permissions.editInventoryPrices ||
        authUser.permissions.managePrices ||
        authUser.permissions.finance));
  const canEditHours = isOwner;
  const effectiveBarberId = authUser.barberId || state.activeAdminBarberId;
  const activeBarberName =
    state.barbers.find((b) => b.id === effectiveBarberId)?.name ?? authUser.fullName;

  const firstAllowed = getFirstAllowedModule(authUser) ?? 'dashboard';
  const [section, setSection] = useState<AdminSection>(firstAllowed);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);

  useEffect(() => {
    if (!canAccessAdminModule(authUser, section)) {
      const fallback = getFirstAllowedModule(authUser);
      if (fallback && fallback !== section) {
        setSection(fallback);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser.id, authUser.role, authUser.permissions]);

  const notifyToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 3200);
  };

  // Agenda filters & modals
  const [agendaStatusFilter, setAgendaStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [agendaBarberFilter, setAgendaBarberFilter] = useState<'all' | string>('all');
  const [rejectModalApt, setRejectModalApt] = useState<AppointmentItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [proposeModalApt, setProposeModalApt] = useState<AppointmentItem | null>(null);
  const [proposeDate, setProposeDate] = useState('');
  const [proposeTime, setProposeTime] = useState('15:00');
  const [completeModalApt, setCompleteModalApt] = useState<AppointmentItem | null>(null);
  const [completeMethod, setCompleteMethod] = useState<PaymentMethod>('PIX');

  // Clients CRM state
  const [clientSearch, setClientSearch] = useState('');
  const [showArchivedClients, setShowArchivedClients] = useState(false);
  const [newClientOpen, setNewClientOpen] = useState(false);
  const [cliName, setCliName] = useState('');
  const [cliPhone, setCliPhone] = useState('');
  const [cliEmail, setCliEmail] = useState('');
  const [cliNotes, setCliNotes] = useState('');

  // Services form state
  const [srvFormOpen, setSrvFormOpen] = useState(false);
  const [editingSrv, setEditingSrv] = useState<ServiceItem | null>(null);
  const [srvName, setSrvName] = useState('');
  const [srvCat, setSrvCat] = useState<ServiceItem['category']>('Cabelo');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvDur, setSrvDur] = useState('40');
  const [srvPrice, setSrvPrice] = useState('55');
  const [srvImgKey, setSrvImgKey] = useState<ServiceItem['imageKey']>('corte');

  // Barber editor state
  const [brbEditing, setBrbEditing] = useState<BarberItem | null>(null);
  const [brbName, setBrbName] = useState('');
  const [brbTitle, setBrbTitle] = useState('');
  const [brbStart, setBrbStart] = useState('09:00');
  const [brbEnd, setBrbEnd] = useState('19:00');
  const [brbSpecs, setBrbSpecs] = useState('');
  const [brbVacationInput, setBrbVacationInput] = useState('');

  // Hours / Holiday input
  const [newHoliday, setNewHoliday] = useState('');

  // Inventory modals
  const [moveProdId, setMoveProdId] = useState<string | null>(null);
  const [moveType, setMoveType] = useState<'entrada' | 'saida'>('entrada');
  const [moveQty, setMoveQty] = useState('1');
  const [moveReason, setMoveReason] = useState('');
  const [newProdOpen, setNewProdOpen] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCat, setProdCat] = useState('Finalização');
  const [prodQty, setProdQty] = useState('0');
  const [prodMin, setProdMin] = useState('5');
  const [prodCost, setProdCost] = useState('20');
  const [prodSale, setProdSale] = useState('45');

  // Finance state
  const [finPeriod, setFinPeriod] = useState<'all' | 'today' | '7d' | '30d'>('30d');
  const [finType, setFinType] = useState<'receita' | 'despesa'>('receita');
  const [finCat, setFinCat] = useState('Atendimentos');
  const [finDesc, setFinDesc] = useState('');
  const [finAmount, setFinAmount] = useState('');
  const [finMethod, setFinMethod] = useState<PaymentMethod>('PIX');
  const [finDate, setFinDate] = useState(new Date().toISOString().slice(0, 10));

  // Loyalty & Campaigns state
  const [cpnCode, setCpnCode] = useState('');
  const [cpnDesc, setCpnDesc] = useState('');
  const [cpnType, setCpnType] = useState<CouponItem['discountType']>('percent');
  const [cpnVal, setCpnVal] = useState('10');
  const [cpnMin, setCpnMin] = useState('40');
  const [cpnExp, setCpnExp] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [campTitle, setCampTitle] = useState('');
  const [campBody, setCampBody] = useState('');

  // Supabase live test result
  const [supaResult, setSupaResult] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const visibleAppointments = useMemo(() => {
    return state.appointments
      .filter((a) => {
        if (isBarber && a.assignedBarberId !== effectiveBarberId) return false;
        if (agendaStatusFilter !== 'all' && a.status !== agendaStatusFilter) return false;
        if (agendaBarberFilter !== 'all' && a.assignedBarberId !== agendaBarberFilter) return false;
        return true;
      })
      .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
  }, [state.appointments, isBarber, effectiveBarberId, agendaStatusFilter, agendaBarberFilter]);

  const pendingAppointments = useMemo(
    () =>
      state.appointments.filter((a) => {
        if (a.status !== 'Pendente') return false;
        if (isBarber && a.assignedBarberId !== effectiveBarberId) return false;
        return true;
      }),
    [state.appointments, isBarber, effectiveBarberId]
  );

  // Data isolation: barbers see strictly clients who have appointments with them
  const barberClientIds = useMemo(() => {
    if (!isBarber) return null;
    const set = new Set<string>();
    state.appointments.forEach((a) => {
      if (a.assignedBarberId === effectiveBarberId) set.add(a.clientId);
    });
    return set;
  }, [isBarber, state.appointments, effectiveBarberId]);

  const accessibleClients = useMemo(
    () =>
      barberClientIds
        ? state.clients.filter((c) => barberClientIds.has(c.id))
        : state.clients,
    [state.clients, barberClientIds]
  );

  const activeClients = accessibleClients.filter((c) => !c.archived);
  const lowStockItems = state.inventory.filter((p) => p.quantity <= p.minStock);

  const filteredFinance = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    return state.finance
      .filter((f) => {
        if (finPeriod === 'all') return true;
        if (finPeriod === 'today') return f.date === todayStr;
        const diffDays = (now.getTime() - new Date(`${f.date}T12:00:00`).getTime()) / (1000 * 3600 * 24);
        if (finPeriod === '7d') return diffDays <= 7;
        return diffDays <= 30;
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [state.finance, finPeriod]);

  const finSummary = useMemo(() => {
    const receitas = filteredFinance
      .filter((f) => f.type === 'receita')
      .reduce((sum, f) => sum + f.amount, 0);
    const despesas = filteredFinance
      .filter((f) => f.type === 'despesa')
      .reduce((sum, f) => sum + f.amount, 0);
    const countRec = filteredFinance.filter((f) => f.type === 'receita').length;
    return {
      receitas,
      despesas,
      lucro: receitas - despesas,
      ticketMedio: countRec > 0 ? receitas / countRec : 0,
    };
  }, [filteredFinance]);

  const chartData = useMemo(() => {
    const map = new Map<string, { label: string; receita: number; despesa: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      map.set(iso, { label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, receita: 0, despesa: 0 });
    }
    state.finance.forEach((f) => {
      const bucket = map.get(f.date);
      if (bucket) {
        if (f.type === 'receita') bucket.receita += f.amount;
        else bucket.despesa += f.amount;
      }
    });
    return Array.from(map.values());
  }, [state.finance]);

  const unreadAdminNotifications = state.notifications.filter(
    (n) => (n.audience === 'admin' || n.audience === 'both') && !n.read
  ).length;

  const allNavItems: { id: AdminSection; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Painel', icon: <LayoutDashboard size={18} strokeWidth={1.5} /> },
    {
      id: 'agenda',
      label: 'Agenda',
      icon: <CalendarClock size={18} strokeWidth={1.5} />,
      badge: pendingAppointments.length || undefined,
    },
    { id: 'clients', label: 'Clientes', icon: <Users size={18} strokeWidth={1.5} /> },
    { id: 'services', label: 'Serviços', icon: <ShearsMinimalIcon size={18} /> },
    { id: 'team', label: 'Equipe', icon: <Shield size={18} strokeWidth={1.5} /> },
    { id: 'hours', label: 'Horários', icon: <Clock size={18} strokeWidth={1.5} /> },
    { id: 'inventory', label: 'Estoque', icon: <Package size={18} strokeWidth={1.5} />, badge: lowStockItems.length || undefined },
    { id: 'finance', label: 'Financeiro', icon: <BarChart3 size={18} strokeWidth={1.5} /> },
    { id: 'loyalty', label: 'Clube & Promo', icon: <CrownMinimalIcon size={18} /> },
    { id: 'settings', label: 'Configurações', icon: <Settings size={18} strokeWidth={1.5} /> },
  ];
  const navItems = allNavItems.filter((item) => canAccessAdminModule(authUser, item.id));

  const handleExportFinanceCsv = () => {
    downloadCsv(
      `rogers-barber-financeiro-${finPeriod}.csv`,
      ['Data', 'Tipo', 'Categoria', 'Descrição', 'Pagamento', 'Valor (R$)'],
      filteredFinance.map((f) => [
        formatDateBr(f.date),
        f.type === 'receita' ? 'Receita' : 'Despesa',
        f.category,
        f.description,
        f.method,
        f.amount.toFixed(2).replace('.', ','),
      ])
    );
    notifyToast('ok', 'Planilha CSV (compatível com Excel) exportada.');
    sfx('confirm');
  };

  const handleExportAgendaCsv = () => {
    downloadCsv(
      'rogers-barber-agenda.csv',
      ['Data', 'Hora', 'Cliente', 'Serviço', 'Barbeiro', 'Status', 'Valor (R$)'],
      visibleAppointments.map((a) => [
        formatDateBr(a.date),
        a.time,
        a.clientName,
        a.serviceName,
        a.barberName,
        a.status,
        a.finalPrice.toFixed(2).replace('.', ','),
      ])
    );
    notifyToast('ok', 'Agenda exportada em CSV.');
    sfx('confirm');
  };

  return (
    <div className="ambient-obsidian-bg flex min-h-screen overflow-x-clip bg-[#050506] text-[#F7F4EE]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-white/[0.08] bg-[#0A0A0C]/95 lg:flex no-print">
        <div className="flex h-16 items-center gap-3 border-b border-white/[0.08] px-5">
          <BrandCrest size={36} />
          <div className="min-w-0">
            <div className="font-display truncate text-sm font-bold tracking-[0.09em] text-[#F7E4B4]">
              ROGER&apos;S BARBER
            </div>
            <div className="truncate text-[11px] text-[#A09D96]">
              {ROLE_LABELS[authUser.role]} · {(isBarber ? activeBarberName : authUser.fullName).split(' ')[0]}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  if (item.id === 'agenda') store.markNotificationsRead('admin');
                  sfx('switch');
                }}
                className={`relative flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                  active ? 'text-[#F7E4B4]' : 'text-[#A09D96] hover:bg-[#151519] hover:text-[#F7F4EE]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="admin-sidebar-active"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    className="absolute inset-0 rounded-xl border border-[#E2C480]/30 bg-gradient-to-r from-[#E2C480]/16 to-[#E2C480]/5"
                  />
                )}
                <span className="relative z-10 flex items-center gap-3 truncate">
                  {item.icon}
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="relative z-10 tabular-nums text-xs font-bold text-[#E2C480]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-white/[0.08] p-3">
          {isOwner && (
            <button
              type="button"
              onClick={onSwitchToClients}
              className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.14] text-xs font-semibold text-[#F7E4B4] transition-all hover:border-[#E2C480] hover:bg-[#151519]"
            >
              <ArrowLeft size={15} strokeWidth={1.6} />
              Ver App Clientes
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.08] text-xs font-semibold text-[#A09D96] transition-all hover:border-[#E2C480]/40 hover:text-[#F7F4EE]"
          >
            <LogOut size={15} strokeWidth={1.6} />
            Encerrar sessão
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex w-full min-w-0 max-w-full flex-1 flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 w-full min-w-0 border-b border-white/[0.08] bg-[#050506]/85 backdrop-blur-xl">
          <div className="flex h-16 w-full min-w-0 items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg:hidden">
                <BrandCrest size={34} />
              </div>
              <h1 className="font-display truncate text-lg font-bold text-[#F7F4EE] sm:text-xl">
                {navItems.find((n) => n.id === section)?.label}
              </h1>
              <span className="hidden text-xs text-[#A09D96] sm:inline">
                · {ROLE_LABELS[authUser.role]} ({isBarber ? activeBarberName : authUser.fullName})
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  store.markNotificationsRead('admin');
                  setSection('agenda');
                  sfx('notify');
                }}
                aria-label="Alertas da agenda"
                className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#A09D96] hover:bg-[#151519] hover:text-[#F7E4B4]"
              >
                <Bell size={18} strokeWidth={1.5} />
                {unreadAdminNotifications > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E2C480] px-1 text-[10px] font-bold text-[#050506] tabular-nums">
                    {unreadAdminNotifications}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrefsOpen(true);
                  sfx('tap');
                }}
                aria-label="Som e acessibilidade"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#A09D96] hover:bg-[#151519] hover:text-[#F7E4B4]"
              >
                <SlidersHorizontal size={18} strokeWidth={1.5} />
              </button>
              {isOwner && (
                <button
                  type="button"
                  onClick={onSwitchToClients}
                  className="min-h-[40px] cursor-pointer rounded-lg border border-white/[0.14] px-3 text-xs font-semibold text-[#F7E4B4] lg:hidden whitespace-nowrap"
                >
                  Clientes
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sair"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-white/[0.1] text-[#A09D96] hover:text-[#F7F4EE] lg:hidden"
              >
                <LogOut size={16} strokeWidth={1.6} />
              </button>
            </div>
          </div>

          {/* Mobile Horizontal Nav */}
          <div className="scroll-strip flex w-full min-w-0 max-w-full gap-1 overflow-x-auto border-t border-white/[0.08] px-3 py-2 lg:hidden">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    sfx('switch');
                  }}
                  className={`flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
                    active ? 'bg-[#E2C480] text-[#050506]' : 'text-[#A09D96]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </header>

        {/* Animated Feedback Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              key="adm-toast"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ duration: 0.25, ease: LUXURY_EASE }}
              className="fixed bottom-5 right-5 z-50 no-print"
            >
              <div
                className={`rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl backdrop-blur-md ${
                  toast.type === 'ok'
                    ? 'border-[#3E6D50] bg-[#14251B]/95 text-[#CDEFD9]'
                    : 'border-[#7C403B] bg-[#261514]/95 text-[#F5C7C2]'
                }`}
              >
                {toast.text}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Section Content with AnimatePresence */}
        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 p-4 sm:p-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={section}
              className="w-full min-w-0 max-w-full"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.36, ease: LUXURY_EASE }}
            >
          {/* ROUTE GUARD */}
          {!canAccessAdminModule(authUser, section) ? (
            <div className="surface-obsidian mx-auto flex max-w-lg flex-col items-center justify-center rounded-2xl p-10 text-center">
              <Lock size={34} className="text-[#E2C480]" />
              <h2 className="font-display mt-3 text-xl font-bold text-[#F7F4EE]">
                Acesso negado
              </h2>
              <p className="mt-2 text-sm text-[#A09D96]">
                Seu perfil ({ROLE_LABELS[authUser.role]}) não possui permissão para acessar este
                módulo. Solicite liberação ao proprietário.
              </p>
              {getFirstAllowedModule(authUser) && (
                <button
                  type="button"
                  onClick={() => {
                    const next = getFirstAllowedModule(authUser);
                    if (next) setSection(next);
                  }}
                  className="mt-5 min-h-[42px] cursor-pointer rounded-xl bg-[#E2C480] px-5 text-xs font-bold text-[#050506]"
                >
                  Ir para módulo autorizado
                </button>
              )}
            </div>
          ) : (
          <>
          {/* DASHBOARD */}
          {section === 'dashboard' && (
            <div className="w-full min-w-0 space-y-8">
              <div className="grid w-full min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <ScrollItem variant="hero" kind="card" exitDirection="left" index={0} className="min-w-0">
                  <SpotlightCard className="h-full rounded-2xl p-6">
                    <ScrollItem variant="hero" kind="text" exitDirection="left" index={0}>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                        Clientes ativos
                      </p>
                    </ScrollItem>
                    <ScrollItem variant="hero" kind="value" exitDirection="left" index={1}>
                      <p className="font-display mt-2.5 text-3xl font-bold text-[#F7E4B4] tabular-nums">
                        <AnimatedNumber value={activeClients.length} />
                      </p>
                    </ScrollItem>
                  </SpotlightCard>
                </ScrollItem>

                <ScrollItem variant="hero" kind="card" exitDirection="right" index={1} className="min-w-0">
                  <SpotlightCard className="h-full rounded-2xl p-6">
                    <ScrollItem variant="hero" kind="text" exitDirection="right" index={1}>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                        Aguardando aprovação
                      </p>
                    </ScrollItem>
                    <ScrollItem variant="hero" kind="value" exitDirection="right" index={2}>
                      <p className="font-display mt-2.5 text-3xl font-bold text-[#EBB85E] tabular-nums">
                        <AnimatedNumber value={pendingAppointments.length} />
                      </p>
                    </ScrollItem>
                  </SpotlightCard>
                </ScrollItem>

                <ScrollItem variant="hero" kind="card" exitDirection="left" index={2} className="min-w-0">
                  <SpotlightCard className="h-full rounded-2xl p-6">
                    <ScrollItem variant="hero" kind="text" exitDirection="left" index={2}>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                        {!canViewFinance ? 'Serviços ativos' : 'Lucro líquido (30d)'}
                      </p>
                    </ScrollItem>
                    <ScrollItem variant="hero" kind="value" exitDirection="left" index={3}>
                      <p className="font-display mt-2.5 text-3xl font-bold text-[#79CFA0] tabular-nums">
                        {!canViewFinance ? (
                          <AnimatedNumber value={state.services.filter((s) => s.active).length} />
                        ) : (
                          <AnimatedNumber value={finSummary.lucro} format={formatCurrency} />
                        )}
                      </p>
                    </ScrollItem>
                  </SpotlightCard>
                </ScrollItem>

                <ScrollItem variant="hero" kind="card" exitDirection="right" index={3} className="min-w-0">
                  <SpotlightCard className="h-full rounded-2xl p-6">
                    <ScrollItem variant="hero" kind="text" exitDirection="right" index={3}>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A09D96]">
                        Alertas de estoque
                      </p>
                    </ScrollItem>
                    <ScrollItem variant="hero" kind="value" exitDirection="right" index={4}>
                      <p className="font-display mt-2.5 text-3xl font-bold text-[#E97C72] tabular-nums">
                        <AnimatedNumber value={lowStockItems.length} />
                      </p>
                    </ScrollItem>
                  </SpotlightCard>
                </ScrollItem>
              </div>

              <div className="grid w-full min-w-0 gap-6 lg:grid-cols-12">
                {/* Pending approvals */}
                <ScrollItem
                  kind="card"
                  exitDirection="left"
                  index={0}
                  className="w-full min-w-0 max-w-full lg:col-span-6"
                >
                  <section className="surface-obsidian h-full w-full min-w-0 max-w-full rounded-2xl p-5 sm:p-6">
                    <ScrollItem kind="text" exitDirection="left" index={0}>
                      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                        <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                          Solicitações pendentes
                        </h2>
                        <button
                          type="button"
                          onClick={() => {
                            setSection('agenda');
                            sfx('switch');
                          }}
                          className="cursor-pointer border-b border-[#E2C480]/50 pb-0.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#E2C480] hover:border-[#F7E4B4] hover:text-[#F7E4B4]"
                        >
                          Abrir agenda
                        </button>
                      </div>
                    </ScrollItem>
                    <div className="mt-4 space-y-3">
                      {pendingAppointments.length === 0 ? (
                        <p className="text-sm text-[#A09D96]">
                          Nenhuma solicitação aguardando aprovação no momento.
                        </p>
                      ) : (
                        pendingAppointments.slice(0, 4).map((apt, idx) => (
                          <ScrollItem
                            key={apt.id}
                            kind="text"
                            exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                            index={idx}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3 last:border-b-0 last:pb-0">
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-[#F7F4EE]">{apt.clientName}</div>
                                <div className="text-xs text-[#A09D96]">
                                  {apt.serviceName} · {formatDateBr(apt.date)} às {apt.time} ·{' '}
                                  {apt.barberName}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                {canApprove ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectModalApt(apt);
                                        setRejectReason('');
                                      }}
                                      className="min-h-[36px] cursor-pointer rounded-lg border border-white/[0.14] px-3 text-xs font-semibold text-[#E97C72]"
                                    >
                                      Recusar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const res = store.approveAppointment(apt.id);
                                        notifyToast(
                                          res.ok ? 'ok' : 'err',
                                          res.ok
                                            ? 'Agendamento aprovado e cliente notificado.'
                                            : res.error ?? 'Erro'
                                        );
                                      }}
                                      className="min-h-[36px] cursor-pointer rounded-lg bg-[#E2C480] px-3 text-xs font-bold text-[#050506]"
                                    >
                                      Aprovar
                                    </button>
                                  </>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#A09D96]">
                                    <Lock size={12} /> Somente leitura
                                  </span>
                                )}
                              </div>
                            </div>
                          </ScrollItem>
                        ))
                      )}
                    </div>
                  </section>
                </ScrollItem>

                {/* Chart (owner/admin only) or Barber note */}
                <ScrollItem
                  kind="card"
                  exitDirection="right"
                  index={1}
                  className="w-full min-w-0 max-w-full lg:col-span-6"
                >
                  <section className="surface-obsidian h-full w-full min-w-0 max-w-full rounded-2xl p-5">
                    {!canViewFinance ? (
                      <div className="flex h-full flex-col justify-center space-y-3">
                        <ScrollItem kind="text" exitDirection="right">
                          <div className="flex items-center gap-2 text-[#E2C480]">
                            <Lock size={20} />
                            <h2 className="font-display text-lg font-bold">
                              Acesso Financeiro Restrito
                            </h2>
                          </div>
                          <p className="mt-2 text-sm text-[#A09D96]">
                            Você está conectado como <strong>{ROLE_LABELS[authUser.role]}</strong> (
                            {isBarber ? activeBarberName : authUser.fullName}). Indicadores
                            financeiros, preços e descontos são restritos ao proprietário ou a
                            perfis expressamente autorizados.
                          </p>
                        </ScrollItem>
                      </div>
                    ) : (
                      <>
                        <ScrollItem kind="text" exitDirection="right" index={0}>
                          <div className="mb-3 flex items-center justify-between gap-2">
                            <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                              Fluxo de caixa (últimos 7 dias)
                            </h2>
                            <button
                              type="button"
                              onClick={() => setSection('finance')}
                              className="cursor-pointer shrink-0 text-xs font-semibold text-[#E2C480] hover:underline"
                            >
                              Relatórios
                            </button>
                          </div>
                        </ScrollItem>
                        <div className="w-full min-w-0 max-w-full">
                          <RevenueChart data={chartData} />
                        </div>
                      </>
                    )}
                  </section>
                </ScrollItem>
              </div>

              <ScrollItem kind="text" variant="enterOnly">
                <EnvironmentNote text="Dados persistidos localmente neste navegador e sincronizados em tempo real com o App Clientes. Para operação multi-dispositivo real, configure as variáveis públicas do Supabase." />
              </ScrollItem>
            </div>
          )}

          {/* AGENDA */}
          {section === 'agenda' && (
            <div className="space-y-5">
              <ScrollItem variant="hero" kind="text" exitDirection="left">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={agendaStatusFilter}
                      onChange={(e) => setAgendaStatusFilter(e.target.value as 'all' | AppointmentStatus)}
                      className="h-10 rounded-lg border border-white/[0.08] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
                    >
                      <option value="all">Todos os status</option>
                      <option value="Pendente">Pendente</option>
                      <option value="Aguardando cliente">Aguardando cliente</option>
                      <option value="Confirmado">Confirmado</option>
                      <option value="Concluído">Concluído</option>
                      <option value="Recusado">Recusado</option>
                      <option value="Cancelado">Cancelado</option>
                    </select>

                    {!isBarber && (
                      <select
                        value={agendaBarberFilter}
                        onChange={(e) => setAgendaBarberFilter(e.target.value)}
                        className="h-10 rounded-lg border border-white/[0.08] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
                      >
                        <option value="all">Todos os barbeiros</option>
                        {state.barbers.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleExportAgendaCsv}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-white/[0.14] px-3.5 text-xs font-semibold text-[#F7E4B4] hover:border-[#E2C480]"
                  >
                    <Download size={14} /> Exportar CSV
                  </button>
                </div>
              </ScrollItem>

              {visibleAppointments.length === 0 ? (
                <ScrollItem kind="card" exitDirection="left">
                  <div className="surface-obsidian rounded-2xl p-8 text-center text-sm text-[#A09D96]">
                    Nenhum agendamento encontrado com os filtros selecionados.
                  </div>
                </ScrollItem>
              ) : (
                <div className="space-y-3">
                  {visibleAppointments.map((apt, idx) => (
                    <ScrollItem
                      key={apt.id}
                      kind="card"
                      exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                      index={idx}
                    >
                      <div className="surface-obsidian rounded-2xl p-5">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <ScrollItem kind="value" exitDirection={idx % 2 === 0 ? 'left' : 'right'} index={idx}>
                                <span className="font-display text-xl font-bold text-[#F7E4B4] tabular-nums">
                                  {apt.time}
                                </span>
                              </ScrollItem>
                              <span className="text-xs text-[#A09D96] tabular-nums">
                                {formatDateBr(apt.date)} · {apt.durationMinutes} min
                              </span>
                              <StatusText status={apt.status} />
                            </div>
                            <ScrollItem kind="text" exitDirection={idx % 2 === 0 ? 'left' : 'right'} index={idx}>
                              <h3 className="text-base font-bold text-[#F7F4EE]">{apt.clientName}</h3>
                              <p className="text-xs text-[#C8C4BC]">
                                {apt.serviceName} · {apt.barberName} ·{' '}
                                <strong className="tabular-nums text-[#F7E4B4]">
                                  {formatCurrency(apt.finalPrice)}
                                </strong>
                                {apt.couponCode ? ` (Cupom ${apt.couponCode})` : ''}
                              </p>
                              {apt.notes && (
                                <p className="text-xs italic text-[#A09D96]">Obs.: {apt.notes}</p>
                              )}
                              {apt.status === 'Aguardando cliente' && apt.proposedDate && (
                                <p className="text-xs text-[#79BFE6]">
                                  Sugestão enviada: {formatDateBr(apt.proposedDate)} às{' '}
                                  {apt.proposedTime}
                                </p>
                              )}
                            </ScrollItem>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {apt.status === 'Pendente' &&
                              (canApprove ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const res = store.approveAppointment(apt.id);
                                      notifyToast(
                                        res.ok ? 'ok' : 'err',
                                        res.ok
                                          ? 'Solicitação aprovada!'
                                          : res.error ?? 'Erro ao aprovar.'
                                      );
                                    }}
                                    className="min-h-[40px] cursor-pointer rounded-lg bg-[#E2C480] px-4 text-xs font-bold text-[#050506]"
                                  >
                                    Aprovar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setProposeModalApt(apt);
                                      setProposeDate(apt.date);
                                      setProposeTime('15:00');
                                    }}
                                    className="min-h-[40px] cursor-pointer rounded-lg border border-white/[0.14] px-3.5 text-xs font-semibold text-[#F7E4B4]"
                                  >
                                    Sugerir horário
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRejectModalApt(apt);
                                      setRejectReason('');
                                    }}
                                    className="min-h-[40px] cursor-pointer rounded-lg border border-[#6E3934] px-3.5 text-xs font-semibold text-[#E97C72]"
                                  >
                                    Recusar
                                  </button>
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs text-[#A09D96]">
                                  <Lock size={13} /> Sem permissão de aprovação
                                </span>
                              ))}

                            {apt.status === 'Confirmado' && canApprove && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCompleteModalApt(apt);
                                  setCompleteMethod('PIX');
                                }}
                                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#79CFA0] px-4 text-xs font-bold text-[#050506]"
                              >
                                <Check size={15} /> Concluir e lançar caixa
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </ScrollItem>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CLIENTS CRM */}
          {section === 'clients' && (
            <div className="w-full min-w-0 space-y-5">
              <ScrollItem variant="hero" kind="text" exitDirection="left" className="w-full min-w-0">
                <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative w-full min-w-0 sm:max-w-sm">
                    <Search
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A09D96]"
                    />
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Buscar cliente por nome ou e-mail..."
                      className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#121216] pl-10 pr-4 text-sm text-[#F7F4EE]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowArchivedClients((v) => !v)}
                      className="min-h-[42px] flex-1 cursor-pointer whitespace-nowrap rounded-xl border border-white/[0.08] px-3.5 text-xs font-semibold text-[#A09D96] hover:text-[#F7F4EE] sm:flex-none"
                    >
                      {showArchivedClients ? 'Ver ativos' : 'Ver arquivados'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewClientOpen(true)}
                      className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#E2C480] px-4 text-xs font-bold text-[#050506] sm:flex-none"
                    >
                      <Plus size={16} /> Novo cliente
                    </button>
                  </div>
                </div>
              </ScrollItem>

              <ScrollItem kind="card" exitDirection="left" className="w-full min-w-0 max-w-full">
                <div className="scroll-strip w-full min-w-0 max-w-full overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#121216]">
                  <table className="w-full min-w-[540px] text-left text-sm">
                    <thead className="border-b border-white/[0.08] text-xs text-[#A09D96]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Cliente</th>
                        <th className="px-4 py-3 font-medium">Contato</th>
                        <th className="px-4 py-3 text-right font-medium">Pontos</th>
                        <th className="px-4 py-3 text-right font-medium">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.08]">
                      {accessibleClients
                        .filter((c) => (showArchivedClients ? c.archived : !c.archived))
                        .filter((c) => {
                          const q = clientSearch.trim().toLowerCase();
                          return !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
                        })
                        .map((c) => (
                          <tr key={c.id} className="hover:bg-[#151519]/60">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-[#F7F4EE]">{c.name}</div>
                              <div className="text-xs text-[#A09D96]">{c.notes || 'Sem observações'}</div>
                            </td>
                            <td className="px-4 py-3 text-xs text-[#C8C4BC]">
                              <div>{c.phone}</div>
                              <div className="text-[#A09D96]">{c.email}</div>
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-[#F7E4B4] tabular-nums">
                              {c.loyaltyPoints} pts
                            </td>
                            <td className="px-4 py-3 text-right">
                              {c.archived ? (
                                <button
                                  type="button"
                                  onClick={() => store.restoreClient(c.id)}
                                  className="cursor-pointer text-xs font-semibold text-[#79CFA0] hover:underline"
                                >
                                  Restaurar
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => store.archiveClient(c.id)}
                                  className="cursor-pointer text-xs font-semibold text-[#E97C72] hover:underline"
                                >
                                  Arquivar
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </ScrollItem>
            </div>
          )}

          {/* SERVICES */}
          {section === 'services' && (
            <div className="space-y-5">
              <ScrollItem variant="hero" kind="text" exitDirection="left">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-[#A09D96]">
                    Serviços, preços e durações refletem instantaneamente no App Clientes.
                  </p>
                  {canManagePrices ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSrv(null);
                        setSrvName('');
                        setSrvCat('Cabelo');
                        setSrvDesc('');
                        setSrvDur('40');
                        setSrvPrice('55');
                        setSrvImgKey('corte');
                        setSrvFormOpen(true);
                      }}
                      className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#E2C480] px-4 text-xs font-bold text-[#050506]"
                    >
                      <Plus size={16} /> Novo serviço
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#EBB85E]">
                      <Lock size={14} /> Somente leitura (sem permissão para preços)
                    </span>
                  )}
                </div>
              </ScrollItem>

              <div className="grid gap-4 md:grid-cols-2">
                {state.services.map((srv, idx) => (
                  <ScrollItem
                    key={srv.id}
                    kind="card"
                    exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                    index={idx}
                    className="h-full"
                  >
                    <div className="surface-obsidian flex h-full flex-col justify-between rounded-2xl p-5">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <ScrollItem kind="text" exitDirection={idx % 2 === 0 ? 'left' : 'right'} index={idx}>
                            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
                              {srv.name}
                            </h3>
                            <p className="text-xs text-[#A09D96]">
                              {srv.category} · {srv.durationMinutes} min ·{' '}
                              {srv.active ? 'Ativo' : 'Oculto'}
                            </p>
                          </ScrollItem>
                          <ScrollItem kind="value" exitDirection={idx % 2 === 0 ? 'right' : 'left'} index={idx + 1} className="shrink-0">
                            <span className="text-base font-bold text-[#F7E4B4] tabular-nums">
                              {formatCurrency(srv.price)}
                            </span>
                          </ScrollItem>
                        </div>
                        <p className="mt-2.5 text-sm text-[#C8C4BC]">{srv.description}</p>
                      </div>
                      {canManagePrices && (
                        <div className="mt-4 flex items-center gap-2 border-t border-white/[0.08] pt-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSrv(srv);
                              setSrvName(srv.name);
                              setSrvCat(srv.category);
                              setSrvDesc(srv.description);
                              setSrvDur(String(srv.durationMinutes));
                              setSrvPrice(String(srv.price));
                              setSrvImgKey(srv.imageKey);
                              setSrvFormOpen(true);
                            }}
                            className="min-h-[38px] cursor-pointer rounded-lg border border-white/[0.14] px-3.5 text-xs font-semibold text-[#F7E4B4]"
                          >
                            Editar preço / dados
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const res = store.toggleServiceActive(srv.id);
                              if (!res.ok) notifyToast('err', res.error ?? '');
                            }}
                            className="min-h-[38px] cursor-pointer rounded-lg px-3 text-xs font-semibold text-[#A09D96] hover:text-[#F7F4EE]"
                          >
                            {srv.active ? 'Ocultar' : 'Reativar'}
                          </button>
                        </div>
                      )}
                    </div>
                  </ScrollItem>
                ))}
              </div>
            </div>
          )}

          {/* TEAM */}
          {section === 'team' && (
            <div className="space-y-5">
              <ScrollItem variant="hero" kind="text" exitDirection="left">
                <p className="text-sm text-[#A09D96]">
                  Gerencie horários individuais, folgas semanais e datas de férias de cada barbeiro.
                </p>
              </ScrollItem>
              <div className="grid gap-4 md:grid-cols-3">
                {state.barbers.map((b, idx) => (
                  <ScrollItem
                    key={b.id}
                    kind="card"
                    exitDirection={idx % 2 === 0 ? 'left' : 'right'}
                    index={idx}
                    className="h-full"
                  >
                    <div className="surface-obsidian flex h-full flex-col rounded-2xl p-5">
                      <div className="flex items-center gap-3">
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/[0.14] bg-[#151519]">
                          {b.imageUrl ? (
                            <img
                              src={b.imageUrl}
                              alt={b.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover object-top"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-[#E2C480]">
                              {b.initials}
                            </div>
                          )}
                        </div>
                        <ScrollItem kind="text" exitDirection={idx % 2 === 0 ? 'left' : 'right'} index={idx} className="min-w-0">
                          <h3 className="truncate font-display text-base font-bold text-[#F7F4EE]">
                            {b.name}
                          </h3>
                          <p className="truncate text-xs text-[#E2C480]">{b.title}</p>
                        </ScrollItem>
                      </div>
                      <div className="mt-4 flex-1 space-y-1 text-xs text-[#A09D96]">
                        <p>Expediente: {b.workStart} às {b.workEnd}</p>
                        <p>Folgas: {b.daysOff.length ? b.daysOff.map((d) => WEEKDAYS[d]).join(', ') : 'Nenhuma'}</p>
                        <p>Especialidades: {b.specialties.join(' · ')}</p>
                        <p>Férias/Bloqueios: {b.vacationDates.length} data(s)</p>
                      </div>
                      {canManageTeam && (
                        <button
                          type="button"
                          onClick={() => {
                            setBrbEditing(b);
                            setBrbName(b.name);
                            setBrbTitle(b.title);
                            setBrbStart(b.workStart);
                            setBrbEnd(b.workEnd);
                            setBrbSpecs(b.specialties.join(', '));
                            setBrbVacationInput('');
                          }}
                          className="mt-4 min-h-[40px] cursor-pointer rounded-xl border border-white/[0.14] text-xs font-semibold text-[#F7E4B4] hover:border-[#E2C480]"
                        >
                          Editar escala / férias
                        </button>
                      )}
                    </div>
                  </ScrollItem>
                ))}
              </div>
            </div>
          )}

          {/* HOURS & HOLIDAYS */}
          {section === 'hours' && (
            <div className="space-y-6">
              {!canEditHours && (
                <EnvironmentNote text="Somente o proprietário pode alterar os horários gerais de funcionamento e feriados." />
              )}
              <div className="surface-obsidian grid gap-5 rounded-2xl p-6 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="text-xs text-[#A09D96]">Abertura</span>
                  <input
                    type="time"
                    disabled={!canEditHours}
                    value={state.settings.openTime}
                    onChange={(e) => store.updateSettings({ openTime: e.target.value })}
                    className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-[#A09D96]">Fechamento</span>
                  <input
                    type="time"
                    disabled={!canEditHours}
                    value={state.settings.closeTime}
                    onChange={(e) => store.updateSettings({ closeTime: e.target.value })}
                    className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-[#A09D96]">Intervalo de agenda (min)</span>
                  <select
                    disabled={!canEditHours}
                    value={state.settings.slotIntervalMinutes}
                    onChange={(e) =>
                      store.updateSettings({ slotIntervalMinutes: Number(e.target.value) })
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                  >
                    <option value={15}>15 min</option>
                    <option value={20}>20 min</option>
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>60 min</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-[#A09D96]">Início almoço</span>
                  <input
                    type="time"
                    disabled={!canEditHours}
                    value={state.settings.lunchStart}
                    onChange={(e) => store.updateSettings({ lunchStart: e.target.value })}
                    className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-[#A09D96]">Fim almoço</span>
                  <input
                    type="time"
                    disabled={!canEditHours}
                    value={state.settings.lunchEnd}
                    onChange={(e) => store.updateSettings({ lunchEnd: e.target.value })}
                    className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-[#A09D96]">Prazo p/ cancelamento (horas antes)</span>
                  <input
                    type="number"
                    min={0}
                    max={48}
                    disabled={!canEditHours}
                    value={state.settings.cancellationHoursLimit}
                    onChange={(e) =>
                      store.updateSettings({ cancellationHoursLimit: Number(e.target.value) })
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                  />
                </label>
              </div>

              <div className="surface-obsidian space-y-4 rounded-2xl p-6">
                <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                  Dias fechados na semana
                </h2>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((day, idx) => {
                    const closed = state.settings.closedWeekdays.includes(idx);
                    return (
                      <button
                        key={day}
                        type="button"
                        disabled={!canEditHours}
                        onClick={() => {
                          const next = closed
                            ? state.settings.closedWeekdays.filter((d) => d !== idx)
                            : [...state.settings.closedWeekdays, idx];
                          store.updateSettings({ closedWeekdays: next });
                        }}
                        className={`min-h-[42px] min-w-[60px] cursor-pointer rounded-xl border text-xs font-semibold ${
                          closed
                            ? 'border-[#E97C72] bg-[#261514] text-[#E97C72]'
                            : 'border-white/[0.08] bg-[#0E0E11] text-[#F7F4EE]'
                        }`}
                      >
                        {day} {closed ? '· Fech.' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="surface-obsidian space-y-4 rounded-2xl p-6">
                <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                  Feriados e datas bloqueadas
                </h2>
                {!isBarber && (
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="date"
                      value={newHoliday}
                      onChange={(e) => setNewHoliday(e.target.value)}
                      className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newHoliday || state.settings.holidays.includes(newHoliday)) return;
                        store.updateSettings({
                          holidays: [...state.settings.holidays, newHoliday].sort(),
                        });
                        setNewHoliday('');
                      }}
                      className="min-h-[44px] cursor-pointer rounded-xl bg-[#E2C480] px-4 text-xs font-bold text-[#050506]"
                    >
                      Bloquear data
                    </button>
                  </div>
                )}
                {state.settings.holidays.length === 0 ? (
                  <p className="text-sm text-[#A09D96]">Nenhum feriado cadastrado.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {state.settings.holidays.map((date) => (
                      <div
                        key={date}
                        className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-3 py-2 text-xs tabular-nums"
                      >
                        <span>{formatDateBr(date)}</span>
                        {!isBarber && (
                          <button
                            type="button"
                            onClick={() =>
                              store.updateSettings({
                                holidays: state.settings.holidays.filter((d) => d !== date),
                              })
                            }
                            className="cursor-pointer text-[#E97C72]"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* INVENTORY */}
          {section === 'inventory' && (
            <div className="space-y-6">
              <ScrollItem variant="hero" kind="text" exitDirection="left">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-[#A09D96]">
                    Controle de produtos, estoque mínimo e histórico de entradas e saídas.
                  </p>
                  {canEditInventoryPrices ? (
                    <button
                      type="button"
                      onClick={() => setNewProdOpen(true)}
                      className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#E2C480] px-4 text-xs font-bold text-[#050506]"
                    >
                      <Plus size={16} /> Novo produto
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#EBB85E]">
                      <Lock size={14} /> Preços e custos restritos ao proprietário
                    </span>
                  )}
                </div>
              </ScrollItem>

              <div className="scroll-strip w-full min-w-0 max-w-full overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#121216]">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="border-b border-white/[0.08] text-xs text-[#A09D96]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Produto</th>
                      <th className="px-4 py-3 font-medium">Categoria</th>
                      <th className="px-4 py-3 text-right font-medium">Saldo</th>
                      {canViewInventoryCosts && (
                        <th className="px-4 py-3 text-right font-medium">Custo</th>
                      )}
                      <th className="px-4 py-3 text-right font-medium">Venda</th>
                      <th className="px-4 py-3 text-right font-medium">Movimentar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    {state.inventory.map((p) => {
                      const low = p.quantity <= p.minStock;
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#F7F4EE]">{p.name}</div>
                            <div className="text-xs text-[#A09D96]">SKU: {p.sku}</div>
                          </td>
                          <td className="px-4 py-3 text-[#C8C4BC]">{p.category}</td>
                          <td
                            className={`px-4 py-3 text-right font-bold tabular-nums ${
                              low ? 'text-[#E97C72]' : 'text-[#79CFA0]'
                            }`}
                          >
                            {p.quantity} {low ? '(baixo)' : ''}
                          </td>
                          {canViewInventoryCosts && (
                            <td className="px-4 py-3 text-right tabular-nums text-[#A09D96]">
                              {formatCurrency(p.costPrice)}
                            </td>
                          )}
                          <td className="px-4 py-3 text-right tabular-nums text-[#F7E4B4]">
                            {p.salePrice > 0 ? formatCurrency(p.salePrice) : 'Uso interno'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {canMoveInventory ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoveProdId(p.id);
                                  setMoveType('entrada');
                                  setMoveQty('1');
                                  setMoveReason('');
                                }}
                                className="cursor-pointer text-xs font-semibold text-[#E2C480] hover:underline"
                              >
                                Entrada / Saída
                              </button>
                            ) : (
                              <span className="text-xs text-[#A09D96]">Somente leitura</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <section className="surface-obsidian rounded-2xl p-5">
                <h2 className="font-display mb-3 text-lg font-bold text-[#F7E4B4]">
                  Últimas movimentações
                </h2>
                <div className="divide-y divide-white/[0.08] text-xs">
                  {state.stockMovements.slice(0, 8).map((m) => (
                    <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <span
                          className={`font-bold ${
                            m.type === 'entrada' ? 'text-[#79CFA0]' : 'text-[#E97C72]'
                          }`}
                        >
                          {m.type === 'entrada' ? `+${m.quantity}` : `-${m.quantity}`}
                        </span>{' '}
                        <span className="font-semibold text-[#F7F4EE]">{m.productName}</span>
                        <span className="text-[#A09D96]"> · {m.reason}</span>
                      </div>
                      <span className="text-[#A09D96]">
                        {formatDateBr(m.date)} · {m.operator}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* FINANCE */}
          {section === 'finance' && (
            <div className="space-y-6">
              {!canViewFinance ? (
                <div className="surface-obsidian flex flex-col items-center justify-center rounded-2xl p-10 text-center">
                  <Lock size={32} className="text-[#E2C480]" />
                  <h2 className="font-display mt-3 text-xl font-bold text-[#F7F4EE]">
                    Acesso restrito
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-[#A09D96]">
                    Barbeiros não possuem permissão para visualizar ou alterar valores financeiros,
                    despesas, lucros ou relatórios.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex gap-1 rounded-xl border border-white/[0.08] bg-[#121216] p-1">
                      {(
                        [
                          { id: 'today', label: 'Hoje' },
                          { id: '7d', label: '7 dias' },
                          { id: '30d', label: '30 dias' },
                          { id: 'all', label: 'Tudo' },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setFinPeriod(p.id)}
                          className={`min-h-[36px] cursor-pointer rounded-lg px-3 text-xs font-semibold ${
                            finPeriod === p.id
                              ? 'bg-[#E2C480] text-[#050506]'
                              : 'text-[#A09D96] hover:text-[#F7F4EE]'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2 no-print">
                      <button
                        type="button"
                        onClick={handleExportFinanceCsv}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.14] px-3.5 text-xs font-semibold text-[#F7E4B4] hover:border-[#E2C480]"
                      >
                        <FileSpreadsheet size={15} /> Exportar Excel (CSV)
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.14] px-3.5 text-xs font-semibold text-[#F7E4B4] hover:border-[#E2C480]"
                      >
                        <Printer size={15} /> Exportar PDF
                      </button>
                    </div>
                  </div>

                  <div className="grid w-full min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <ScrollItem variant="hero" kind="card" exitDirection="left" index={0} className="min-w-0">
                      <div className="surface-obsidian h-full rounded-2xl p-5">
                        <ScrollItem variant="hero" kind="text" exitDirection="left" index={0}>
                          <p className="text-xs text-[#A09D96]">Receitas</p>
                        </ScrollItem>
                        <ScrollItem variant="hero" kind="value" exitDirection="left" index={1}>
                          <p className="font-display mt-1 text-2xl font-bold text-[#79CFA0] tabular-nums">
                            <AnimatedNumber value={finSummary.receitas} format={formatCurrency} />
                          </p>
                        </ScrollItem>
                      </div>
                    </ScrollItem>
                    <ScrollItem variant="hero" kind="card" exitDirection="right" index={1} className="min-w-0">
                      <div className="surface-obsidian h-full rounded-2xl p-5">
                        <ScrollItem variant="hero" kind="text" exitDirection="right" index={1}>
                          <p className="text-xs text-[#A09D96]">Despesas</p>
                        </ScrollItem>
                        <ScrollItem variant="hero" kind="value" exitDirection="right" index={2}>
                          <p className="font-display mt-1 text-2xl font-bold text-[#E97C72] tabular-nums">
                            <AnimatedNumber value={finSummary.despesas} format={formatCurrency} />
                          </p>
                        </ScrollItem>
                      </div>
                    </ScrollItem>
                    <ScrollItem variant="hero" kind="card" exitDirection="left" index={2} className="min-w-0">
                      <div className="surface-obsidian h-full rounded-2xl p-5">
                        <ScrollItem variant="hero" kind="text" exitDirection="left" index={2}>
                          <p className="text-xs text-[#A09D96]">Lucro líquido</p>
                        </ScrollItem>
                        <ScrollItem variant="hero" kind="value" exitDirection="left" index={3}>
                          <p className="font-display mt-1 text-2xl font-bold text-[#F7E4B4] tabular-nums">
                            <AnimatedNumber value={finSummary.lucro} format={formatCurrency} />
                          </p>
                        </ScrollItem>
                      </div>
                    </ScrollItem>
                    <ScrollItem variant="hero" kind="card" exitDirection="right" index={3} className="min-w-0">
                      <div className="surface-obsidian h-full rounded-2xl p-5">
                        <ScrollItem variant="hero" kind="text" exitDirection="right" index={3}>
                          <p className="text-xs text-[#A09D96]">Ticket médio</p>
                        </ScrollItem>
                        <ScrollItem variant="hero" kind="value" exitDirection="right" index={4}>
                          <p className="font-display mt-1 text-2xl font-bold text-[#F7F4EE] tabular-nums">
                            <AnimatedNumber value={finSummary.ticketMedio} format={formatCurrency} />
                          </p>
                        </ScrollItem>
                      </div>
                    </ScrollItem>
                  </div>

                  <ScrollItem kind="card" exitDirection="right" className="w-full min-w-0 max-w-full">
                    <div className="surface-obsidian w-full min-w-0 max-w-full rounded-2xl p-5">
                      <ScrollItem kind="text" exitDirection="right">
                        <h2 className="font-display mb-3 text-lg font-bold text-[#F7E4B4]">
                          Comparativo diário (7 dias)
                        </h2>
                      </ScrollItem>
                      <RevenueChart data={chartData} />
                    </div>
                  </ScrollItem>

                  {/* Add Manual Entry */}
                  <form
                    className="surface-obsidian grid gap-3 rounded-2xl p-5 sm:grid-cols-6 no-print"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const res = store.addFinanceEntry({
                        type: finType,
                        category: finCat,
                        description: finDesc,
                        amount: Number(finAmount),
                        method: finMethod,
                        date: finDate,
                      });
                      if (res.ok) {
                        setFinDesc('');
                        setFinAmount('');
                        notifyToast('ok', 'Lançamento registrado no caixa.');
                      } else {
                        notifyToast('err', res.error ?? '');
                      }
                    }}
                  >
                    <select
                      value={finType}
                      onChange={(e) => setFinType(e.target.value as 'receita' | 'despesa')}
                      className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-xs text-[#F7F4EE]"
                    >
                      <option value="receita">Receita</option>
                      <option value="despesa">Despesa</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Categoria"
                      value={finCat}
                      onChange={(e) => setFinCat(e.target.value)}
                      className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-xs text-[#F7F4EE]"
                    />
                    <input
                      type="text"
                      placeholder="Descrição"
                      required
                      value={finDesc}
                      onChange={(e) => setFinDesc(e.target.value)}
                      className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-xs text-[#F7F4EE] sm:col-span-2"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="Valor R$"
                      required
                      value={finAmount}
                      onChange={(e) => setFinAmount(e.target.value)}
                      className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-xs text-[#F7F4EE]"
                    />
                    <button
                      type="submit"
                      className="h-11 cursor-pointer rounded-xl bg-[#E2C480] px-4 text-xs font-bold text-[#050506]"
                    >
                      Lançar
                    </button>
                    <div className="flex flex-wrap items-center gap-2 sm:col-span-6">
                      <select
                        value={finMethod}
                        onChange={(e) => setFinMethod(e.target.value as PaymentMethod)}
                        className="h-9 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2.5 text-xs text-[#A09D96]"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        value={finDate}
                        onChange={(e) => setFinDate(e.target.value)}
                        className="h-9 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2.5 text-xs text-[#A09D96]"
                      />
                    </div>
                  </form>

                  <ScrollItem kind="card" exitDirection="left" className="w-full min-w-0 max-w-full">
                    <div className="scroll-strip w-full min-w-0 max-w-full overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#121216]">
                      <table className="w-full min-w-[540px] text-left text-sm">
                        <thead className="border-b border-white/[0.08] text-xs text-[#A09D96]">
                          <tr>
                            <th className="px-4 py-3 font-medium">Data</th>
                            <th className="px-4 py-3 font-medium">Descrição</th>
                            <th className="px-4 py-3 font-medium">Método</th>
                            <th className="px-4 py-3 text-right font-medium">Valor</th>
                            <th className="px-4 py-3 text-right font-medium no-print">Ação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.08]">
                          {filteredFinance.map((f) => (
                            <tr key={f.id}>
                              <td className="px-4 py-3 text-xs tabular-nums text-[#A09D96]">
                                {formatDateBr(f.date)}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-[#F7F4EE]">{f.description}</div>
                                <div className="text-xs text-[#A09D96]">{f.category}</div>
                              </td>
                              <td className="px-4 py-3 text-xs text-[#C8C4BC]">{f.method}</td>
                              <td
                                className={`px-4 py-3 text-right font-bold tabular-nums ${
                                  f.type === 'receita' ? 'text-[#79CFA0]' : 'text-[#E97C72]'
                                }`}
                              >
                                {f.type === 'receita' ? '+' : '-'} {formatCurrency(f.amount)}
                              </td>
                              <td className="px-4 py-3 text-right no-print">
                                <button
                                  type="button"
                                  onClick={() => store.deleteFinanceEntry(f.id)}
                                  aria-label="Excluir lançamento"
                                  className="cursor-pointer text-[#A09D96] hover:text-[#E97C72]"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </ScrollItem>
                </>
              )}
            </div>
          )}

          {/* LOYALTY, COUPONS & CAMPAIGNS */}
          {section === 'loyalty' && (
            <div className="space-y-6">
              {!canAccessAdminModule(authUser, 'loyalty') ? (
                <div className="surface-obsidian flex flex-col items-center justify-center rounded-2xl p-10 text-center">
                  <Lock size={32} className="text-[#E2C480]" />
                  <h2 className="font-display mt-3 text-xl font-bold text-[#F7F4EE]">
                    Acesso restrito
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-[#A09D96]">
                    Barbeiros não podem editar cupons, descontos ou regras do programa de
                    fidelidade.
                  </p>
                </div>
              ) : (
                <>
                  {/* Campaigns */}
                  <form
                    className="surface-obsidian space-y-4 rounded-2xl p-6"
                    onSubmit={(e) => {
                      e.preventDefault();
                      store.sendCampaign(campTitle, campBody);
                      setCampTitle('');
                      setCampBody('');
                      notifyToast('ok', 'Comunicado enviado para a central de notificações do App Clientes.');
                    }}
                  >
                    <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                      Disparar comunicado aos clientes
                    </h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        required
                        placeholder="Título da campanha ou aviso"
                        value={campTitle}
                        onChange={(e) => setCampTitle(e.target.value)}
                        className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Mensagem curta para os clientes"
                        value={campBody}
                        onChange={(e) => setCampBody(e.target.value)}
                        className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[#E2C480] px-5 text-xs font-bold text-[#050506]"
                    >
                      <Send size={14} /> Enviar comunicado
                    </button>
                  </form>

                  {/* Coupons */}
                  <div className="surface-obsidian space-y-4 rounded-2xl p-6">
                    <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                      Cupons promocionais
                    </h2>
                    {canManagePrices ? (
                      <form
                        className="grid gap-3 sm:grid-cols-6"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const res = store.saveCoupon({
                            code: cpnCode,
                            description: cpnDesc || 'Promoção especial Roger\'s Barber',
                            discountType: cpnType,
                            discountValue: Number(cpnVal),
                            minSpend: Number(cpnMin),
                            expiresAt: cpnExp,
                            active: true,
                          });
                          if (res.ok) {
                            setCpnCode('');
                            setCpnDesc('');
                            notifyToast('ok', 'Cupom criado e já válido no App Clientes.');
                          } else {
                            notifyToast('err', res.error ?? '');
                          }
                        }}
                      >
                        <input
                          type="text"
                          required
                          placeholder="CÓDIGO"
                          value={cpnCode}
                          onChange={(e) => setCpnCode(e.target.value.toUpperCase())}
                          className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-xs font-bold text-[#F7F4EE]"
                        />
                        <input
                          type="text"
                          placeholder="Descrição"
                          value={cpnDesc}
                          onChange={(e) => setCpnDesc(e.target.value)}
                          className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-xs text-[#F7F4EE] sm:col-span-2"
                        />
                        <select
                          value={cpnType}
                          onChange={(e) => setCpnType(e.target.value as 'percent' | 'fixed')}
                          className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-xs text-[#F7F4EE]"
                        >
                          <option value="percent">% Desconto</option>
                          <option value="fixed">R$ Fixo</option>
                        </select>
                        <input
                          type="number"
                          min="1"
                          placeholder="Valor"
                          value={cpnVal}
                          onChange={(e) => setCpnVal(e.target.value)}
                          className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-xs text-[#F7F4EE]"
                        />
                        <button
                          type="submit"
                          className="h-11 cursor-pointer rounded-xl bg-[#E2C480] px-4 text-xs font-bold text-[#050506]"
                        >
                          Criar cupom
                        </button>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#A09D96] sm:col-span-6">
                          <span>Mínimo R$:</span>
                          <input
                            type="number"
                            min="0"
                            value={cpnMin}
                            onChange={(e) => setCpnMin(e.target.value)}
                            className="h-9 w-24 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2 text-[#F7F4EE]"
                          />
                          <span>Validade:</span>
                          <input
                            type="date"
                            value={cpnExp}
                            onChange={(e) => setCpnExp(e.target.value)}
                            className="h-9 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2 text-[#F7F4EE]"
                          />
                        </div>
                      </form>
                    ) : (
                      <p className="inline-flex items-center gap-1.5 text-xs text-[#EBB85E]">
                        <Lock size={14} /> Criação e edição de descontos exigem permissão de preços.
                      </p>
                    )}

                    <div className="divide-y divide-white/[0.08] pt-2">
                      {state.coupons.map((c) => (
                        <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <div>
                            <span className="font-mono text-sm font-bold text-[#F7E4B4]">{c.code}</span>
                            <span className="ml-2 text-xs text-[#C8C4BC]">
                              {c.discountType === 'percent'
                                ? `${c.discountValue}% off`
                                : `${formatCurrency(c.discountValue)} off`}{' '}
                              · {c.description}
                            </span>
                            <div className="text-xs text-[#A09D96]">
                              Mínimo {formatCurrency(c.minSpend)} · Expira em {formatDateBr(c.expiresAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!canManagePrices}
                            onClick={() => {
                              const res = store.toggleCoupon(c.id);
                              if (!res.ok) notifyToast('err', res.error ?? 'Sem permissão.');
                            }}
                            className={`min-h-[36px] cursor-pointer rounded-lg border px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                              c.active
                                ? 'border-[#3E6D50] text-[#79CFA0]'
                                : 'border-white/[0.08] text-[#A09D96]'
                            }`}
                          >
                            {c.active ? 'Ativo' : 'Pausado'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* SETTINGS, USER MANAGEMENT & SUPABASE STATUS */}
          {section === 'settings' && (
            <div className="space-y-6">
              {/* Owner-only Real User & Permission Management */}
              <UserManagementPanel currentUser={authUser} onNotify={notifyToast} />

              {/* Supabase Diagnostics */}
              <div className="surface-obsidian space-y-4 rounded-2xl p-6">
                <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                  Status da integração Supabase
                </h2>
                <p className="text-sm text-[#C8C4BC]">
                  Estado atual:{' '}
                  <strong>
                    {getSupabaseConfig().isConfigured
                      ? 'Variáveis públicas detectadas'
                      : 'Não configurado neste ambiente (modo local ativo)'}
                  </strong>
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await testSupabaseConnection();
                    setSupaResult(res.message);
                  }}
                  className="min-h-[42px] cursor-pointer rounded-xl border border-white/[0.14] px-4 text-xs font-semibold text-[#F7E4B4] hover:border-[#E2C480]"
                >
                  Verificar conexão Supabase
                </button>
                {supaResult && <p className="text-xs text-[#A09D96]">{supaResult}</p>}
              </div>

              {/* Accessibility shortcut + Reset */}
              <div className="surface-obsidian flex flex-wrap items-center justify-between gap-4 rounded-2xl p-6">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#F7F4EE]">
                    Som, acessibilidade e dados
                  </h2>
                  <p className="text-xs text-[#A09D96]">
                    Ajuste efeitos sonoros, redução de movimento ou restaure a base inicial de
                    demonstração.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPrefsOpen(true)}
                    className="min-h-[42px] cursor-pointer rounded-xl border border-white/[0.14] px-4 text-xs font-semibold text-[#F7E4B4]"
                  >
                    Som e movimento
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#6E3934] px-4 text-xs font-semibold text-[#E97C72]"
                  >
                    <RotateCcw size={14} /> Restaurar dados iniciais
                  </button>
                </div>
              </div>
            </div>
          )}
          </>
          )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* MODALS */}
      {rejectModalApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="surface-obsidian w-full max-w-md rounded-2xl p-6">
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
              Recusar solicitação de {rejectModalApt.clientName}
            </h3>
            <label className="mt-4 block">
              <span className="text-xs text-[#A09D96]">Motivo (enviado ao cliente)</span>
              <input
                type="text"
                autoFocus
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ex.: Horário indisponível, manutenção..."
                className="mt-1.5 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalApt(null)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  store.rejectAppointment(rejectModalApt.id, rejectReason);
                  setRejectModalApt(null);
                  notifyToast('ok', 'Solicitação recusada e cliente notificado.');
                }}
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#E97C72] px-5 text-xs font-bold text-[#050506]"
              >
                Confirmar recusa
              </button>
            </div>
          </div>
        </div>
      )}

      {proposeModalApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="surface-obsidian w-full max-w-md rounded-2xl p-6">
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
              Sugerir horário alternativo
            </h3>
            <p className="mt-1 text-xs text-[#A09D96]">
              Para {proposeModalApt.clientName} · {proposeModalApt.serviceName}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs text-[#A09D96]">Nova data</span>
                <input
                  type="date"
                  value={proposeDate}
                  onChange={(e) => setProposeDate(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
              <label className="block">
                <span className="text-xs text-[#A09D96]">Novo horário</span>
                <input
                  type="time"
                  value={proposeTime}
                  onChange={(e) => setProposeTime(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setProposeModalApt(null)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  store.proposeAlternativeTime(proposeModalApt.id, proposeDate, proposeTime);
                  setProposeModalApt(null);
                  notifyToast('ok', 'Sugestão enviada para aprovação do cliente.');
                }}
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#E2C480] px-5 text-xs font-bold text-[#050506]"
              >
                Enviar sugestão
              </button>
            </div>
          </div>
        </div>
      )}

      {completeModalApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="surface-obsidian w-full max-w-sm rounded-2xl p-6">
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
              Concluir atendimento
            </h3>
            <p className="mt-1 text-xs text-[#A09D96]">
              {completeModalApt.serviceName} · {formatCurrency(completeModalApt.finalPrice)}
            </p>
            <label className="mt-4 block">
              <span className="text-xs text-[#A09D96]">Forma de pagamento recebida</span>
              <select
                value={completeMethod}
                onChange={(e) => setCompleteMethod(e.target.value as PaymentMethod)}
                className="mt-1.5 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompleteModalApt(null)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  store.completeAppointment(completeModalApt.id, completeMethod);
                  setCompleteModalApt(null);
                  notifyToast('ok', 'Atendimento concluído, receita lançada e pontos creditados!');
                }}
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#79CFA0] px-5 text-xs font-bold text-[#050506]"
              >
                Confirmar conclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {newClientOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const res = store.addClientAdmin({
                name: cliName,
                phone: cliPhone,
                email: cliEmail,
                notes: cliNotes,
              });
              if (res.ok) {
                setNewClientOpen(false);
                setCliName('');
                setCliPhone('');
                setCliEmail('');
                setCliNotes('');
                notifyToast('ok', 'Cliente cadastrado com sucesso.');
              } else {
                notifyToast('err', res.error ?? '');
              }
            }}
            className="surface-obsidian w-full max-w-md space-y-3 rounded-2xl p-6"
          >
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">Novo cliente</h3>
            <input
              type="text"
              required
              placeholder="Nome completo"
              value={cliName}
              onChange={(e) => setCliName(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <input
              type="tel"
              placeholder="Telefone"
              value={cliPhone}
              onChange={(e) => setCliPhone(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <input
              type="email"
              placeholder="E-mail"
              value={cliEmail}
              onChange={(e) => setCliEmail(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <input
              type="text"
              placeholder="Preferências / observações"
              value={cliNotes}
              onChange={(e) => setCliNotes(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewClientOpen(false)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#E2C480] px-5 text-xs font-bold text-[#050506]"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {srvFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const res = store.saveService({
                id: editingSrv?.id,
                name: srvName,
                category: srvCat,
                description: srvDesc,
                durationMinutes: Number(srvDur),
                price: Number(srvPrice),
                imageKey: srvImgKey,
                active: editingSrv?.active ?? true,
              });
              if (res.ok) {
                setSrvFormOpen(false);
                notifyToast('ok', 'Serviço salvo e sincronizado com o App Clientes.');
              } else {
                notifyToast('err', res.error ?? '');
              }
            }}
            className="surface-obsidian w-full max-w-md space-y-3 rounded-2xl p-6"
          >
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
              {editingSrv ? 'Editar serviço' : 'Novo serviço'}
            </h3>
            <input
              type="text"
              required
              placeholder="Nome do serviço"
              value={srvName}
              onChange={(e) => setSrvName(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select
                value={srvCat}
                onChange={(e) => setSrvCat(e.target.value as ServiceItem['category'])}
                className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
              >
                <option value="Cabelo">Cabelo</option>
                <option value="Barba">Barba</option>
                <option value="Ritual">Ritual</option>
                <option value="Acabamento">Acabamento</option>
              </select>
              <select
                value={srvImgKey}
                onChange={(e) => setSrvImgKey(e.target.value as ServiceItem['imageKey'])}
                className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
              >
                <option value="corte">Foto: Corte</option>
                <option value="barba">Foto: Barba</option>
                <option value="combo">Foto: Ritual</option>
                <option value="acabamento">Foto: Acabamento</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs text-[#A09D96]">
                Duração (min)
                <input
                  type="number"
                  min={10}
                  required
                  value={srvDur}
                  onChange={(e) => setSrvDur(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
              <label className="block text-xs text-[#A09D96]">
                Preço (R$)
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  required
                  value={srvPrice}
                  onChange={(e) => setSrvPrice(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
            </div>
            <textarea
              rows={2}
              placeholder="Descrição do serviço"
              value={srvDesc}
              onChange={(e) => setSrvDesc(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] p-3 text-sm text-[#F7F4EE]"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSrvFormOpen(false)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#E2C480] px-5 text-xs font-bold text-[#050506]"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {brbEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              store.saveBarber({
                ...brbEditing,
                name: brbName,
                title: brbTitle,
                workStart: brbStart,
                workEnd: brbEnd,
                specialties: brbSpecs
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
                vacationDates: brbVacationInput
                  ? Array.from(new Set([...brbEditing.vacationDates, brbVacationInput]))
                  : brbEditing.vacationDates,
              });
              setBrbEditing(null);
              notifyToast('ok', 'Escala do barbeiro atualizada.');
            }}
            className="surface-obsidian w-full max-w-md space-y-3 rounded-2xl p-6"
          >
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
              Editar profissional
            </h3>
            <input
              type="text"
              required
              value={brbName}
              onChange={(e) => setBrbName(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <input
              type="text"
              value={brbTitle}
              onChange={(e) => setBrbTitle(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs text-[#A09D96]">
                Início
                <input
                  type="time"
                  value={brbStart}
                  onChange={(e) => setBrbStart(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
              <label className="text-xs text-[#A09D96]">
                Fim
                <input
                  type="time"
                  value={brbEnd}
                  onChange={(e) => setBrbEnd(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
            </div>
            <input
              type="text"
              placeholder="Especialidades separadas por vírgula"
              value={brbSpecs}
              onChange={(e) => setBrbSpecs(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <label className="block text-xs text-[#A09D96]">
              Adicionar data de férias / folga extra
              <input
                type="date"
                value={brbVacationInput}
                onChange={(e) => setBrbVacationInput(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBrbEditing(null)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#E2C480] px-5 text-xs font-bold text-[#050506]"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {moveProdId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const res = store.moveStock(moveProdId, moveType, Number(moveQty), moveReason);
              if (res.ok) {
                setMoveProdId(null);
                notifyToast('ok', 'Movimentação registrada.');
              } else {
                notifyToast('err', res.error ?? '');
              }
            }}
            className="surface-obsidian w-full max-w-sm space-y-3 rounded-2xl p-6"
          >
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
              Movimentar estoque
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMoveType('entrada')}
                className={`min-h-[40px] cursor-pointer rounded-xl border text-xs font-bold ${
                  moveType === 'entrada'
                    ? 'border-[#79CFA0] bg-[#14251B] text-[#79CFA0]'
                    : 'border-white/[0.08] text-[#A09D96]'
                }`}
              >
                Entrada (+)
              </button>
              <button
                type="button"
                onClick={() => setMoveType('saida')}
                className={`min-h-[40px] cursor-pointer rounded-xl border text-xs font-bold ${
                  moveType === 'saida'
                    ? 'border-[#E97C72] bg-[#261514] text-[#E97C72]'
                    : 'border-white/[0.08] text-[#A09D96]'
                }`}
              >
                Saída (-)
              </button>
            </div>
            <input
              type="number"
              min={1}
              required
              value={moveQty}
              onChange={(e) => setMoveQty(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <input
              type="text"
              placeholder="Motivo (ex.: venda, reposição)"
              value={moveReason}
              onChange={(e) => setMoveReason(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMoveProdId(null)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#E2C480] px-5 text-xs font-bold text-[#050506]"
              >
                Confirmar
              </button>
            </div>
          </form>
        </div>
      )}

      {newProdOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const res = store.saveProduct({
                name: prodName,
                sku: prodSku || `RB-${Date.now().toString().slice(-4)}`,
                category: prodCat,
                quantity: Number(prodQty),
                minStock: Number(prodMin),
                costPrice: Number(prodCost),
                salePrice: Number(prodSale),
              });
              if (res.ok) {
                setNewProdOpen(false);
                setProdName('');
                setProdSku('');
                notifyToast('ok', 'Produto adicionado ao estoque.');
              } else {
                notifyToast('err', res.error ?? 'Sem permissão.');
              }
            }}
            className="surface-obsidian w-full max-w-md space-y-3 rounded-2xl p-6"
          >
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">Novo produto</h3>
            <input
              type="text"
              required
              placeholder="Nome do produto"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3.5 text-sm text-[#F7F4EE]"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                placeholder="SKU"
                value={prodSku}
                onChange={(e) => setProdSku(e.target.value)}
                className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
              />
              <input
                type="text"
                placeholder="Categoria"
                value={prodCat}
                onChange={(e) => setProdCat(e.target.value)}
                className="h-11 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs text-[#A09D96]">
                Qtd. inicial
                <input
                  type="number"
                  min={0}
                  value={prodQty}
                  onChange={(e) => setProdQty(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
              <label className="text-xs text-[#A09D96]">
                Estoque mínimo
                <input
                  type="number"
                  min={0}
                  value={prodMin}
                  onChange={(e) => setProdMin(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
              <label className="text-xs text-[#A09D96]">
                Custo R$
                <input
                  type="number"
                  step="0.01"
                  value={prodCost}
                  onChange={(e) => setProdCost(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
              <label className="text-xs text-[#A09D96]">
                Venda R$
                <input
                  type="number"
                  step="0.01"
                  value={prodSale}
                  onChange={(e) => setProdSale(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/[0.08] bg-[#0E0E11] px-3 text-sm text-[#F7F4EE]"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewProdOpen(false)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#E2C480] px-5 text-xs font-bold text-[#050506]"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="surface-obsidian w-full max-w-sm rounded-2xl p-6">
            <h3 className="font-display text-lg font-bold text-[#F7F4EE]">
              Restaurar base inicial?
            </h3>
            <p className="mt-2 text-sm text-[#A09D96]">
              Todas as alterações locais em Clientes e ADM serão revertidas para o conjunto de
              demonstração.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[40px] cursor-pointer px-4 text-xs text-[#A09D96]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  store.resetAllData();
                  setConfirmReset(false);
                  notifyToast('ok', 'Dados iniciais restaurados.');
                }}
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#E97C72] px-5 text-xs font-bold text-[#050506]"
              >
                Restaurar
              </button>
            </div>
          </div>
        </div>
      )}

      <PreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} />
    </div>
  );
}
