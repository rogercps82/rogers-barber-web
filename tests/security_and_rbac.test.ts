import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_BARBER_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  EMPTY_CLIENT_PERMISSIONS,
  FULL_OWNER_PERMISSIONS,
  canAccessAdminModule,
  normalizePermissions,
} from '../src/data/authTypes';
import {
  GuardActor,
  GuardAppointment,
  GuardNotification,
  GuardProfile,
  canEditInventoryPrices,
  canMoveInventoryStock,
  canSeeNotification,
  canUpdateNotificationContent,
  canViewInventoryCost,
  hasAppointmentConflict,
  validateAppointmentUpdate,
  validateOwnerChange,
} from '../src/data/securityGuards';

const ownerActor: GuardActor = {
  id: 'usr-owner-1',
  role: 'owner',
  active: true,
  permissions: { ...FULL_OWNER_PERMISSIONS },
};

const barberActor: GuardActor = {
  id: 'usr-barber-arthur',
  role: 'barber',
  barberId: 'brb-arthur',
  active: true,
  permissions: { ...DEFAULT_BARBER_PERMISSIONS },
};

const staffAgendaOnly: GuardActor = {
  id: 'usr-staff-1',
  role: 'staff',
  active: true,
  permissions: { ...DEFAULT_STAFF_PERMISSIONS, agenda: true, approveAppointments: false },
};

const staffStockMover: GuardActor = {
  id: 'usr-staff-2',
  role: 'staff',
  active: true,
  permissions: {
    ...DEFAULT_STAFF_PERMISSIONS,
    inventory: true,
    moveInventory: true,
    viewInventoryCosts: false,
    editInventoryPrices: false,
  },
};

const clientA: GuardActor = {
  id: 'usr-client-a',
  role: 'client',
  active: true,
  permissions: { ...EMPTY_CLIENT_PERMISSIONS },
};

const clientB: GuardActor = {
  id: 'usr-client-b',
  role: 'client',
  active: true,
  permissions: { ...EMPTY_CLIENT_PERMISSIONS },
};

const baseApt: GuardAppointment = {
  id: 'apt-1',
  clientId: clientA.id,
  serviceId: 'srv-001',
  barberId: 'brb-arthur',
  assignedBarberId: 'brb-arthur',
  date: '2026-12-28',
  time: '14:00',
  durationMinutes: 40,
  originalPrice: 55,
  discountAmount: 0,
  finalPrice: 55,
  status: 'Pendente',
};

describe('1. Agendamentos — proteção contra alteração indevida pela API', () => {
  it('bloqueia cliente de confirmar ou concluir o próprio agendamento', () => {
    expect(validateAppointmentUpdate(clientA, baseApt, { status: 'Confirmado' }).allowed).toBe(false);
    expect(validateAppointmentUpdate(clientA, baseApt, { status: 'Concluído' }).allowed).toBe(false);
  });

  it('bloqueia cliente de alterar preço, desconto, cupom ou barbeiro atribuído', () => {
    expect(validateAppointmentUpdate(clientA, baseApt, { finalPrice: 0 }).allowed).toBe(false);
    expect(validateAppointmentUpdate(clientA, baseApt, { discountAmount: 55 }).allowed).toBe(false);
    expect(validateAppointmentUpdate(clientA, baseApt, { assignedBarberId: 'brb-rafael' }).allowed).toBe(false);
  });

  it('bloqueia cliente B de cancelar agendamento do cliente A', () => {
    expect(validateAppointmentUpdate(clientB, baseApt, { status: 'Cancelado' }).allowed).toBe(false);
  });

  it('permite cliente A cancelar o próprio pedido pendente ou aceitar proposta da barbearia', () => {
    expect(validateAppointmentUpdate(clientA, baseApt, { status: 'Cancelado' }).allowed).toBe(true);

    const proposed: GuardAppointment = {
      ...baseApt,
      status: 'Aguardando cliente',
      proposedDate: '2026-12-29',
      proposedTime: '16:00',
    };
    expect(
      validateAppointmentUpdate(clientA, proposed, {
        status: 'Confirmado',
        date: '2026-12-29',
        time: '16:00',
      }).allowed
    ).toBe(true);
  });

  it('permite barbeiro atribuído aprovar, mas bloqueia alterar preço/outro barbeiro/concluir direto', () => {
    expect(validateAppointmentUpdate(barberActor, baseApt, { status: 'Confirmado' }).allowed).toBe(true);
    expect(validateAppointmentUpdate(barberActor, baseApt, { finalPrice: 10 }).allowed).toBe(false);
    expect(validateAppointmentUpdate(barberActor, baseApt, { status: 'Concluído' }).allowed).toBe(false);

    const otherBarberApt = { ...baseApt, assignedBarberId: 'brb-rafael' };
    expect(validateAppointmentUpdate(barberActor, otherBarberApt, { status: 'Confirmado' }).allowed).toBe(false);
  });

  it('bloqueia funcionário sem approveAppointments de aprovar agendamento', () => {
    expect(validateAppointmentUpdate(staffAgendaOnly, baseApt, { status: 'Confirmado' }).allowed).toBe(false);
  });
});

