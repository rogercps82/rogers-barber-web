import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { initAudioUnlock, playSound, SoundEffect } from './soundEngine';
import { getSupabaseConfig } from './supabaseClient';
import { fetchSupabaseSnapshot } from './supabaseRepository';
import { hasAppointmentConflict } from './securityGuards';

// Local bundled assets (work completely offline)
import rbCrestImg from '../assets/images/rb_crest_modern_1798030198636.jpg';
import heroModernImg from '../assets/images/hero_modern_lounge_1798030198411.jpg';
import serviceCorteImg from '../assets/images/service_corte_editorial_1798030199335.jpg';
import serviceBarbaImg from '../assets/images/service_barba_editorial_1798030201260.jpg';
import serviceComboImg from '../assets/images/service_experiencia_completa_1798026428965.jpg';
import serviceAcabamentoImg from '../assets/images/service_acabamento_modern_1798030198941.jpg';
import barberArthurImg from '../assets/images/barber_arthur_1798026429361.jpg';
import barberRafaelImg from '../assets/images/barber_rafael_1798026429141.jpg';
import barberMiguelImg from '../assets/images/barber_miguel_modern_1798030198647.jpg';

export const BRAND_ASSETS = {
  crest: rbCrestImg,
  hero: heroModernImg,
  serviceCorte: serviceCorteImg,
  serviceBarba: serviceBarbaImg,
  serviceCombo: serviceComboImg,
  serviceAcabamento: serviceAcabamentoImg,
  barberArthur: barberArthurImg,
  barberRafael: barberRafaelImg,
  barberMiguel: barberMiguelImg,
};

export type UserRole = 'owner' | 'admin' | 'barber';
export type AppointmentStatus =
  | 'Pendente'
  | 'Aguardando cliente'
  | 'Confirmado'
  | 'Concluído'
  | 'Recusado'
  | 'Cancelado';

export type PaymentMethod = 'PIX' | 'Cartão Crédito' | 'Cartão Débito' | 'Dinheiro' | 'Pontos Clube';

export interface ServiceItem {
  id: string;
  name: string;
  category: 'Cabelo' | 'Barba' | 'Ritual' | 'Acabamento';
  description: string;
  durationMinutes: number;
  price: number;
  imageKey: 'corte' | 'barba' | 'combo' | 'acabamento';
  active: boolean;
}

export interface BarberItem {
  id: string;
  name: string;
  title: string;
  specialties: string[];
  bio: string;
  initials: string;
  imageUrl?: string;
  workStart: string; // HH:mm
  workEnd: string;
  daysOff: number[]; // 0 = Sun, 1 = Mon...
  vacationDates: string[]; // YYYY-MM-DD
  active: boolean;
}

export interface ClientProfile {
  id: string;
  name: string;
  phone: string;
  email: string;
  birthDate: string;
  notes: string;
  loyaltyPoints: number;
  referralCode: string;
  referralsCount: number;
  archived: boolean;
  createdAt: string;
}

