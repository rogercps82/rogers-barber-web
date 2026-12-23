import {
  AppointmentItem,
  BarberItem,
  BusinessSettings,
  CouponItem,
  FinanceEntry,
  InventoryProduct,
  LoyaltyReward,
  NotificationItem,
  PaymentMethod,
  ServiceItem,
  StockMovement,
} from './appStore';
import { getSupabaseClient } from './supabaseClient';

/**
 * Typed Supabase repository using strictly the public browser SDK (`service_role` never used).
 * All privileged mutations invoke atomic PostgreSQL RPC functions defined in
 * `supabase/migrations/002_security_hardening_rls_rpcs.sql` with RLS enforcement.
 */

export interface RpcResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface SupabaseSnapshot {
  services: ServiceItem[];
  barbers: BarberItem[];
  appointments: AppointmentItem[];
  coupons: CouponItem[];
  rewards: LoyaltyReward[];
  inventory: InventoryProduct[];
  stockMovements: StockMovement[];
  finance: FinanceEntry[];
  notifications: NotificationItem[];
  settings?: BusinessSettings;
}

function mapError(err: { message?: string } | null | undefined, fallback: string): string {
  const msg = err?.message?.trim();
  if (!msg) return fallback;
  // Return user-safe domain error messages raised by PostgreSQL triggers/RPCs
  if (
    msg.includes('Conflito de horário') ||
    msg.includes('Horário recém-reservado') ||
    msg.includes('Cupom inválido') ||
    msg.includes('Pontos insuficientes') ||
    msg.includes('Quantidade insuficiente') ||
    msg.includes('Sem permissão') ||
    msg.includes('Acesso negado') ||
    msg.includes('último proprietário') ||
    msg.includes('Prazo mínimo') ||
    msg.includes('Barbeiro não pode') ||
    msg.includes('Clientes não podem')
  ) {
    return msg;
  }
  return fallback;
}

