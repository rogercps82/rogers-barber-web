import { AuthUserProfile, normalizePermissions } from './authTypes';

/**
 * Pure, framework-agnostic security invariants mirroring the PostgreSQL RLS & trigger rules
 * in `supabase/migrations/002_security_hardening_rls_rpcs.sql`.
 * Shared between local demo mode and automated tests.
 */

export interface GuardActor {
  id: string;
  role: AuthUserProfile['role'];
  barberId?: string;
  active: boolean;
  permissions: AuthUserProfile['permissions'];
}

export interface GuardAppointment {
  id: string;
  clientId: string;
  serviceId: string;
  barberId: string | 'any';
  assignedBarberId?: string;
  date: string;
  time: string;
  durationMinutes: number;
  originalPrice: number;
  discountAmount: number;
  couponCode?: string;
  finalPrice: number;
  status: 'Pendente' | 'Aguardando cliente' | 'Confirmado' | 'Concluído' | 'Recusado' | 'Cancelado';
  proposedDate?: string;
  proposedTime?: string;
}

export interface GuardProfile {
  id: string;
  role: AuthUserProfile['role'];
  active: boolean;
  archived?: boolean;
  loyaltyPoints: number;
}

export interface GuardNotification {
  id: string;
  recipientId?: string;
  audience: 'client' | 'admin' | 'both';
  title: string;
  body: string;
  read: boolean;
  readBy?: string[];
}

export interface GuardDecision {
  allowed: boolean;
  reason?: string;
}

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function canSeeNotification(actor: GuardActor, notif: GuardNotification): boolean {
  if (!actor.active) return false;
  if (notif.recipientId) {
    return notif.recipientId === actor.id;
  }
  if (actor.role === 'client') {
    return notif.audience === 'client' || notif.audience === 'both';
  }
  return notif.audience === 'admin' || notif.audience === 'both';
}

export function canUpdateNotificationContent(
  actor: GuardActor,
  before: GuardNotification,
  after: GuardNotification
): GuardDecision {
  if (!actor.active) return { allowed: false, reason: 'Usuário inativo.' };
  if (actor.role === 'owner') return { allowed: true };
  if (before.recipientId !== actor.id) {
    return { allowed: false, reason: 'Acesso negado à notificação de outro usuário.' };
  }
  if (
    after.id !== before.id ||
    after.recipientId !== before.recipientId ||
    after.audience !== before.audience ||
    after.title !== before.title ||
    after.body !== before.body
  ) {
    return {
      allowed: false,
      reason: 'Você só pode marcar a notificação como lida, sem alterar seu conteúdo.',
    };
  }
  return { allowed: true };
}

export function hasAppointmentConflict(
  existing: GuardAppointment[],
  candidate: {
    id?: string;
    assignedBarberId: string;
    date: string;
    time: string;
    durationMinutes: number;
  }
): boolean {
  const start = toMin(candidate.time);
  const end = start + Math.max(candidate.durationMinutes, 1);

  return existing.some((a) => {
    if (candidate.id && a.id === candidate.id) return false;
    if (a.assignedBarberId !== candidate.assignedBarberId) return false;
    if (a.date !== candidate.date) return false;
    if (a.status !== 'Pendente' && a.status !== 'Aguardando cliente' && a.status !== 'Confirmado') {
      return false;
    }
    const aStart = toMin(a.time);
    const aEnd = aStart + a.durationMinutes;
    return start < aEnd && end > aStart;
  });
}