export interface AppointmentItem {
  id: string;
  clientId: string;
  clientName: string;
  serviceId: string;
  serviceName: string;
  barberId: string | 'any';
  barberName: string;
  assignedBarberId?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationMinutes: number;
  originalPrice: number;
  discountAmount: number;
  couponCode?: string;
  finalPrice: number;
  status: AppointmentStatus;
  rejectionReason?: string;
  proposedDate?: string;
  proposedTime?: string;
  paymentMethod?: PaymentMethod;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CouponItem {
  id: string;
  code: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minSpend: number;
  expiresAt: string;
  active: boolean;
}

export interface LoyaltyReward {
  id: string;
  title: string;
  description: string;
  pointsCost: number;
  active: boolean;
}

export interface InventoryProduct {
  id: string;
  name: string;
  sku: string;
  category: string;
  quantity: number;
  minStock: number;
  costPrice: number;
  salePrice: number;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'entrada' | 'saida';
  quantity: number;
  reason: string;
  operator: string;
  date: string;
}

export interface FinanceEntry {
  id: string;
  type: 'receita' | 'despesa';
  category: string;
  description: string;
  amount: number;
  method: PaymentMethod;
  date: string; // YYYY-MM-DD
  appointmentId?: string;
  clientName?: string;
}

export interface NotificationItem {
  id: string;
  recipientId?: string;
  audience: 'client' | 'admin' | 'both';
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  readBy?: string[];
  kind: 'agendamento' | 'aprovacao' | 'promocao' | 'sistema' | 'fidelidade';
}

export interface BusinessSettings {
  shopName: string;
  phone: string;
  address: string;
  openTime: string;
  closeTime: string;
  lunchStart: string;
  lunchEnd: string;
  slotIntervalMinutes: number;
  closedWeekdays: number[]; // 0 = Sun
  holidays: string[]; // YYYY-MM-DD
  cancellationHoursLimit: number;
  pointsPerReal: number;
  referralBonusPoints: number;
}

export interface AccessibilitySettings {
  soundEnabled: boolean;
  soundVolume: number; // 0 to 1
  reduceMotion: boolean;
}

export interface AppState {
  services: ServiceItem[];
  barbers: BarberItem[];
  clients: ClientProfile[];
  currentClientId: string | null;
  appointments: AppointmentItem[];
  coupons: CouponItem[];
  rewards: LoyaltyReward[];
  redeemedRewards: { id: string; clientId: string; title: string; pointsCost: number; date: string; code: string; idempotencyKey?: string }[];
  inventory: InventoryProduct[];
  stockMovements: StockMovement[];
  finance: FinanceEntry[];
  notifications: NotificationItem[];
  settings: BusinessSettings;
  accessibility: AccessibilitySettings;
  activeAdminRole: UserRole;
  activeAdminBarberId: string; // Used when role === 'barber'
}

const DEMO_STORAGE_KEY = 'rogers_barber_demo_store_v3';
const LEGACY_STORAGE_KEY = 'rogers_barber_store_v2';

function todayOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function getServiceImage(imageKey: ServiceItem['imageKey']): string | undefined {
  switch (imageKey) {
    case 'corte':
      return BRAND_ASSETS.serviceCorte;
    case 'barba':
      return BRAND_ASSETS.serviceBarba;
    case 'combo':
      return BRAND_ASSETS.serviceCombo;
    case 'acabamento':
      return BRAND_ASSETS.serviceAcabamento;
  }
}

export function createInitialState(): AppState {
  return {
    services: [
      {
        id: 'srv-001',
        name: 'Corte Premium',
        category: 'Cabelo',
        description: 'Consultoria de visagismo, corte na tesoura e máquina, lavagem e finalização.',
        durationMinutes: 40,
        price: 55,
        imageKey: 'corte',
        active: true,
      },
      {
        id: 'srv-002',
        name: 'Barba & Ritual',
        category: 'Barba',
        description: 'Desenho geométrico, toalha quente aromatizada, navalha e óleo hidratante.',
        durationMinutes: 30,
        price: 40,
        imageKey: 'barba',
        active: true,
      },
      {
        id: 'srv-003',
        name: 'Experiência Completa',
        category: 'Ritual',
        description: 'Corte Premium + Barba & Ritual + massagem capilar revigorante.',
        durationMinutes: 65,
        price: 85,
        imageKey: 'combo',
        active: true,
      },
      {
        id: 'srv-004',
        name: 'Acabamento & Contorno',
        category: 'Acabamento',
        description: 'Alinhamento de pezinho, costeletas e finalização com pomada matte.',
        durationMinutes: 20,
        price: 30,
        imageKey: 'acabamento',
        active: true,
      },
    ],
    barbers: [
      {
        id: 'brb-arthur',
        name: 'Arthur Mendes',
        title: 'Especialista em Fade',
        specialties: ['Skin Fade', 'Corte Executivo', 'Tesoura Clássica'],
        bio: 'Mais de 9 anos dedicados à precisão milimétrica em degradês e acabamento natural.',
        initials: 'AM',
        imageUrl: BRAND_ASSETS.barberArthur,
        workStart: '09:00',
        workEnd: '19:00',
        daysOff: [0],
        vacationDates: [],
        active: true,
      },
      {
        id: 'brb-rafael',
        name: 'Rafael Costa',
        title: 'Barba & Visagismo',
        specialties: ['Toalha Quente', 'Navalha Tradicional', 'Visagismo'],
        bio: 'Especialista em harmonização facial, barbas longas e rituais clássicos de barbearia.',
        initials: 'RC',
        imageUrl: BRAND_ASSETS.barberRafael,
        workStart: '10:00',
        workEnd: '20:00',
        daysOff: [0, 1],
        vacationDates: [],
        active: true,
      },
      {
        id: 'brb-miguel',
        name: 'Miguel Duarte',
        title: 'Corte Clássico',
        specialties: ['Pompadour', 'Slick Back', 'Estilo Social'],
        bio: 'Referência em cortes atemporais de tesoura e consultoria de imagem masculina.',
        initials: 'MD',
        imageUrl: BRAND_ASSETS.barberMiguel,
        workStart: '09:00',
        workEnd: '18:00',
        daysOff: [0],
        vacationDates: [],
        active: true,
      },
    ],
    clients: [
      {
        id: 'cli-001',
        name: 'Lucas Ferreira',
        phone: '(11) 99000-0101',
        email: 'lucas.demo@rogersbarber.local',
        birthDate: '1991-05-14',
        notes: 'Prefere fade baixo e acabamento natural.',
        loyaltyPoints: 145,
        referralCode: 'LUCAS145',
        referralsCount: 2,
        archived: false,
        createdAt: todayOffset(-60),
      },
      {
        id: 'cli-002',
        name: 'Henrique Almeida',
        phone: '(11) 99000-0102',
        email: 'henrique.demo@rogersbarber.local',
        birthDate: '1986-09-22',
        notes: 'Toalha bem quente e óleo cítrico.',
        loyaltyPoints: 230,
        referralCode: 'HENRIQUE23',
        referralsCount: 3,
        archived: false,
        createdAt: todayOffset(-45),
      },
      {
        id: 'cli-003',
        name: 'Gabriel Rocha',
        phone: '(11) 99000-0103',
        email: 'gabriel.demo@rogersbarber.local',
        birthDate: '1995-02-08',
        notes: 'Atendimento quinzenal às sextas.',
        loyaltyPoints: 60,
        referralCode: 'GABRIEL06',
        referralsCount: 0,
        archived: false,
        createdAt: todayOffset(-20),
      },
    ],
    currentClientId: 'cli-001',
    appointments: [
      {
        id: 'apt-101',
        clientId: 'cli-002',
        clientName: 'Henrique Almeida',
        serviceId: 'srv-003',
        serviceName: 'Experiência Completa',
        barberId: 'brb-rafael',
        barberName: 'Rafael Costa',
        assignedBarberId: 'brb-rafael',
        date: todayOffset(0),
        time: '10:30',
        durationMinutes: 65,
        originalPrice: 85,
        discountAmount: 0,
        finalPrice: 85,
        status: 'Pendente',
        notes: 'Preferência por toalha quente de eucalipto.',
        createdAt: todayOffset(-1),
        updatedAt: todayOffset(-1),
      },
      {
        id: 'apt-102',
        clientId: 'cli-001',
        clientName: 'Lucas Ferreira',
        serviceId: 'srv-001',
        serviceName: 'Corte Premium',
        barberId: 'brb-arthur',
        barberName: 'Arthur Mendes',
        assignedBarberId: 'brb-arthur',
        date: todayOffset(0),
        time: '14:00',
        durationMinutes: 40,
        originalPrice: 55,
        discountAmount: 5.5,
        couponCode: 'BEMVINDO10',
        finalPrice: 49.5,
        status: 'Confirmado',
        createdAt: todayOffset(-2),
        updatedAt: todayOffset(-1),
      },
      {
        id: 'apt-103',
        clientId: 'cli-003',
        clientName: 'Gabriel Rocha',
        serviceId: 'srv-002',
        serviceName: 'Barba & Ritual',
        barberId: 'brb-arthur',
        barberName: 'Arthur Mendes',
        assignedBarberId: 'brb-arthur',
        date: todayOffset(0),
        time: '16:00',
        durationMinutes: 30,
        originalPrice: 40,
        discountAmount: 0,
        finalPrice: 40,
        status: 'Pendente',
        createdAt: todayOffset(0),
        updatedAt: todayOffset(0),
      },
      {
        id: 'apt-104',
        clientId: 'cli-001',
        clientName: 'Lucas Ferreira',
        serviceId: 'srv-003',
        serviceName: 'Experiência Completa',
        barberId: 'brb-arthur',
        barberName: 'Arthur Mendes',
        assignedBarberId: 'brb-arthur',
        date: todayOffset(-7),
        time: '15:00',
        durationMinutes: 65,
        originalPrice: 85,
        discountAmount: 0,
        finalPrice: 85,
        status: 'Concluído',
        paymentMethod: 'PIX',
        createdAt: todayOffset(-9),
        updatedAt: todayOffset(-7),
      },
    ],
    coupons: [
      {
        id: 'cpn-001',
        code: 'BEMVINDO10',
        description: '10% de desconto no primeiro ritual agendado.',
        discountType: 'percent',
        discountValue: 10,
        minSpend: 35,
        expiresAt: todayOffset(90),
        active: true,
      },
      {
        id: 'cpn-002',
        code: 'BLACKGOLD15',
        description: 'R$ 15 off na Experiência Completa ou acima de R$ 70.',
        discountType: 'fixed',
        discountValue: 15,
        minSpend: 70,
        expiresAt: todayOffset(45),
        active: true,
      },
    ],
    rewards: [
      {
        id: 'rwd-001',
        title: 'Desconto de R$ 20 no próximo corte',
        description: 'Válido para qualquer serviço acima de R$ 40.',
        pointsCost: 120,
        active: true,
      },
      {
        id: 'rwd-002',
        title: 'Acabamento & Contorno cortesia',
        description: 'Resgate um alinhamento completo com finalização.',
        pointsCost: 180,
        active: true,
      },
      {
        id: 'rwd-003',
        title: 'Experiência Completa VIP',
        description: 'Corte Premium + Barba & Ritual sem custo.',
        pointsCost: 350,
        active: true,
      },
    ],
    redeemedRewards: [],
    inventory: [
      {
        id: 'prd-001',
        name: 'Pomada Matte Black 150g',
        sku: 'RB-POM-01',
        category: 'Finalização',
        quantity: 14,
        minStock: 5,
        costPrice: 22,
        salePrice: 55,
      },
      {
        id: 'prd-002',
        name: 'Óleo para Barba Ouro 30ml',
        sku: 'RB-OLE-02',
        category: 'Barba',
        quantity: 4,
        minStock: 6,
        costPrice: 18,
        salePrice: 48,
      },
      {
        id: 'prd-003',
        name: 'Balm Hidratante Amadeirado',
        sku: 'RB-BLM-03',
        category: 'Barba',
        quantity: 9,
        minStock: 4,
        costPrice: 20,
        salePrice: 52,
      },
      {
        id: 'prd-004',
        name: 'Lâminas Profissionais (cx 100)',
        sku: 'RB-LAM-04',
        category: 'Insumos',
        quantity: 3,
        minStock: 3,
        costPrice: 32,
        salePrice: 0,
      },
    ],
    stockMovements: [
      {
        id: 'mov-001',
        productId: 'prd-001',
        productName: 'Pomada Matte Black 150g',
        type: 'entrada',
        quantity: 20,
        reason: 'Reposição fornecedor',
        operator: 'Proprietário',
        date: todayOffset(-10),
      },
      {
        id: 'mov-002',
        productId: 'prd-002',
        productName: 'Óleo para Barba Ouro 30ml',
        type: 'saida',
        quantity: 3,
        reason: 'Venda em atendimento',
        operator: 'Arthur Mendes',
        date: todayOffset(-2),
      },
    ],
    finance: [
      {
        id: 'fin-001',
        type: 'receita',
        category: 'Atendimentos',
        description: 'Experiência Completa · Lucas Ferreira',
        amount: 85,
        method: 'PIX',
        date: todayOffset(-7),
        appointmentId: 'apt-104',
        clientName: 'Lucas Ferreira',
      },
      {
        id: 'fin-002',
        type: 'receita',
        category: 'Atendimentos',
        description: 'Corte Premium · Henrique Almeida',
        amount: 55,
        method: 'Cartão Crédito',
        date: todayOffset(-5),
        clientName: 'Henrique Almeida',
      },
      {
        id: 'fin-003',
        type: 'receita',
        category: 'Produtos',
        description: 'Venda 2x Pomada Matte Black',
        amount: 110,
        method: 'Cartão Débito',
        date: todayOffset(-3),
      },
      {
        id: 'fin-004',
        type: 'receita',
        category: 'Atendimentos',
        description: 'Barba & Ritual · Gabriel Rocha',
        amount: 40,
        method: 'PIX',
        date: todayOffset(-2),
        clientName: 'Gabriel Rocha',
      },
      {
        id: 'fin-005',
        type: 'receita',
        category: 'Atendimentos',
        description: 'Experiência Completa · Henrique Almeida',
        amount: 85,
        method: 'PIX',
        date: todayOffset(-1),
        clientName: 'Henrique Almeida',
      },
      {
        id: 'fin-006',
        type: 'despesa',
        category: 'Insumos',
        description: 'Compra toalhas pretas e lâminas',
        amount: 145,
        method: 'PIX',
        date: todayOffset(-6),
      },
      {
        id: 'fin-007',
        type: 'despesa',
        category: 'Operacional',
        description: 'Energia e climatização',
        amount: 92,
        method: 'Cartão Débito',
        date: todayOffset(-2),
      },
    ],
    notifications: [
      {
        id: 'ntf-001',
        audience: 'client',
        title: 'Horário confirmado',
        body: `Seu Corte Premium com Arthur Mendes está confirmado para ${todayOffset(0).split('-').reverse().join('/')} às 14:00.`,
        createdAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
        read: false,
        kind: 'aprovacao',
      },
      {
        id: 'ntf-002',
        audience: 'client',
        title: 'Cupom ativo no Clube',
        body: 'Use BEMVINDO10 para 10% off ou BLACKGOLD15 para R$ 15 off em combos acima de R$ 70.',
        createdAt: new Date(Date.now() - 3600 * 1000 * 24).toISOString(),
        read: true,
        kind: 'promocao',
      },
      {
        id: 'ntf-003',
        audience: 'admin',
        title: 'Solicitação pendente',
        body: 'Henrique Almeida aguarda aprovação para Experiência Completa às 10:30.',
        createdAt: new Date(Date.now() - 3600 * 1000 * 2).toISOString(),
        read: false,
        kind: 'agendamento',
      },
    ],
    settings: {
      shopName: "Roger's Barber",
      phone: '(11) 99000-0000',
      address: 'Av. Paulista, 1000 · Bela Vista, São Paulo (exemplo)',
      openTime: '09:00',
      closeTime: '20:00',
      lunchStart: '12:00',
      lunchEnd: '13:00',
      slotIntervalMinutes: 30,
      closedWeekdays: [0],
      holidays: [],
      cancellationHoursLimit: 3,
      pointsPerReal: 1,
      referralBonusPoints: 50,
    },
    accessibility: {
      soundEnabled: true,
      soundVolume: 0.55,
      reduceMotion: false,
    },
    activeAdminRole: 'owner',
    activeAdminBarberId: 'brb-arthur',
  };
}

function loadState(): AppState {
  if (typeof window === 'undefined') return createInitialState();
  try {
    // Non-destructive read from v3 demo key or legacy v2 key (never deletes existing data)
    const raw =
      window.localStorage.getItem(DEMO_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const defaults = createInitialState();
    const mergedBarbers = (parsed.barbers ?? defaults.barbers).map((b) => {
      if (b.id === 'brb-arthur') return { ...b, imageUrl: BRAND_ASSETS.barberArthur };
      if (b.id === 'brb-rafael') return { ...b, imageUrl: BRAND_ASSETS.barberRafael };
      if (b.id === 'brb-miguel') return { ...b, imageUrl: BRAND_ASSETS.barberMiguel };
      return b;
    });
    let reduceMotion = parsed.accessibility?.reduceMotion ?? defaults.accessibility.reduceMotion;
    if (!window.localStorage.getItem('rogers_barber_motion_v3')) {
      reduceMotion = false;
      window.localStorage.setItem('rogers_barber_motion_v3', '1');
    }
    return {
      ...defaults,
      ...parsed,
      barbers: mergedBarbers,
      settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
      accessibility: {
        ...defaults.accessibility,
        ...(parsed.accessibility ?? {}),
        reduceMotion,
      },
    };
  } catch {
    return createInitialState();
  }
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatCurrency(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatDateBr(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export interface AvailableSlot {
  time: string;
  available: boolean;
  reason?: string;
}

export function computeAvailableSlots(
  state: AppState,
  date: string,
  serviceDuration: number,
  barberId: string | 'any'
): AvailableSlot[] {
  const dateObj = new Date(`${date}T12:00:00`);
  const weekday = dateObj.getDay();

  if (
    state.settings.closedWeekdays.includes(weekday) ||
    state.settings.holidays.includes(date)
  ) {
    return [];
  }

  const candidateBarbers =
    barberId === 'any'
      ? state.barbers.filter((b) => b.active)
      : state.barbers.filter((b) => b.id === barberId && b.active);

  if (candidateBarbers.length === 0) return [];

  const openMin = timeToMinutes(state.settings.openTime);
  const closeMin = timeToMinutes(state.settings.closeTime);
  const lunchStartMin = timeToMinutes(state.settings.lunchStart);
  const lunchEndMin = timeToMinutes(state.settings.lunchEnd);
  const step = Math.max(15, state.settings.slotIntervalMinutes);

  const slots: AvailableSlot[] = [];

  for (let start = openMin; start + serviceDuration <= closeMin; start += step) {
    const end = start + serviceDuration;
    const label = minutesToTime(start);

    // Check lunch break overlap
    if (start < lunchEndMin && end > lunchStartMin) {
      continue;
    }

    const freeBarber = candidateBarbers.find((b) => {
      if (b.daysOff.includes(weekday) || b.vacationDates.includes(date)) return false;
      const bStart = timeToMinutes(b.workStart);
      const bEnd = timeToMinutes(b.workEnd);
      if (start < bStart || end > bEnd) return false;

      const conflict = state.appointments.some((apt) => {
        if (apt.date !== date) return false;
        if (apt.status !== 'Pendente' && apt.status !== 'Confirmado' && apt.status !== 'Aguardando cliente') {
          return false;
        }
        const assigned = apt.assignedBarberId ?? (apt.barberId !== 'any' ? apt.barberId : undefined);
        if (assigned !== b.id) return false;
        const aStart = timeToMinutes(apt.time);
        const aEnd = aStart + apt.durationMinutes;
        return start < aEnd && end > aStart;
      });
      return !conflict;
    });

    slots.push({
      time: label,
      available: Boolean(freeBarber),
      reason: freeBarber ? undefined : 'Ocupado',
    });
  }

  return slots;
}

interface AppContextValue {
  state: AppState;
  currentClient: ClientProfile | null;
  dataMode: 'supabase' | 'demo';
  syncStatus: 'idle' | 'syncing' | 'error';
  syncFromSupabase: () => Promise<void>;
  sfx: (effect: SoundEffect) => void;
  // Client Auth & Profile
  loginClient: (email: string) => boolean;
  registerClient: (data: { name: string; phone: string; email: string; birthDate: string }) => {
    ok: boolean;
    error?: string;
  };
  logoutClient: () => void;
  ensureAuthenticatedClient: (profile: { name: string; email: string; phone: string }) => string;
  updateClientProfile: (id: string, patch: Partial<Pick<ClientProfile, 'name' | 'phone' | 'email' | 'birthDate' | 'notes'>>) => void;
  addClientAdmin: (data: { name: string; phone: string; email: string; notes?: string }) => { ok: boolean; error?: string };
  archiveClient: (id: string) => void;
  restoreClient: (id: string) => void;
  // Appointments
  requestAppointment: (input: {
    serviceId: string;
    barberId: string | 'any';
    date: string;
    time: string;
    couponCode?: string;
    notes?: string;
  }) => { ok: boolean; error?: string; appointment?: AppointmentItem };
  approveAppointment: (id: string) => { ok: boolean; error?: string };
  rejectAppointment: (id: string, reason: string) => void;
  proposeAlternativeTime: (id: string, newDate: string, newTime: string) => void;
  respondToProposal: (id: string, accept: boolean) => void;
  completeAppointment: (id: string, method: PaymentMethod) => void;
  cancelAppointmentClient: (id: string) => { ok: boolean; error?: string };
  // Services (RBAC enforced)
  saveService: (service: Omit<ServiceItem, 'id'> & { id?: string }) => { ok: boolean; error?: string };
  toggleServiceActive: (id: string) => { ok: boolean; error?: string };
  // Barbers
  saveBarber: (barber: Omit<BarberItem, 'id'> & { id?: string }) => { ok: boolean; error?: string };
  // Coupons & Loyalty (RBAC enforced for edits)
  saveCoupon: (coupon: Omit<CouponItem, 'id'> & { id?: string }) => { ok: boolean; error?: string };
  toggleCoupon: (id: string) => { ok: boolean; error?: string };
  redeemReward: (rewardId: string, idempotencyKey?: string) => { ok: boolean; error?: string; code?: string };
  saveReward: (reward: Omit<LoyaltyReward, 'id'> & { id?: string }) => { ok: boolean; error?: string };
  // Inventory (separated pricing vs movement permissions)
  saveProduct: (product: Omit<InventoryProduct, 'id'> & { id?: string }) => { ok: boolean; error?: string };
  moveStock: (productId: string, type: 'entrada' | 'saida', quantity: number, reason: string) => { ok: boolean; error?: string };
  // Finance (RBAC enforced)
  addFinanceEntry: (entry: Omit<FinanceEntry, 'id'>) => { ok: boolean; error?: string };
  deleteFinanceEntry: (id: string) => { ok: boolean; error?: string };
  // Campaigns & Notifications
  sendCampaign: (title: string, body: string) => void;
  markNotificationsRead: (audience: 'client' | 'admin', recipientId?: string) => void;
  markSingleNotificationRead: (notificationId: string, recipientId?: string) => void;
  // Settings & RBAC
  updateSettings: (patch: Partial<BusinessSettings>) => { ok: boolean; error?: string };
  updateAccessibility: (patch: Partial<AccessibilitySettings>) => void;
  setAdminRole: (role: UserRole, barberId?: string) => void;
  resetAllData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(loadState);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'error'>('idle');
  const dataMode: 'supabase' | 'demo' = getSupabaseConfig().isConfigured ? 'supabase' : 'demo';

  useEffect(() => {
    initAudioUnlock();
  }, []);

  useEffect(() => {
    // Persist strictly to demo storage when Supabase is not configured;
    // when Supabase is active, local cache only mirrors fetched snapshots.
    if (dataMode === 'demo') {
      try {
        window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore quota errors
      }
    }
  }, [state, dataMode]);

  // Cross-tab real-time sync in demo mode
  useEffect(() => {
    if (dataMode !== 'demo') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === DEMO_STORAGE_KEY && e.newValue) {
        try {
          setState(JSON.parse(e.newValue) as AppState);
        } catch {
          // Ignore malformed payload
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [dataMode]);

  const syncFromSupabase = async () => {
    if (dataMode !== 'supabase') return;
    setSyncStatus('syncing');
    const res = await fetchSupabaseSnapshot();
    if (!res.ok || !res.data) {
      setSyncStatus('error');
      return;
    }
    const snap = res.data;
    setState((prev) => ({
      ...prev,
      services: snap.services ?? prev.services,
      barbers: snap.barbers ?? prev.barbers,
      appointments: snap.appointments ?? prev.appointments,
      coupons: snap.coupons ?? prev.coupons,
      rewards: snap.rewards ?? prev.rewards,
      inventory: snap.inventory ?? prev.inventory,
      finance: snap.finance ?? prev.finance,
      notifications: snap.notifications ?? prev.notifications,
      settings: snap.settings ?? prev.settings,
    }));
    setSyncStatus('idle');
  };

  // Apply reduced motion preference class globally
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', state.accessibility.reduceMotion);
  }, [state.accessibility.reduceMotion]);

  const sfx = (effect: SoundEffect) => {
    playSound(effect, {
      muted: !state.accessibility.soundEnabled,
      volume: state.accessibility.soundVolume,
    });
  };

  const canManagePricingAndFinance = () =>
    state.activeAdminRole === 'owner' || state.activeAdminRole === 'admin';

  const currentClient = useMemo(
    () => state.clients.find((c) => c.id === state.currentClientId && !c.archived) ?? null,
    [state.clients, state.currentClientId]
  );

  const pushNotification = (
    prev: AppState,
    notification: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>
  ): NotificationItem[] => [
    {
      ...notification,
      id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      read: false,
      readBy: [],
    },
    ...prev.notifications,
  ].slice(0, 60);

  const value: AppContextValue = {
    state,
    currentClient,
    dataMode,
    syncStatus,
    syncFromSupabase,
    sfx,

    loginClient: (email) => {
      const normalized = email.trim().toLowerCase();
      const found = state.clients.find((c) => c.email.toLowerCase() === normalized && !c.archived);
      if (!found) {
        sfx('error');
        return false;
      }
      setState((prev) => ({ ...prev, currentClientId: found.id }));
      sfx('confirm');
      return true;
    },

    registerClient: ({ name, phone, email, birthDate }) => {
      const n = name.trim();
      const e = email.trim().toLowerCase();
      if (n.length < 2) return { ok: false, error: 'Informe seu nome completo.' };
      if (!e.includes('@')) return { ok: false, error: 'Informe um e-mail válido.' };
      if (state.clients.some((c) => c.email.toLowerCase() === e)) {
        return { ok: false, error: 'Já existe uma conta com este e-mail.' };
      }
      const id = `cli-${Date.now()}`;
      const code = `${n.split(' ')[0].toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6)}${Math.floor(10 + Math.random() * 89)}`;
      const newClient: ClientProfile = {
        id,
        name: n,
        phone: phone.trim() || 'Não informado',
        email: e,
        birthDate,
        notes: '',
        loyaltyPoints: 20, // Boas-vindas
        referralCode: code,
        referralsCount: 0,
        archived: false,
        createdAt: todayOffset(0),
      };
      setState((prev) => ({
        ...prev,
        clients: [newClient, ...prev.clients],
        currentClientId: id,
        notifications: pushNotification(prev, {
          audience: 'client',
          title: `Bem-vindo, ${n.split(' ')[0]}!`,
          body: `Você ganhou 20 pontos de boas-vindas no Clube Roger's. Seu código de indicação é ${code}.`,
          kind: 'fidelidade',
        }),
      }));
      sfx('confirm');
      return { ok: true };
    },

    logoutClient: () => {
      setState((prev) => ({ ...prev, currentClientId: null }));
      sfx('tap');
    },

    ensureAuthenticatedClient: ({ name, email, phone }) => {
      const normalized = email.trim().toLowerCase();
      const existing = state.clients.find(
        (c) => c.email.toLowerCase() === normalized && !c.archived
      );
      if (existing) {
        if (state.currentClientId !== existing.id) {
          setState((prev) => ({ ...prev, currentClientId: existing.id }));
        }
        return existing.id;
      }
      const cleanName = name.trim() || normalized.split('@')[0] || 'Cliente';
      const id = `cli-auth-${Date.now()}`;
      const code = `${cleanName.split(' ')[0].toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'RB'}${Math.floor(10 + Math.random() * 89)}`;
      const newClient: ClientProfile = {
        id,
        name: cleanName,
        phone: phone.trim() || 'Não informado',
        email: normalized,
        birthDate: '',
        notes: '',
        loyaltyPoints: 20,
        referralCode: code,
        referralsCount: 0,
        archived: false,
        createdAt: todayOffset(0),
      };
      setState((prev) => ({
        ...prev,
        clients: [newClient, ...prev.clients],
        currentClientId: id,
        notifications: pushNotification(prev, {
          audience: 'client',
          title: `Bem-vindo, ${cleanName.split(' ')[0]}!`,
          body: `Você ganhou 20 pontos de boas-vindas no Clube Roger's. Seu código de indicação é ${code}.`,
          kind: 'fidelidade',
        }),
      }));
      return id;
    },

    updateClientProfile: (id, patch) => {
      setState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
      sfx('confirm');
    },

    addClientAdmin: ({ name, phone, email, notes }) => {
      const n = name.trim();
      if (n.length < 2) return { ok: false, error: 'Informe um nome válido.' };
      const id = `cli-${Date.now()}`;
      const code = `${n.split(' ')[0].toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6)}${Math.floor(10 + Math.random() * 89)}`;
      setState((prev) => ({
        ...prev,
        clients: [
          {
            id,
            name: n,
            phone: phone.trim() || 'Não informado',
            email: email.trim().toLowerCase() || `${id}@rogersbarber.local`,
            birthDate: '',
            notes: notes?.trim() ?? '',
            loyaltyPoints: 0,
            referralCode: code,
            referralsCount: 0,
            archived: false,
            createdAt: todayOffset(0),
          },
          ...prev.clients,
        ],
      }));
      sfx('confirm');
      return { ok: true };
    },

    archiveClient: (id) => {
      setState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === id ? { ...c, archived: true } : c)),
      }));
      sfx('tap');
    },

    restoreClient: (id) => {
      setState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === id ? { ...c, archived: false } : c)),
      }));
      sfx('confirm');
    },

    requestAppointment: ({ serviceId, barberId, date, time, couponCode, notes }) => {
      if (!currentClient) {
        sfx('error');
        return { ok: false, error: 'Entre ou cadastre-se para enviar sua solicitação.' };
      }
      const service = state.services.find((s) => s.id === serviceId && s.active);
      if (!service) return { ok: false, error: 'Serviço indisponível.' };

      const slots = computeAvailableSlots(state, date, service.durationMinutes, barberId);
      const selectedSlot = slots.find((s) => s.time === time);
      if (!selectedSlot || !selectedSlot.available) {
        sfx('error');
        return { ok: false, error: 'Este horário não está disponível. Escolha outro.' };
      }

      // Assign an available barber automatically if "any" was picked
      const dateObj = new Date(`${date}T12:00:00`);
      const weekday = dateObj.getDay();
      const startMin = timeToMinutes(time);
      const endMin = startMin + service.durationMinutes;

      const assignedBarber =
        barberId !== 'any'
          ? state.barbers.find((b) => b.id === barberId)
          : state.barbers.find((b) => {
              if (!b.active || b.daysOff.includes(weekday) || b.vacationDates.includes(date)) return false;
              if (startMin < timeToMinutes(b.workStart) || endMin > timeToMinutes(b.workEnd)) return false;
              return !state.appointments.some((apt) => {
                if (apt.date !== date) return false;
                if (apt.status !== 'Pendente' && apt.status !== 'Confirmado' && apt.status !== 'Aguardando cliente') return false;
                if ((apt.assignedBarberId ?? apt.barberId) !== b.id) return false;
                const aS = timeToMinutes(apt.time);
                return startMin < aS + apt.durationMinutes && endMin > aS;
              });
            });

      if (!assignedBarber) {
        return { ok: false, error: 'Nenhum profissional livre neste horário.' };
      }

      let discountAmount = 0;
      let appliedCode: string | undefined;
      if (couponCode && couponCode.trim()) {
        const clean = couponCode.trim().toUpperCase();
        const coupon = state.coupons.find(
          (c) => c.code.toUpperCase() === clean && c.active && c.expiresAt >= todayOffset(0)
        );
        if (!coupon) {
          sfx('error');
          return { ok: false, error: 'Cupom inválido ou expirado.' };
        }
        if (service.price < coupon.minSpend) {
          sfx('error');
          return {
            ok: false,
            error: `Este cupom exige valor mínimo de ${formatCurrency(coupon.minSpend)}.`,
          };
        }
        discountAmount =
          coupon.discountType === 'percent'
            ? Number(((service.price * coupon.discountValue) / 100).toFixed(2))
            : Math.min(service.price, coupon.discountValue);
        appliedCode = coupon.code.toUpperCase();
      }

      if (
        hasAppointmentConflict(state.appointments, {
          assignedBarberId: assignedBarber.id,
          date,
          time,
          durationMinutes: service.durationMinutes,
        })
      ) {
        sfx('error');
        return { ok: false, error: 'Conflito de horário: este profissional já possui uma reserva nesse intervalo.' };
      }

      const nowIso = new Date().toISOString();
      const newAppointment: AppointmentItem = {
        id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        clientId: currentClient.id,
        clientName: currentClient.name,
        serviceId: service.id,
        serviceName: service.name,
        barberId,
        barberName: barberId === 'any' ? `${assignedBarber.name} (Auto)` : assignedBarber.name,
        assignedBarberId: assignedBarber.id,
        date,
        time,
        durationMinutes: service.durationMinutes,
        originalPrice: service.price,
        discountAmount,
        couponCode: appliedCode,
        finalPrice: Math.max(0, Number((service.price - discountAmount).toFixed(2))),
        status: 'Pendente', // STRICT RULE: Never confirmed before ADM/barber approval
        notes: notes?.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        appointments: [newAppointment, ...prev.appointments],
        notifications: pushNotification(
          {
            ...prev,
            notifications: pushNotification(prev, {
              audience: 'admin',
              title: 'Nova solicitação de agendamento',
              body: `${currentClient.name} solicitou ${service.name} em ${formatDateBr(date)} às ${time} (${assignedBarber.name}).`,
              kind: 'agendamento',
            }),
          },
          {
            recipientId: currentClient.id,
            audience: 'client',
            title: 'Solicitação recebida',
            body: `Seu pedido de ${service.name} em ${formatDateBr(date)} às ${time} está aguardando aprovação da barbearia.`,
            kind: 'agendamento',
          }
        ),
      }));

      sfx('notify');
      return { ok: true, appointment: newAppointment };
    },

    approveAppointment: (id) => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target) return { ok: false, error: 'Agendamento não encontrado.' };
      if (
        state.activeAdminRole === 'barber' &&
        target.assignedBarberId !== state.activeAdminBarberId
      ) {
        return { ok: false, error: 'Você só pode aprovar agendamentos atribuídos a você.' };
      }
      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id ? { ...a, status: 'Confirmado', updatedAt: new Date().toISOString() } : a
        ),
        notifications: pushNotification(prev, {
          recipientId: target.clientId,
          audience: 'client',
          title: 'Agendamento aprovado!',
          body: `${target.serviceName} com ${target.barberName} confirmado para ${formatDateBr(target.date)} às ${target.time}.`,
          kind: 'aprovacao',
        }),
      }));
      sfx('confirm');
      return { ok: true };
    },

    rejectAppointment: (id, reason) => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target) return;
      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? {
                ...a,
                status: 'Recusado',
                rejectionReason: reason.trim() || 'Horário indisponível',
                updatedAt: new Date().toISOString(),
              }
            : a
        ),
        notifications: pushNotification(prev, {
          recipientId: target.clientId,
          audience: 'client',
          title: 'Solicitação não aprovada',
          body: `Seu pedido de ${target.serviceName} (${formatDateBr(target.date)} ${target.time}) foi recusado. Motivo: ${reason.trim() || 'Horário indisponível'}.`,
          kind: 'agendamento',
        }),
      }));
      sfx('tap');
    },

    proposeAlternativeTime: (id, newDate, newTime) => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target) return;
      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? {
                ...a,
                status: 'Aguardando cliente',
                proposedDate: newDate,
                proposedTime: newTime,
                updatedAt: new Date().toISOString(),
              }
            : a
        ),
        notifications: pushNotification(prev, {
          recipientId: target.clientId,
          audience: 'client',
          title: 'Novo horário sugerido',
          body: `A barbearia sugeriu ${formatDateBr(newDate)} às ${newTime} para ${target.serviceName}. Aceite ou recuse na aba Agenda/Perfil.`,
          kind: 'agendamento',
        }),
      }));
      sfx('notify');
    },

    respondToProposal: (id, accept) => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target) return;
      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) => {
          if (a.id !== id) return a;
          if (accept && a.proposedDate && a.proposedTime) {
            return {
              ...a,
              date: a.proposedDate,
              time: a.proposedTime,
              proposedDate: undefined,
              proposedTime: undefined,
              status: 'Confirmado',
              updatedAt: new Date().toISOString(),
            };
          }
          return {
            ...a,
            status: 'Cancelado',
            updatedAt: new Date().toISOString(),
          };
        }),
        notifications: pushNotification(prev, {
          audience: 'admin',
          title: accept ? 'Cliente aceitou novo horário' : 'Cliente recusou horário sugerido',
          body: `${target.clientName} ${accept ? 'confirmou' : 'cancelou'} a sugestão para ${target.serviceName}.`,
          kind: 'agendamento',
        }),
      }));
      sfx(accept ? 'confirm' : 'tap');
    },

    completeAppointment: (id, method) => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target || target.status !== 'Confirmado') return;
      if (state.finance.some((f) => f.appointmentId === id)) return;
      if (
        state.activeAdminRole === 'barber' &&
        target.assignedBarberId !== state.activeAdminBarberId
      ) {
        return;
      }
      const earnedPoints = Math.round(target.finalPrice * state.settings.pointsPerReal);

      setState((prev) => {
        if (prev.finance.some((f) => f.appointmentId === id)) return prev;
        return {
          ...prev,
          appointments: prev.appointments.map((a) =>
            a.id === id
              ? {
                  ...a,
                  status: 'Concluído',
                  paymentMethod: method,
                  updatedAt: new Date().toISOString(),
                }
              : a
          ),
          clients: prev.clients.map((c) =>
            c.id === target.clientId ? { ...c, loyaltyPoints: c.loyaltyPoints + earnedPoints } : c
          ),
          finance: [
            {
              id: `fin-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              type: 'receita',
              category: 'Atendimentos',
              description: `${target.serviceName} · ${target.clientName}`,
              amount: target.finalPrice,
              method,
              date: target.date,
              appointmentId: target.id,
              clientName: target.clientName,
            },
            ...prev.finance,
          ],
          notifications: pushNotification(prev, {
            recipientId: target.clientId,
            audience: 'client',
            title: 'Atendimento concluído!',
            body: `Obrigado pela visita! Comprovante (${formatCurrency(target.finalPrice)} via ${method}) disponível e +${earnedPoints} pontos creditados.`,
            kind: 'fidelidade',
          }),
        };
      });
      sfx('confirm');
    },

    cancelAppointmentClient: (id) => {
      if (!currentClient) return { ok: false, error: 'Entre na sua conta para cancelar.' };
      const target = state.appointments.find((a) => a.id === id);
      if (!target) return { ok: false, error: 'Agendamento não encontrado.' };
      if (target.clientId !== currentClient.id) {
        sfx('error');
        return { ok: false, error: 'Acesso negado: este agendamento pertence a outro cliente.' };
      }

      const apptDate = new Date(`${target.date}T${target.time}:00`);
      const diffHours = (apptDate.getTime() - Date.now()) / (1000 * 60 * 60);
      if (target.status === 'Confirmado' && diffHours < state.settings.cancellationHoursLimit) {
        sfx('error');
        return {
          ok: false,
          error: `Cancelamento permitido até ${state.settings.cancellationHoursLimit}h antes do horário. Entre em contato com a barbearia.`,
        };
      }

      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id ? { ...a, status: 'Cancelado', updatedAt: new Date().toISOString() } : a
        ),
        notifications: pushNotification(prev, {
          audience: 'admin',
          title: 'Agendamento cancelado pelo cliente',
          body: `${target.clientName} cancelou ${target.serviceName} (${formatDateBr(target.date)} ${target.time}).`,
          kind: 'agendamento',
        }),
      }));
      sfx('tap');
      return { ok: true };
    },

    saveService: (service) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Barbeiros não têm permissão para alterar serviços ou preços.' };
      }
      if (!service.name.trim() || service.price <= 0 || service.durationMinutes < 10) {
        return { ok: false, error: 'Preencha nome, duração mínima (10 min) e preço válido.' };
      }
      setState((prev) => {
        if (service.id) {
          return {
            ...prev,
            services: prev.services.map((s) =>
              s.id === service.id ? { ...s, ...service, id: s.id } : s
            ),
          };
        }
        return {
          ...prev,
          services: [...prev.services, { ...service, id: `srv-${Date.now()}` }],
        };
      });
      sfx('confirm');
      return { ok: true };
    },

    toggleServiceActive: (id) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Permissão negada para alterar catálogo.' };
      }
      setState((prev) => ({
        ...prev,
        services: prev.services.map((s) => (s.id === id ? { ...s, active: !s.active } : s)),
      }));
      sfx('tap');
      return { ok: true };
    },

    saveBarber: (barber) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Somente proprietário/admin pode gerenciar a equipe.' };
      }
      if (!barber.name.trim()) return { ok: false, error: 'Informe o nome do profissional.' };
      setState((prev) => {
        if (barber.id) {
          return {
            ...prev,
            barbers: prev.barbers.map((b) =>
              b.id === barber.id ? { ...b, ...barber, id: b.id } : b
            ),
          };
        }
        return {
          ...prev,
          barbers: [...prev.barbers, { ...barber, id: `brb-${Date.now()}` }],
        };
      });
      sfx('confirm');
      return { ok: true };
    },

    saveCoupon: (coupon) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Barbeiros não podem criar ou editar descontos.' };
      }
      const cleanCode = coupon.code.trim().toUpperCase().replace(/\s+/g, '');
      if (cleanCode.length < 3 || coupon.discountValue <= 0) {
        return { ok: false, error: 'Informe um código (mín. 3 letras) e valor válido.' };
      }
      setState((prev) => {
        if (coupon.id) {
          return {
            ...prev,
            coupons: prev.coupons.map((c) =>
              c.id === coupon.id ? { ...coupon, id: c.id, code: cleanCode } : c
            ),
          };
        }
        return {
          ...prev,
          coupons: [...prev.coupons, { ...coupon, id: `cpn-${Date.now()}`, code: cleanCode }],
        };
      });
      sfx('confirm');
      return { ok: true };
    },

    toggleCoupon: (id) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Barbeiros não podem alterar cupons.' };
      }
      setState((prev) => ({
        ...prev,
        coupons: prev.coupons.map((c) => (c.id === id ? { ...c, active: !c.active } : c)),
      }));
      sfx('tap');
      return { ok: true };
    },

    redeemReward: (rewardId, idempotencyKey) => {
      if (!currentClient) return { ok: false, error: 'Entre na sua conta para resgatar benefícios.' };
      if (idempotencyKey) {
        const existing = state.redeemedRewards.find(
          (r) => r.clientId === currentClient.id && r.idempotencyKey === idempotencyKey
        );
        if (existing) {
          return { ok: true, code: existing.code };
        }
      }
      const reward = state.rewards.find((r) => r.id === rewardId && r.active);
      if (!reward) return { ok: false, error: 'Benefício indisponível.' };
      if (currentClient.loyaltyPoints < reward.pointsCost) {
        sfx('error');
        return { ok: false, error: 'Pontos insuficientes para este resgate.' };
      }
      const voucher = `RB-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      setState((prev) => {
        const client = prev.clients.find((c) => c.id === currentClient.id);
        if (!client || client.loyaltyPoints < reward.pointsCost) return prev;
        if (
          idempotencyKey &&
          prev.redeemedRewards.some(
            (r) => r.clientId === currentClient.id && r.idempotencyKey === idempotencyKey
          )
        ) {
          return prev;
        }
        return {
          ...prev,
          clients: prev.clients.map((c) =>
            c.id === currentClient.id
              ? { ...c, loyaltyPoints: c.loyaltyPoints - reward.pointsCost }
              : c
          ),
          redeemedRewards: [
            {
              id: `rdm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              clientId: currentClient.id,
              title: reward.title,
              pointsCost: reward.pointsCost,
              date: todayOffset(0),
              code: voucher,
              idempotencyKey,
            },
            ...prev.redeemedRewards,
          ],
          notifications: pushNotification(prev, {
            recipientId: currentClient.id,
            audience: 'client',
            title: 'Benefício resgatado!',
            body: `Apresente o código ${voucher} na barbearia para usar "${reward.title}".`,
            kind: 'fidelidade',
          }),
        };
      });
      sfx('confirm');
      return { ok: true, code: voucher };
    },

    saveReward: (reward) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Permissão negada para alterar regras de fidelidade.' };
      }
      setState((prev) => {
        if (reward.id) {
          return {
            ...prev,
            rewards: prev.rewards.map((r) => (r.id === reward.id ? { ...reward, id: r.id } : r)),
          };
        }
        return {
          ...prev,
          rewards: [...prev.rewards, { ...reward, id: `rwd-${Date.now()}` }],
        };
      });
      sfx('confirm');
      return { ok: true };
    },

    saveProduct: (product) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return {
          ok: false,
          error: 'Sem permissão para cadastrar produtos ou alterar preços/custos de estoque.',
        };
      }
      if (!product.name.trim() || product.costPrice < 0 || product.salePrice < 0) {
        return { ok: false, error: 'Informe nome e valores válidos.' };
      }
      setState((prev) => {
        if (product.id) {
          return {
            ...prev,
            inventory: prev.inventory.map((p) =>
              p.id === product.id ? { ...product, id: p.id } : p
            ),
          };
        }
        return {
          ...prev,
          inventory: [...prev.inventory, { ...product, id: `prd-${Date.now()}` }],
        };
      });
      sfx('confirm');
      return { ok: true };
    },

    moveStock: (productId, type, quantity, reason) => {
      if (quantity <= 0) return { ok: false, error: 'Informe uma quantidade maior que zero.' };
      const prod = state.inventory.find((p) => p.id === productId);
      if (!prod) return { ok: false, error: 'Produto não encontrado.' };
      if (type === 'saida' && prod.quantity < quantity) {
        sfx('error');
        return { ok: false, error: 'Quantidade insuficiente em estoque.' };
      }
      const operator =
        state.activeAdminRole === 'barber'
          ? state.barbers.find((b) => b.id === state.activeAdminBarberId)?.name ?? 'Barbeiro'
          : state.activeAdminRole === 'owner'
          ? 'Proprietário'
          : 'Administrador';

      setState((prev) => ({
        ...prev,
        inventory: prev.inventory.map((p) =>
          p.id === productId
            ? { ...p, quantity: type === 'entrada' ? p.quantity + quantity : p.quantity - quantity }
            : p
        ),
        stockMovements: [
          {
            id: `mov-${Date.now()}`,
            productId,
            productName: prod.name,
            type,
            quantity,
            reason: reason.trim() || (type === 'entrada' ? 'Entrada manual' : 'Saída manual'),
            operator,
            date: todayOffset(0),
          },
          ...prev.stockMovements,
        ],
      }));
      sfx('confirm');
      return { ok: true };
    },

    addFinanceEntry: (entry) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Barbeiros não têm acesso ao financeiro.' };
      }
      if (entry.amount <= 0 || !entry.description.trim()) {
        return { ok: false, error: 'Informe descrição e valor maior que zero.' };
      }
      setState((prev) => ({
        ...prev,
        finance: [{ ...entry, id: `fin-${Date.now()}` }, ...prev.finance],
      }));
      sfx('confirm');
      return { ok: true };
    },

    deleteFinanceEntry: (id) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Barbeiros não têm permissão para excluir lançamentos.' };
      }
      setState((prev) => ({
        ...prev,
        finance: prev.finance.filter((f) => f.id !== id),
      }));
      sfx('tap');
      return { ok: true };
    },

    sendCampaign: (title, body) => {
      if (!title.trim() || !body.trim()) return;
      setState((prev) => ({
        ...prev,
        notifications: pushNotification(prev, {
          audience: 'client',
          title: title.trim(),
          body: body.trim(),
          kind: 'promocao',
        }),
      }));
      sfx('notify');
    },

    markNotificationsRead: (audience, recipientId) => {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => {
          // Never touch private notifications belonging to a different recipient
          if (n.recipientId && n.recipientId !== recipientId) return n;
          if (n.recipientId && n.recipientId === recipientId) {
            return { ...n, read: true };
          }
          // For broadcasts, record per-user read status when recipientId is available
          if (n.audience === audience || n.audience === 'both') {
            if (recipientId) {
              const prevReadBy = n.readBy ?? [];
              if (prevReadBy.includes(recipientId)) return n;
              return { ...n, readBy: [...prevReadBy, recipientId] };
            }
            return { ...n, read: true };
          }
          return n;
        }),
      }));
    },

    markSingleNotificationRead: (notificationId, recipientId) => {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => {
          if (n.id !== notificationId) return n;
          if (n.recipientId && n.recipientId !== recipientId) return n;
          if (n.recipientId && n.recipientId === recipientId) {
            return { ...n, read: true };
          }
          if (recipientId) {
            const prevReadBy = n.readBy ?? [];
            if (prevReadBy.includes(recipientId)) return n;
            return { ...n, readBy: [...prevReadBy, recipientId] };
          }
          return { ...n, read: true };
        }),
      }));
    },

    updateSettings: (patch) => {
      if (!canManagePricingAndFinance()) {
        sfx('error');
        return { ok: false, error: 'Somente proprietário/admin pode alterar configurações.' };
      }
      setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
      sfx('confirm');
      return { ok: true };
    },

    updateAccessibility: (patch) => {
      setState((prev) => ({
        ...prev,
        accessibility: { ...prev.accessibility, ...patch },
      }));
    },

    setAdminRole: (role, barberId) => {
      setState((prev) => ({
        ...prev,
        activeAdminRole: role,
        activeAdminBarberId: barberId ?? prev.activeAdminBarberId,
      }));
      sfx('tap');
    },

    resetAllData: () => {
      const fresh = createInitialState();
      setState(fresh);
      sfx('tap');
    },
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppStore deve ser usado dentro de AppProvider');
  return ctx;
}