export async function fetchSupabaseSnapshot(): Promise<RpcResult<Partial<SupabaseSnapshot>>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase não configurado.' };

  try {
    const [servicesRes, barbersRes, appointmentsRes, couponsRes, rewardsRes, notifsRes, settingsRes] =
      await Promise.all([
        supabase.from('services').select('*').order('name'),
        supabase.from('barbers').select('*').order('name'),
        supabase.from('appointments').select('*').order('appointment_date', { ascending: false }),
        supabase.from('coupons').select('*').order('expires_at', { ascending: false }),
        supabase.from('loyalty_rewards').select('*').order('points_cost'),
        supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(60),
        supabase.from('business_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

    const snapshot: Partial<SupabaseSnapshot> = {};

    if (servicesRes.data) {
      snapshot.services = servicesRes.data.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        category: r.category as ServiceItem['category'],
        description: String(r.description ?? ''),
        durationMinutes: Number(r.duration_minutes),
        price: Number(r.price),
        imageKey: (r.image_key ?? 'corte') as ServiceItem['imageKey'],
        active: Boolean(r.active),
      }));
    }

    if (barbersRes.data) {
      snapshot.barbers = barbersRes.data.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        title: String(r.title ?? ''),
        specialties: Array.isArray(r.specialties) ? r.specialties.map(String) : [],
        bio: String(r.bio ?? ''),
        initials: String(r.initials ?? ''),
        imageUrl: r.image_url ? String(r.image_url) : undefined,
        workStart: String(r.work_start ?? '09:00'),
        workEnd: String(r.work_end ?? '19:00'),
        daysOff: Array.isArray(r.days_off) ? r.days_off.map(Number) : [],
        vacationDates: Array.isArray(r.vacation_dates) ? r.vacation_dates.map(String) : [],
        active: Boolean(r.active),
      }));
    }

    if (appointmentsRes.data) {
      snapshot.appointments = appointmentsRes.data.map((r) => ({
        id: String(r.id),
        clientId: String(r.client_id),
        clientName: String(r.client_name),
        serviceId: String(r.service_id),
        serviceName: String(r.service_name),
        barberId: String(r.barber_id),
        barberName: String(r.barber_name),
        assignedBarberId: r.assigned_barber_id ? String(r.assigned_barber_id) : undefined,
        date: String(r.appointment_date),
        time: String(r.appointment_time),
        durationMinutes: Number(r.duration_minutes),
        originalPrice: Number(r.original_price),
        discountAmount: Number(r.discount_amount ?? 0),
        couponCode: r.coupon_code ? String(r.coupon_code) : undefined,
        finalPrice: Number(r.final_price),
        status: r.status as AppointmentItem['status'],
        rejectionReason: r.rejection_reason ? String(r.rejection_reason) : undefined,
        proposedDate: r.proposed_date ? String(r.proposed_date) : undefined,
        proposedTime: r.proposed_time ? String(r.proposed_time) : undefined,
        paymentMethod: r.payment_method ? (String(r.payment_method) as PaymentMethod) : undefined,
        notes: r.notes ? String(r.notes) : undefined,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    }

    if (couponsRes.data) {
      snapshot.coupons = couponsRes.data.map((r) => ({
        id: String(r.id),
        code: String(r.code),
        description: String(r.description ?? ''),
        discountType: r.discount_type as CouponItem['discountType'],
        discountValue: Number(r.discount_value),
        minSpend: Number(r.min_spend ?? 0),
        expiresAt: String(r.expires_at),
        active: Boolean(r.active),
      }));
    }

    if (rewardsRes.data) {
      snapshot.rewards = rewardsRes.data.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        description: String(r.description ?? ''),
        pointsCost: Number(r.points_cost),
        active: Boolean(r.active),
      }));
    }

    if (notifsRes.data) {
      snapshot.notifications = notifsRes.data.map((r) => ({
        id: String(r.id),
        recipientId: r.recipient_id ? String(r.recipient_id) : undefined,
        audience: r.audience as NotificationItem['audience'],
        title: String(r.title),
        body: String(r.body),
        createdAt: String(r.created_at),
        read: Boolean(r.is_read),
        kind: (r.kind ?? 'sistema') as NotificationItem['kind'],
      }));
    }

    if (settingsRes.data) {
      const s = settingsRes.data;
      snapshot.settings = {
        shopName: String(s.shop_name ?? "Roger's Barber"),
        phone: String(s.phone ?? ''),
        address: String(s.address ?? ''),
        openTime: String(s.open_time ?? '09:00'),
        closeTime: String(s.close_time ?? '20:00'),
        lunchStart: String(s.lunch_start ?? '12:00'),
        lunchEnd: String(s.lunch_end ?? '13:00'),
        slotIntervalMinutes: Number(s.slot_interval_minutes ?? 30),
        closedWeekdays: Array.isArray(s.closed_weekdays) ? s.closed_weekdays.map(Number) : [0],
        holidays: Array.isArray(s.holidays) ? s.holidays.map(String) : [],
        cancellationHoursLimit: Number(s.cancellation_hours_limit ?? 2),
        pointsPerReal: Number(s.points_per_real ?? 1),
        referralBonusPoints: Number(s.referral_bonus_points ?? 50),
      };
    }

    // Inventory loaded through secure RPC so `cost_price` is never leaked to unauthorized roles
    const invRes = await supabase.rpc('get_inventory_products');
    if (!invRes.error && Array.isArray(invRes.data)) {
      snapshot.inventory = invRes.data.map((r: Record<string, unknown>) => ({
        id: String(r.id),
        name: String(r.name),
        sku: String(r.sku),
        category: String(r.category ?? 'Geral'),
        quantity: Number(r.quantity ?? 0),
        minStock: Number(r.min_stock ?? 0),
        costPrice: r.cost_price === null || r.cost_price === undefined ? 0 : Number(r.cost_price),
        salePrice: Number(r.sale_price ?? 0),
      }));
    }

    const finRes = await supabase
      .from('finance_entries')
      .select('*')
      .order('entry_date', { ascending: false })
      .limit(200);
    if (!finRes.error && finRes.data) {
      snapshot.finance = finRes.data.map((r) => ({
        id: String(r.id),
        type: r.entry_type as FinanceEntry['type'],
        category: String(r.category ?? 'Geral'),
        description: String(r.description),
        amount: Number(r.amount),
        method: r.payment_method as PaymentMethod,
        date: String(r.entry_date),
        appointmentId: r.appointment_id ? String(r.appointment_id) : undefined,
        clientName: r.client_name ? String(r.client_name) : undefined,
      }));
    }

    return { ok: true, data: snapshot };
  } catch {
    return { ok: false, error: 'Falha ao carregar dados do Supabase.' };
  }
}