export function validateAppointmentUpdate(
  actor: GuardActor,
  before: GuardAppointment,
  patch: Partial<GuardAppointment>
): GuardDecision {
  if (!actor.active) return { allowed: false, reason: 'Usuário inativo.' };
  const perms = normalizePermissions(actor.role, actor.permissions);
  const next: GuardAppointment = { ...before, ...patch };

  if (actor.role === 'owner') return { allowed: true };

  if (actor.role === 'client') {
    if (before.clientId !== actor.id) {
      return { allowed: false, reason: 'Acesso negado ao agendamento de outro cliente.' };
    }
    if (
      next.clientId !== before.clientId ||
      next.serviceId !== before.serviceId ||
      next.assignedBarberId !== before.assignedBarberId ||
      next.originalPrice !== before.originalPrice ||
      next.discountAmount !== before.discountAmount ||
      next.couponCode !== before.couponCode ||
      next.finalPrice !== before.finalPrice
    ) {
      return {
        allowed: false,
        reason: 'Clientes não podem alterar preços, descontos, barbeiro ou campos administrativos.',
      };
    }
    // Cancel own pending/proposed/confirmed appointment
    if (
      next.status === 'Cancelado' &&
      ['Pendente', 'Aguardando cliente', 'Confirmado'].includes(before.status) &&
      next.date === before.date &&
      next.time === before.time
    ) {
      return { allowed: true };
    }
    // Accept explicit proposal from shop
    if (
      before.status === 'Aguardando cliente' &&
      before.proposedDate &&
      before.proposedTime &&
      next.status === 'Confirmado' &&
      next.date === before.proposedDate &&
      next.time === before.proposedTime
    ) {
      return { allowed: true };
    }
    return { allowed: false, reason: 'Transição de status não permitida para cliente.' };
  }

  if (actor.role === 'barber') {
    if (!perms.approveAppointments || before.assignedBarberId !== actor.barberId) {
      return { allowed: false, reason: 'Barbeiro sem permissão para alterar este agendamento.' };
    }
    if (
      next.originalPrice !== before.originalPrice ||
      next.discountAmount !== before.discountAmount ||
      next.couponCode !== before.couponCode ||
      next.finalPrice !== before.finalPrice ||
      next.assignedBarberId !== before.assignedBarberId ||
      next.clientId !== before.clientId
    ) {
      return {
        allowed: false,
        reason: 'Barbeiro não pode alterar cliente, profissional atribuído, preços ou descontos.',
      };
    }
    if (next.status === 'Concluído' && before.status !== 'Concluído') {
      return { allowed: false, reason: 'Use a função atômica complete_appointment para concluir.' };
    }
    return { allowed: true };
  }

  // staff
  if (!perms.approveAppointments) {
    return {
      allowed: false,
      reason: 'Funcionário sem permissão para aprovar ou alterar status de agendamento.',
    };
  }
  if (
    !perms.managePrices &&
    (next.originalPrice !== before.originalPrice ||
      next.discountAmount !== before.discountAmount ||
      next.finalPrice !== before.finalPrice ||
      next.couponCode !== before.couponCode)
  ) {
    return { allowed: false, reason: 'Funcionário sem permissão para alterar preços ou descontos.' };
  }
  if (next.status === 'Concluído' && before.status !== 'Concluído') {
    return { allowed: false, reason: 'Use a função atômica complete_appointment para concluir.' };
  }
  return { allowed: true };
}

export function validateOwnerChange(
  actor: GuardActor,
  allProfiles: GuardProfile[],
  targetId: string,
  patch: { role?: AuthUserProfile['role']; active?: boolean; archived?: boolean; delete?: boolean }
): GuardDecision {
  if (!actor.active) return { allowed: false, reason: 'Usuário inativo.' };
  if (actor.role !== 'owner') {
    return { allowed: false, reason: 'Apenas o proprietário pode alterar cargos ou permissões.' };
  }
  const target = allProfiles.find((p) => p.id === targetId);
  if (!target) return { allowed: false, reason: 'Perfil não encontrado.' };

  const wasActiveOwner = target.role === 'owner' && target.active && !target.archived;
  const nextRole = patch.role ?? target.role;
  const nextActive = patch.active ?? target.active;
  const nextArchived = patch.archived ?? Boolean(target.archived);
  const losingOwnerStatus =
    wasActiveOwner && (patch.delete || nextRole !== 'owner' || !nextActive || nextArchived);

  if (losingOwnerStatus && target.id === actor.id) {
    return {
      allowed: false,
      reason: 'Você não pode rebaixar, desativar ou remover a própria conta de proprietário.',
    };
  }

  if (losingOwnerStatus) {
    const remainingOwners = allProfiles.filter(
      (p) => p.id !== target.id && p.role === 'owner' && p.active && !p.archived
    );
    if (remainingOwners.length === 0) {
      return {
        allowed: false,
        reason: 'Operação bloqueada: não é permitido remover, desativar ou rebaixar o último proprietário ativo.',
      };
    }
  }

  return { allowed: true };
}

export function canViewInventoryCost(actor: GuardActor): boolean {
  if (!actor.active) return false;
  if (actor.role === 'owner') return true;
  if (actor.role !== 'staff') return false;
  const perms = normalizePermissions(actor.role, actor.permissions);
  return perms.viewInventoryCosts || perms.editInventoryPrices || perms.finance;
}

export function canEditInventoryPrices(actor: GuardActor): boolean {
  if (!actor.active) return false;
  if (actor.role === 'owner') return true;
  if (actor.role !== 'staff') return false;
  const perms = normalizePermissions(actor.role, actor.permissions);
  return perms.editInventoryPrices || perms.managePrices || perms.finance;
}

export function canMoveInventoryStock(actor: GuardActor): boolean {
  if (!actor.active) return false;
  if (actor.role === 'owner') return true;
  if (actor.role === 'client') return false;
  const perms = normalizePermissions(actor.role, actor.permissions);
  return perms.moveInventory || perms.inventory;
}