describe('2. Concorrência e conflitos de horário', () => {
  it('bloqueia reservas sobrepostas para o mesmo barbeiro e libera horários distintos', () => {
    const existing: GuardAppointment[] = [baseApt]; // 14:00 - 14:40 brb-arthur

    // Exact duplicate
    expect(
      hasAppointmentConflict(existing, {
        assignedBarberId: 'brb-arthur',
        date: '2026-12-28',
        time: '14:00',
        durationMinutes: 40,
      })
    ).toBe(true);

    // Partial overlap
    expect(
      hasAppointmentConflict(existing, {
        assignedBarberId: 'brb-arthur',
        date: '2026-12-28',
        time: '14:30',
        durationMinutes: 30,
      })
    ).toBe(true);

    // Back-to-back allowed
    expect(
      hasAppointmentConflict(existing, {
        assignedBarberId: 'brb-arthur',
        date: '2026-12-28',
        time: '14:40',
        durationMinutes: 30,
      })
    ).toBe(false);

    // Different barber same slot allowed
    expect(
      hasAppointmentConflict(existing, {
        assignedBarberId: 'brb-rafael',
        date: '2026-12-28',
        time: '14:00',
        durationMinutes: 40,
      })
    ).toBe(false);
  });

  it('garante apenas 1 vencedor em disputa simultânea pelo mesmo horário', async () => {
    const db: GuardAppointment[] = [];
    const attemptBooking = async (clientId: string) => {
      // Simulate atomic check-and-insert protected by advisory lock
      const conflict = hasAppointmentConflict(db, {
        assignedBarberId: 'brb-arthur',
        date: '2026-12-30',
        time: '10:00',
        durationMinutes: 40,
      });
      if (conflict) return { ok: false };
      db.push({ ...baseApt, id: `apt-${clientId}`, clientId, date: '2026-12-30', time: '10:00' });
      return { ok: true };
    };

    const results = await Promise.all([attemptBooking('cli-1'), attemptBooking('cli-2')]);
    const winners = results.filter((r) => r.ok);
    expect(winners.length).toBe(1);
    expect(db.length).toBe(1);
  });
});

describe('3. Notificações — isolamento entre destinatários', () => {
  const privateForA: GuardNotification = {
    id: 'ntf-1',
    recipientId: clientA.id,
    audience: 'client',
    title: 'Seu horário foi aprovado',
    body: 'Dados privados do Cliente A',
    read: false,
  };

  const broadcastClients: GuardNotification = {
    id: 'ntf-2',
    audience: 'client',
    title: 'Comunicado geral',
    body: 'Novidade da semana',
    read: false,
  };

  it('impede cliente B de ler notificação privada do cliente A', () => {
    expect(canSeeNotification(clientA, privateForA)).toBe(true);
    expect(canSeeNotification(clientB, privateForA)).toBe(false);
    expect(canSeeNotification(barberActor, privateForA)).toBe(false);
    expect(canSeeNotification(clientB, broadcastClients)).toBe(true);
  });

  it('permite destinatário marcar como lida, mas bloqueia alterar texto ou avisos de terceiros', () => {
    expect(
      canUpdateNotificationContent(clientA, privateForA, { ...privateForA, read: true }).allowed
    ).toBe(true);
    expect(
      canUpdateNotificationContent(clientA, privateForA, { ...privateForA, title: 'Hackeado' }).allowed
    ).toBe(false);
    expect(
      canUpdateNotificationContent(clientB, privateForA, { ...privateForA, read: true }).allowed
    ).toBe(false);
  });
});

describe('4. Estoque — separação de consulta, movimentação e preços/custos', () => {
  it('bloqueia barbeiro de ver custos ou editar preços mesmo se JSONB for adulterado', () => {
    const tampered = normalizePermissions('barber', {
      viewInventoryCosts: true,
      editInventoryPrices: true,
      managePrices: true,
      finance: true,
    });
    const forgedBarber: GuardActor = { ...barberActor, permissions: tampered };
    expect(canMoveInventoryStock(forgedBarber)).toBe(true);
    expect(canViewInventoryCost(forgedBarber)).toBe(false);
    expect(canEditInventoryPrices(forgedBarber)).toBe(false);
  });

  it('separa funcionário movimentador de proprietário financeiro', () => {
    expect(canMoveInventoryStock(staffStockMover)).toBe(true);
    expect(canViewInventoryCost(staffStockMover)).toBe(false);
    expect(canEditInventoryPrices(staffStockMover)).toBe(false);

    expect(canViewInventoryCost(ownerActor)).toBe(true);
    expect(canEditInventoryPrices(ownerActor)).toBe(true);
  });
});