export async function rpcCreateAppointmentRequest(input: {
  serviceId: string;
  barberId: string | 'any';
  date: string;
  time: string;
  couponCode?: string;
  notes?: string;
}): Promise<RpcResult<Record<string, unknown>>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase não configurado.' };

  const { data, error } = await supabase.rpc('create_appointment_request', {
    p_service_id: input.serviceId,
    p_barber_id: input.barberId,
    p_date: input.date,
    p_time: input.time,
    p_coupon_code: input.couponCode?.trim() || null,
    p_notes: input.notes?.trim() || null,
  });

  if (error) return { ok: false, error: mapError(error, 'Não foi possível enviar sua solicitação.') };
  return { ok: true, data: data as Record<string, unknown> };
}

export async function rpcRespondProposal(
  appointmentId: string,
  accept: boolean
): Promise<RpcResult<Record<string, unknown>>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase não configurado.' };

  const { data, error } = await supabase.rpc('respond_appointment_proposal', {
    p_appointment_id: appointmentId,
    p_accept: accept,
  });

  if (error) return { ok: false, error: mapError(error, 'Não foi possível responder à sugestão.') };
  return { ok: true, data: data as Record<string, unknown> };
}

export async function rpcCompleteAppointment(
  appointmentId: string,
  paymentMethod: PaymentMethod
): Promise<RpcResult<Record<string, unknown>>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase não configurado.' };

  const { data, error } = await supabase.rpc('complete_appointment', {
    p_appointment_id: appointmentId,
    p_payment_method: paymentMethod,
  });

  if (error) return { ok: false, error: mapError(error, 'Não foi possível concluir o atendimento.') };
  return { ok: true, data: data as Record<string, unknown> };
}

export async function rpcRedeemReward(
  rewardId: string,
  idempotencyKey: string
): Promise<RpcResult<{ code: string }>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase não configurado.' };

  const { data, error } = await supabase.rpc('redeem_loyalty_reward', {
    p_reward_id: rewardId,
    p_idempotency_key: idempotencyKey,
  });

  if (error || !data) {
    return { ok: false, error: mapError(error, 'Não foi possível resgatar o benefício.') };
  }
  return { ok: true, data: { code: String((data as Record<string, unknown>).code ?? '') } };
}

export async function rpcMarkNotificationRead(notificationId: string): Promise<RpcResult<boolean>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase não configurado.' };

  const { error } = await supabase.rpc('mark_my_notification_read', {
    p_notification_id: notificationId,
  });
  if (error) return { ok: false, error: mapError(error, 'Não foi possível marcar como lida.') };
  return { ok: true, data: true };
}

export async function rpcMoveInventoryStock(input: {
  productId: string;
  type: 'entrada' | 'saida';
  quantity: number;
  reason: string;
}): Promise<RpcResult<Record<string, unknown>>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase não configurado.' };

  const { data, error } = await supabase.rpc('move_inventory_stock', {
    p_product_id: input.productId,
    p_movement_type: input.type,
    p_quantity: input.quantity,
    p_reason: input.reason,
  });
  if (error) return { ok: false, error: mapError(error, 'Não foi possível movimentar o estoque.') };
  return { ok: true, data: data as Record<string, unknown> };
}