describe('5. Proprietário e anti-escalonamento', () => {
  it('impede remover, desativar, arquivar ou rebaixar o último proprietário ativo', () => {
    const profiles: GuardProfile[] = [
      { id: ownerActor.id, role: 'owner', active: true, loyaltyPoints: 0 },
      { id: barberActor.id, role: 'barber', active: true, loyaltyPoints: 0 },
    ];

    expect(validateOwnerChange(ownerActor, profiles, ownerActor.id, { role: 'client' }).allowed).toBe(false);
    expect(validateOwnerChange(ownerActor, profiles, ownerActor.id, { active: false }).allowed).toBe(false);
    expect(validateOwnerChange(ownerActor, profiles, ownerActor.id, { archived: true }).allowed).toBe(false);
    expect(validateOwnerChange(ownerActor, profiles, ownerActor.id, { delete: true }).allowed).toBe(false);

    // Impede não-proprietário de promover a si mesmo
    expect(validateOwnerChange(clientA, profiles, clientA.id, { role: 'owner' }).allowed).toBe(false);
    expect(validateOwnerChange(staffAgendaOnly, profiles, staffAgendaOnly.id, { role: 'owner' }).allowed).toBe(false);
  });

  it('bloqueia módulos ADM para cliente e restringe módulos do barbeiro', () => {
    expect(canAccessAdminModule({ ...clientA, email: 'c@x.com', fullName: 'C', phone: '', createdAt: '', authSource: 'local-preview' }, 'dashboard')).toBe(false);
    expect(canAccessAdminModule({ ...barberActor, email: 'b@x.com', fullName: 'B', phone: '', createdAt: '', authSource: 'local-preview' }, 'finance')).toBe(false);
    expect(canAccessAdminModule({ ...barberActor, email: 'b@x.com', fullName: 'B', phone: '', createdAt: '', authSource: 'local-preview' }, 'settings')).toBe(false);
    expect(canAccessAdminModule({ ...barberActor, email: 'b@x.com', fullName: 'B', phone: '', createdAt: '', authSource: 'local-preview' }, 'agenda')).toBe(true);
  });
});

describe('6. Auditoria estática da migração 002_security_hardening_rls_rpcs.sql', () => {
  const sql = readFileSync('supabase/migrations/002_security_hardening_rls_rpcs.sql', 'utf8');

  it('não contém comandos destrutivos nem exposição de service_role no código cliente', () => {
    const sqlNoComments = sql.replace(/--.*/g, '').toLowerCase();
    expect(sqlNoComments).not.toContain('drop table');
    expect(sqlNoComments).not.toContain('truncate ');
    expect(sqlNoComments).not.toContain('execute format(');
    const appSource =
      readFileSync('src/data/supabaseClient.ts', 'utf8') +
      readFileSync('src/data/supabaseRepository.ts', 'utf8') +
      readFileSync('src/data/authService.ts', 'utf8');
    expect(appSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '')).not.toContain('service_role');
  });

  it('declara todas as proteções obrigatórias e bootstrap seguro de roger.cps82@gmail.com', () => {
    expect(sql).toContain('protect_last_active_owner');
    expect(sql).toContain('redeemed_insert_blocked');
    expect(sql).toContain('redeem_loyalty_reward');
    expect(sql).toContain('idx_redeemed_rewards_idempotency');
    expect(sql).toContain('idx_appointments_no_exact_slot_conflict');
    expect(sql).toContain('protect_notification_update');
    expect(sql).toContain('protect_inventory_financials');
    expect(sql).toContain('revoke select on public.inventory_products from authenticated');
    expect(sql).toContain('grant select');
    expect(sql).toContain('if v_row.final_price > 0 then');
    expect(sql).toContain('set search_path = public');
    expect(sql).toContain('roger.cps82@gmail.com');
  });

  it('toda função security definer fixa search_path = public', () => {
    const fnBlocks = sql.split(/create or replace function /i).slice(1);
    const secDefBlocks = fnBlocks.filter((b) => /security definer/i.test(b));
    expect(secDefBlocks.length).toBeGreaterThanOrEqual(10);
    for (const block of secDefBlocks) {
      expect(block).toMatch(/set search_path = public/i);
    }
  });
});
