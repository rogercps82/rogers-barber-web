-- =============================================================================
-- ROGER'S BARBER — Migração 002: Endurecimento de Segurança, RLS, Anti-Conflito
-- e Funções RPC Atômicas
--
-- OBJETIVO:
--   Corrigir todos os riscos identificados na revisão da migração 001 SEM
--   apagar dados, SEM executar DROP TABLE/TRUNCATE e preservando todas as
--   funcionalidades existentes do Roger's Barber.
--
-- IMPORTANTE:
--   1. Execute no SQL Editor APÓS confirmar que a migração 001 foi aplicada.
--   2. Faça backup do schema antes de aplicar em um banco com dados reais.
--   3. Nunca exponha a chave service_role no navegador.
--   4. Esta migração NÃO executa nada automaticamente neste ambiente.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Ajustes aditivos e seguros de schema (sem perda de dados)
-- -----------------------------------------------------------------------------

-- Evita duplicidade de resgate em cliques duplos ou reenvio de rede
alter table public.redeemed_rewards
  add column if not exists idempotency_key text;

create unique index if not exists idx_redeemed_rewards_idempotency
  on public.redeemed_rewards (client_id, idempotency_key)
  where idempotency_key is not null;

-- Impede lançamento duplicado de receita para o mesmo atendimento
create unique index if not exists idx_finance_entries_unique_appointment
  on public.finance_entries (appointment_id)
  where appointment_id is not null;

-- Controle individual de leitura de notificações (inclusive avisos globais)
create table if not exists public.notification_reads (
  notification_id text not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

-- Trilha de auditoria administrativa (somente leitura pelo proprietário)
create table if not exists public.security_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_table text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Impede reserva exatamente duplicada (mesmo barbeiro, data e horário ativo)
create unique index if not exists idx_appointments_no_exact_slot_conflict
  on public.appointments (assigned_barber_id, appointment_date, appointment_time)
  where assigned_barber_id is not null
    and status in ('Pendente', 'Aguardando cliente', 'Confirmado');

-- Índices úteis para checagem de conflito e isolamento de clientes
create index if not exists idx_appointments_barber_date_status
  on public.appointments (assigned_barber_id, appointment_date, status);

create index if not exists idx_appointments_client_id
  on public.appointments (client_id);

create index if not exists idx_notifications_recipient_audience
  on public.notifications (recipient_id, audience);

-- -----------------------------------------------------------------------------
-- 2. Revoga acesso anônimo direto às tabelas privadas (defense-in-depth)
-- -----------------------------------------------------------------------------
revoke all on public.profiles from anon;
revoke all on public.appointments from anon;
revoke all on public.redeemed_rewards from anon;
revoke all on public.inventory_products from anon;
revoke all on public.stock_movements from anon;
revoke all on public.finance_entries from anon;
revoke all on public.notifications from anon;
revoke all on public.notification_reads from anon;
revoke all on public.security_audit_log from anon;

-- Revoca SELECT no nível da tabela para authenticated (anon já foi revogado acima)
revoke select on public.inventory_products from authenticated;

-- Concede SELECT apenas nas colunas públicas necessárias, excluindo cost_price
grant select (
  id, name, sku, category, quantity, min_stock, sale_price, updated_at
) on public.inventory_products to authenticated;

grant insert, update, delete on public.inventory_products to authenticated;


-- -----------------------------------------------------------------------------
-- 3. Funções auxiliares de autorização (validadas estritamente no servidor)
-- -----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid()
    and active = true
    and archived = false;
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'owner', false);
$$;

create or replace function public.current_barber_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select barber_id
  from public.profiles
  where id = auth.uid()
    and role = 'barber'
    and active = true
    and archived = false;
$$;

-- Regras rígidas: bloqueia barbeiro de chaves exclusivas do proprietário mesmo
-- que alguém altere o JSON manualmente no banco.
create or replace function public.has_permission(perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p.active is not true or p.archived is true then false
    when p.role = 'owner' then true
    when p.role = 'client' then false
    when p.role = 'barber' and perm in (
      'finance', 'loyalty', 'settings', 'team',
      'managePrices', 'viewInventoryCosts', 'editInventoryPrices'
    ) then false
    else coalesce((p.permissions ->> perm)::boolean, false)
  end
  from public.profiles p
  where p.id = auth.uid();
$$;

create or replace function public.can_manage_inventory_prices()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_owner()
    or (
      public.current_user_role() = 'staff'
      and (
        public.has_permission('editInventoryPrices')
        or public.has_permission('managePrices')
        or public.has_permission('finance')
      )
    );
$$;

create or replace function public.can_move_inventory()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_owner()
    or (
      public.current_user_role() in ('barber', 'staff')
      and (public.has_permission('moveInventory') or public.has_permission('inventory'))
    );
$$;

-- Converte HH:mm em minutos totais com validação estrita
create or replace function public.time_hhmm_to_minutes(p_time text)
returns integer
language plpgsql
immutable
set search_path = public
as $$
declare
  v_parts text[];
  v_h integer;
  v_m integer;
begin
  if p_time is null or p_time !~ '^\d{2}:\d{2}$' then
    raise exception 'Horário inválido: %. Use o formato HH:mm.', coalesce(p_time, 'nulo')
      using errcode = '22023';
  end if;
  v_parts := string_to_array(p_time, ':');
  v_h := v_parts[1]::integer;
  v_m := v_parts[2]::integer;
  if v_h < 0 or v_h > 23 or v_m < 0 or v_m > 59 then
    raise exception 'Horário fora do intervalo válido: %.', p_time
      using errcode = '22023';
  end if;
  return v_h * 60 + v_m;
end;
$$;

-- Registro interno de auditoria (não exposto para escrita direta pelo cliente)
create or replace function public.write_security_audit(
  p_action text,
  p_target_table text,
  p_target_id text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.security_audit_log (actor_id, action, target_table, target_id, details)
  values (auth.uid(), p_action, p_target_table, p_target_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Proteção de perfis e do ÚLTIMO proprietário ativo
-- -----------------------------------------------------------------------------
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_internal boolean := (current_setting('rogers.internal_rpc', true) = 'on');
begin
  -- Execução direta no SQL Editor / service_role (sem JWT)
  if auth.uid() is null then
    new.updated_at := now();
    return new;
  end if;

  -- Operações internas controladas por RPCs (ex.: resgate/conclusão)
  if v_is_internal then
    new.updated_at := now();
    return new;
  end if;

  if not public.is_owner() then
    -- Impede qualquer escalonamento ou adulteração de e-mail, cargo, pontos e flags
    new.email := old.email;
    new.role := old.role;
    new.barber_id := old.barber_id;
    new.permissions := old.permissions;
    new.active := old.active;
    new.archived := old.archived;
    new.loyalty_points := old.loyalty_points;
    new.referrals_count := old.referrals_count;
    new.referral_code := old.referral_code;
  else
    -- Mesmo proprietário não altera código de referência nem e-mail de terceiros sem cuidado
    if old.role = 'owner' and new.id = auth.uid() and (
      new.role <> 'owner' or new.active = false or new.archived = true
    ) then
      raise exception 'Você não pode rebaixar, desativar ou arquivar a própria conta de proprietário.'
        using errcode = '23514';
    end if;

    -- Auditoria automática de mudanças de acesso
    if (
      new.role is distinct from old.role
      or new.permissions is distinct from old.permissions
      or new.active is distinct from old.active
      or new.archived is distinct from old.archived
      or new.barber_id is distinct from old.barber_id
    ) then
      perform public.write_security_audit(
        'profile_access_changed',
        'profiles',
        new.id::text,
        jsonb_build_object(
          'old_role', old.role,
          'new_role', new.role,
          'old_active', old.active,
          'new_active', new.active,
          'old_archived', old.archived,
          'new_archived', new.archived
        )
      );
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileges on public.profiles;
create trigger trg_protect_profile_privileges
  before update on public.profiles
  for each row execute function public.protect_profile_privileges();

-- Impede exclusão, desativação, arquivamento ou rebaixamento do ÚLTIMO proprietário ativo
create or replace function public.protect_last_active_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_remaining_owners integer;
  v_was_active_owner boolean;
  v_will_be_active_owner boolean;
begin
  v_was_active_owner := (old.role = 'owner' and old.active = true and old.archived = false);
  if not v_was_active_owner then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  v_will_be_active_owner := (
    tg_op = 'UPDATE'
    and new.role = 'owner'
    and new.active = true
    and new.archived = false
  );

  if not v_will_be_active_owner then
    -- Lock transacional impede corrida onde 2 proprietários se rebaixam ao mesmo tempo
    perform pg_advisory_xact_lock(hashtextextended('rogers-barber-owner-guard', 0));

    select count(*)
      into v_remaining_owners
      from public.profiles
     where role = 'owner'
       and active = true
       and archived = false
       and id <> old.id;

    if v_remaining_owners = 0 then
      raise exception 'Operação bloqueada: não é permitido remover, desativar ou rebaixar o último proprietário ativo.'
        using errcode = '23514';
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_protect_last_active_owner on public.profiles;
create trigger trg_protect_last_active_owner
  before update or delete on public.profiles
  for each row execute function public.protect_last_active_owner();

-- Garante que o cadastro público SEMPRE crie role = 'client'
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref text;
begin
  v_ref := 'RB' || upper(encode(gen_random_bytes(4), 'hex'));

  insert into public.profiles (
    id, email, full_name, phone, role, permissions, referral_code, active, archived
  ) values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(trim(new.raw_user_meta_data ->> 'phone'), ''),
    'client',
    jsonb_build_object(
      'dashboard', false, 'agenda', false, 'clients', false,
      'services', false, 'team', false, 'hours', false,
      'inventory', false, 'finance', false, 'loyalty', false,
      'settings', false, 'approveAppointments', false, 'managePrices', false,
      'moveInventory', false, 'viewInventoryCosts', false, 'editInventoryPrices', false
    ),
    v_ref,
    true,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- 5. Proteção total de AGENDAMENTOS (preço, status, isolamento e concorrência)
-- -----------------------------------------------------------------------------
create or replace function public.enforce_appointment_workflow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_is_internal boolean := (current_setting('rogers.internal_rpc', true) = 'on');
  v_service public.services%rowtype;
  v_coupon public.coupons%rowtype;
  v_start_min integer;
  v_end_min integer;
  v_conflict_exists boolean;
  v_cancel_hours integer;
  v_appt_ts timestamptz;
begin
  -- Validação de horário em todas as gravações
  v_start_min := public.time_hhmm_to_minutes(new.appointment_time);

  -- Se for INSERT, busca a duração real do serviço no banco ANTES de verificar conflitos
  if tg_op = 'INSERT' then
    select * into v_service
      from public.services
     where id = new.service_id
       and active = true;

    if not found then
      raise exception 'Serviço inválido ou inativo.'
        using errcode = '22023';
    end if;

    new.service_name := v_service.name;
    new.duration_minutes := v_service.duration_minutes;
    new.original_price := v_service.price;
  end if;

  -- Checagem transacional de conflito de horário (anti double-booking)
  if new.assigned_barber_id is not null
     and new.status in ('Pendente', 'Aguardando cliente', 'Confirmado') then
    perform pg_advisory_xact_lock(
      hashtextextended(new.assigned_barber_id || '|' || new.appointment_date::text, 0)
    );

    v_end_min := v_start_min + greatest(new.duration_minutes, 1);

    select exists (
      select 1
        from public.appointments a
       where a.id <> new.id
         and a.assigned_barber_id = new.assigned_barber_id
         and a.appointment_date = new.appointment_date
         and a.status in ('Pendente', 'Aguardando cliente', 'Confirmado')
         and v_start_min < (public.time_hhmm_to_minutes(a.appointment_time) + a.duration_minutes)
         and v_end_min > public.time_hhmm_to_minutes(a.appointment_time)
    ) into v_conflict_exists;

    if v_conflict_exists then
      raise exception 'Conflito de horário: este profissional já possui uma reserva nesse intervalo.'
        using errcode = '23P01';
    end if;
  end if;

  -- Execução direta no SQL Editor / RPC interna validada
  if auth.uid() is null or v_is_internal then
    new.updated_at := now();
    return new;
  end if;

  v_role := public.current_user_role();
  if v_role is null then
    raise exception 'Acesso negado: usuário inativo ou não autenticado.'
      using errcode = '42501';
  end if;

  -- === INSERT ===
  if tg_op = 'INSERT' then
    -- Recalcula cupom exclusivamente no servidor
    new.discount_amount := 0;
    if new.coupon_code is not null and trim(new.coupon_code) <> '' then
      select * into v_coupon
        from public.coupons
       where upper(code) = upper(trim(new.coupon_code))
         and active = true
         and expires_at >= current_date;

      if not found then
        raise exception 'Cupom inválido ou expirado.'
          using errcode = '22023';
      end if;

      if v_service.price < v_coupon.min_spend then
        raise exception 'Valor do serviço inferior ao mínimo exigido pelo cupom.'
          using errcode = '22023';
      end if;

      new.coupon_code := upper(v_coupon.code);
      if v_coupon.discount_type = 'percent' then
        new.discount_amount := round((v_service.price * v_coupon.discount_value) / 100.0, 2);
      else
        new.discount_amount := least(v_service.price, v_coupon.discount_value);
      end if;
    else
      new.coupon_code := null;
    end if;

    new.final_price := greatest(0, round(new.original_price - new.discount_amount, 2));

    if v_role = 'client' then
      new.client_id := auth.uid();
      new.status := 'Pendente';
      new.proposed_date := null;
      new.proposed_time := null;
      new.rejection_reason := null;
      new.payment_method := null;
    elsif v_role <> 'owner' and not public.has_permission('agenda') then
      raise exception 'Sem permissão para criar agendamentos.'
        using errcode = '42501';
    end if;

    new.updated_at := now();
    return new;
  end if;

  -- === UPDATE ===
  if tg_op = 'UPDATE' then
    -- Cliente NÃO pode alterar status livremente, preços, descontos, barbeiro ou campos ADM
    if v_role = 'client' then
      if old.client_id <> auth.uid() then
        raise exception 'Acesso negado ao agendamento de outro cliente.'
          using errcode = '42501';
      end if;

      if new.client_id is distinct from old.client_id
         or new.service_id is distinct from old.service_id
         or new.service_name is distinct from old.service_name
         or new.barber_id is distinct from old.barber_id
         or new.barber_name is distinct from old.barber_name
         or new.assigned_barber_id is distinct from old.assigned_barber_id
         or new.duration_minutes is distinct from old.duration_minutes
         or new.original_price is distinct from old.original_price
         or new.discount_amount is distinct from old.discount_amount
         or new.coupon_code is distinct from old.coupon_code
         or new.final_price is distinct from old.final_price
         or new.payment_method is distinct from old.payment_method
         or new.rejection_reason is distinct from old.rejection_reason then
        raise exception 'Clientes não podem alterar preços, descontos, barbeiro ou campos administrativos.'
          using errcode = '42501';
      end if;

      -- Caso A: cancelamento permitido pelo cliente
      if new.status = 'Cancelado'
         and old.status in ('Pendente', 'Aguardando cliente', 'Confirmado')
         and new.appointment_date = old.appointment_date
         and new.appointment_time = old.appointment_time then
        if old.status = 'Confirmado' then
          select coalesce(cancellation_hours_limit, 2)
            into v_cancel_hours
            from public.business_settings
           where id = 1;
          v_appt_ts := (old.appointment_date::text || ' ' || old.appointment_time || ':00')::timestamp at time zone 'America/Sao_Paulo';
          if (v_appt_ts - now()) < make_interval(hours => coalesce(v_cancel_hours, 2)) then
            raise exception 'Prazo mínimo de cancelamento atingido. Entre em contato com a barbearia.'
              using errcode = '22023';
          end if;
        end if;
        new.updated_at := now();
        return new;
      end if;

      -- Caso B: aceite de horário alternativo sugerido pela barbearia
      if old.status = 'Aguardando cliente'
         and old.proposed_date is not null
         and old.proposed_time is not null
         and new.status = 'Confirmado'
         and new.appointment_date = old.proposed_date
         and new.appointment_time = old.proposed_time
         and new.proposed_date is null
         and new.proposed_time is null then
        new.updated_at := now();
        return new;
      end if;

      raise exception 'Transição de status não permitida para cliente.'
        using errcode = '42501';
    end if;

    -- Barbeiro / Funcionário: somente com approveAppointments e sem alterar preços/descontos
    if v_role = 'barber' then
      if old.assigned_barber_id is distinct from public.current_barber_id()
         or not public.has_permission('approveAppointments') then
        raise exception 'Barbeiro sem permissão para alterar este agendamento.'
          using errcode = '42501';
      end if;
      if new.assigned_barber_id is distinct from old.assigned_barber_id
         or new.client_id is distinct from old.client_id
         or new.service_id is distinct from old.service_id
         or new.original_price is distinct from old.original_price
         or new.discount_amount is distinct from old.discount_amount
         or new.coupon_code is distinct from old.coupon_code
         or new.final_price is distinct from old.final_price then
        raise exception 'Barbeiro não pode alterar cliente, profissional atribuído, preços ou descontos.'
          using errcode = '42501';
      end if;
    elsif v_role = 'staff' then
      if not public.has_permission('approveAppointments') then
        raise exception 'Funcionário sem permissão para aprovar ou alterar status de agendamento.'
          using errcode = '42501';
      end if;
      if not public.has_permission('managePrices') and (
        new.original_price is distinct from old.original_price
        or new.discount_amount is distinct from old.discount_amount
        or new.coupon_code is distinct from old.coupon_code
        or new.final_price is distinct from old.final_price
      ) then
        raise exception 'Funcionário sem permissão para alterar preços ou descontos.'
          using errcode = '42501';
      end if;
    end if;

    -- Impede conclusão direta fora da RPC atômica (garante financeiro + pontos + idempotência)
    if new.status = 'Concluído' and old.status is distinct from 'Concluído' and not public.is_owner() then
      raise exception 'Utilize a operação oficial complete_appointment para concluir o atendimento.'
        using errcode = '42501';
    end if;

    -- Impede alteração de atendimento já concluído por não-proprietários
    if old.status = 'Concluído' and not public.is_owner() then
      raise exception 'Atendimento já concluído não pode ser modificado.'
        using errcode = '42501';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_appointment_workflow on public.appointments;
create trigger trg_enforce_appointment_workflow
  before insert or update on public.appointments
  for each row execute function public.enforce_appointment_workflow();

-- -----------------------------------------------------------------------------
-- 6. Proteção de notificações e estoque por trigger
-- -----------------------------------------------------------------------------
create or replace function public.protect_notification_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_owner() then
    return new;
  end if;

  -- Destinatário só pode alterar is_read de false -> true
  if old.recipient_id = auth.uid() then
    if new.id is distinct from old.id
       or new.recipient_id is distinct from old.recipient_id
       or new.audience is distinct from old.audience
       or new.title is distinct from old.title
       or new.body is distinct from old.body
       or new.kind is distinct from old.kind
       or new.created_at is distinct from old.created_at then
      raise exception 'Você só pode marcar a notificação como lida, sem alterar seu conteúdo.'
        using errcode = '42501';
    end if;
    new.is_read := true;
    return new;
  end if;

  raise exception 'Sem permissão para alterar esta notificação.'
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_protect_notification_update on public.notifications;
create trigger trg_protect_notification_update
  before update on public.notifications
  for each row execute function public.protect_notification_update();

create or replace function public.protect_inventory_financials()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_internal boolean := (current_setting('rogers.internal_rpc', true) = 'on');
begin
  if auth.uid() is null or v_is_internal then
    new.updated_at := now();
    return new;
  end if;

  if not public.can_manage_inventory_prices() then
    if tg_op = 'INSERT' then
      raise exception 'Somente o proprietário ou usuário autorizado pode cadastrar produtos e definir preços/custos.'
        using errcode = '42501';
    end if;

    if new.cost_price is distinct from old.cost_price
       or new.sale_price is distinct from old.sale_price
       or new.sku is distinct from old.sku
       or new.name is distinct from old.name then
      raise exception 'Sem permissão para alterar preços, custos ou cadastro financeiro do estoque.'
        using errcode = '42501';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_inventory_financials on public.inventory_products;
create trigger trg_protect_inventory_financials
  before insert or update on public.inventory_products
  for each row execute function public.protect_inventory_financials();

-- -----------------------------------------------------------------------------
-- 7. Reescrita segura das políticas RLS
-- -----------------------------------------------------------------------------
alter table public.notification_reads enable row level security;
alter table public.security_audit_log enable row level security;

-- APPOINTMENTS
drop policy if exists "appointments_select" on public.appointments;
create policy "appointments_select"
  on public.appointments for select
  using (
    client_id = auth.uid()
    or public.is_owner()
    or (public.current_user_role() = 'barber' and assigned_barber_id = public.current_barber_id())
    or (public.current_user_role() = 'staff' and public.has_permission('agenda'))
  );

drop policy if exists "appointments_insert_client_or_staff" on public.appointments;
create policy "appointments_insert_client_or_staff"
  on public.appointments for insert
  with check (
    (client_id = auth.uid() and public.current_user_role() = 'client' and status = 'Pendente')
    or public.is_owner()
    or (public.current_user_role() = 'staff' and public.has_permission('agenda'))
  );

drop policy if exists "appointments_update" on public.appointments;
create policy "appointments_update"
  on public.appointments for update
  using (
    client_id = auth.uid()
    or public.is_owner()
    or (
      public.current_user_role() = 'barber'
      and assigned_barber_id = public.current_barber_id()
      and public.has_permission('approveAppointments')
    )
    or (
      public.current_user_role() = 'staff'
      and public.has_permission('agenda')
      and public.has_permission('approveAppointments')
    )
  )
  with check (
    client_id = auth.uid()
    or public.is_owner()
    or (
      public.current_user_role() = 'barber'
      and assigned_barber_id = public.current_barber_id()
      and public.has_permission('approveAppointments')
    )
    or (
      public.current_user_role() = 'staff'
      and public.has_permission('agenda')
      and public.has_permission('approveAppointments')
    )
  );

drop policy if exists "appointments_delete_owner" on public.appointments;
create policy "appointments_delete_owner"
  on public.appointments for delete
  using (public.is_owner());

-- REDEEMED REWARDS (bloqueia INSERT direto do cliente; exige RPC atômica)
drop policy if exists "redeemed_select_own_or_owner" on public.redeemed_rewards;
create policy "redeemed_select_own_or_owner"
  on public.redeemed_rewards for select
  using (
    client_id = auth.uid()
    or public.is_owner()
    or (public.current_user_role() = 'staff' and public.has_permission('loyalty'))
  );

drop policy if exists "redeemed_insert_own" on public.redeemed_rewards;
drop policy if exists "redeemed_insert_blocked" on public.redeemed_rewards;
create policy "redeemed_insert_blocked"
  on public.redeemed_rewards for insert
  with check (false);

-- NOTIFICATIONS (isolamento estrito de avisos privados)
drop policy if exists "notifications_select" on public.notifications;
create policy "notifications_select"
  on public.notifications for select
  using (
    recipient_id = auth.uid()
    or (
      recipient_id is null
      and audience in ('client', 'both')
      and public.current_user_role() = 'client'
    )
    or (
      recipient_id is null
      and audience in ('admin', 'both')
      and public.current_user_role() in ('owner', 'barber', 'staff')
    )
    or public.is_owner()
  );

drop policy if exists "notifications_write_owner" on public.notifications;
drop policy if exists "notifications_insert_authorized" on public.notifications;
create policy "notifications_insert_authorized"
  on public.notifications for insert
  with check (
    public.is_owner()
    or (public.current_user_role() = 'staff' and public.has_permission('loyalty'))
  );

drop policy if exists "notifications_update_recipient" on public.notifications;
create policy "notifications_update_recipient"
  on public.notifications for update
  using (recipient_id = auth.uid() or public.is_owner())
  with check (recipient_id = auth.uid() or public.is_owner());

drop policy if exists "notifications_delete_owner" on public.notifications;
create policy "notifications_delete_owner"
  on public.notifications for delete
  using (public.is_owner());

-- NOTIFICATION READS (cada usuário gerencia somente suas leituras)
drop policy if exists "notification_reads_own" on public.notification_reads;
create policy "notification_reads_own"
  on public.notification_reads for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- INVENTORY & STOCK (separação de consulta, movimentação e preços/custos)
drop policy if exists "inventory_select_staff" on public.inventory_products;
create policy "inventory_select_staff"
  on public.inventory_products for select
  using (public.can_move_inventory() or public.can_manage_inventory_prices());

drop policy if exists "inventory_write_staff" on public.inventory_products;
drop policy if exists "inventory_insert_pricing" on public.inventory_products;
create policy "inventory_insert_pricing"
  on public.inventory_products for insert
  with check (public.can_manage_inventory_prices());

drop policy if exists "inventory_update_pricing" on public.inventory_products;
create policy "inventory_update_pricing"
  on public.inventory_products for update
  using (public.can_manage_inventory_prices())
  with check (public.can_manage_inventory_prices());

drop policy if exists "inventory_delete_owner" on public.inventory_products;
create policy "inventory_delete_owner"
  on public.inventory_products for delete
  using (public.is_owner());

drop policy if exists "stock_movements_staff" on public.stock_movements;
drop policy if exists "stock_movements_select" on public.stock_movements;
create policy "stock_movements_select"
  on public.stock_movements for select
  using (public.can_move_inventory() or public.can_manage_inventory_prices());

-- Inserção em stock_movements feita exclusivamente via RPC move_inventory_stock (ou owner)
drop policy if exists "stock_movements_insert_owner" on public.stock_movements;
create policy "stock_movements_insert_owner"
  on public.stock_movements for insert
  with check (public.is_owner());

-- SECURITY AUDIT LOG (somente leitura pelo proprietário)
drop policy if exists "audit_select_owner" on public.security_audit_log;
create policy "audit_select_owner"
  on public.security_audit_log for select
  using (public.is_owner());

-- SERVICES, BARBERS, COUPONS, LOYALTY (mantém owner estrito + staff com permissão explícita se desejado)
drop policy if exists "services_write_owner" on public.services;
create policy "services_write_owner"
  on public.services for all
  using (public.is_owner() or (public.current_user_role() = 'staff' and public.has_permission('managePrices')))
  with check (public.is_owner() or (public.current_user_role() = 'staff' and public.has_permission('managePrices')));

drop policy if exists "coupons_write_owner" on public.coupons;
create policy "coupons_write_owner"
  on public.coupons for all
  using (public.is_owner() or (public.current_user_role() = 'staff' and public.has_permission('managePrices')))
  with check (public.is_owner() or (public.current_user_role() = 'staff' and public.has_permission('managePrices')));

drop policy if exists "rewards_write_owner" on public.loyalty_rewards;
create policy "rewards_write_owner"
  on public.loyalty_rewards for all
  using (public.is_owner() or (public.current_user_role() = 'staff' and public.has_permission('loyalty') and public.has_permission('managePrices')))
  with check (public.is_owner() or (public.current_user_role() = 'staff' and public.has_permission('loyalty') and public.has_permission('managePrices')));

-- -----------------------------------------------------------------------------
-- 8. Funções RPC Atômicas e Seguras (queries parametrizadas, sem SQL dinâmico)
-- -----------------------------------------------------------------------------

-- 8.1 Solicitar agendamento (calcula preço, cupom, barbeiro e valida conflitos)
create or replace function public.create_appointment_request(
  p_service_id text,
  p_barber_id text,
  p_date date,
  p_time text,
  p_coupon_code text default null,
  p_notes text default null
)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_service public.services%rowtype;
  v_barber public.barbers%rowtype;
  v_coupon public.coupons%rowtype;
  v_settings public.business_settings%rowtype;
  v_weekday integer;
  v_start_min integer;
  v_end_min integer;
  v_lunch_start integer;
  v_lunch_end integer;
  v_discount numeric(10,2) := 0;
  v_applied_code text := null;
  v_final numeric(10,2);
  v_id text;
  v_row public.appointments%rowtype;
begin
  if v_uid is null then
    raise exception 'Autenticação obrigatória.' using errcode = '42501';
  end if;

  select * into v_profile
    from public.profiles
   where id = v_uid and active = true and archived = false;
  if not found or v_profile.role <> 'client' then
    raise exception 'Apenas clientes ativos podem solicitar agendamentos por este fluxo.'
      using errcode = '42501';
  end if;

  v_start_min := public.time_hhmm_to_minutes(p_time);
  if p_date < current_date then
    raise exception 'Não é possível agendar em datas passadas.' using errcode = '22023';
  end if;

  select * into v_service
    from public.services
   where id = p_service_id and active = true;
  if not found then
    raise exception 'Serviço indisponível.' using errcode = '22023';
  end if;

  v_end_min := v_start_min + v_service.duration_minutes;
  v_weekday := extract(dow from p_date)::integer;

  select * into v_settings from public.business_settings where id = 1;
  if found then
    if v_weekday = any(v_settings.closed_weekdays) or p_date = any(v_settings.holidays) then
      raise exception 'A barbearia está fechada nesta data.' using errcode = '22023';
    end if;
    if v_start_min < public.time_hhmm_to_minutes(v_settings.open_time)
       or v_end_min > public.time_hhmm_to_minutes(v_settings.close_time) then
      raise exception 'Horário fora do expediente da barbearia.' using errcode = '22023';
    end if;
    v_lunch_start := public.time_hhmm_to_minutes(v_settings.lunch_start);
    v_lunch_end := public.time_hhmm_to_minutes(v_settings.lunch_end);
    if v_start_min < v_lunch_end and v_end_min > v_lunch_start then
      raise exception 'Horário em intervalo de almoço.' using errcode = '22023';
    end if;
  end if;

  -- Seleciona barbeiro específico ou primeiro disponível com lock transacional
  if p_barber_id = 'any' then
    select b.* into v_barber
      from public.barbers b
     where b.active = true
       and not (v_weekday = any(b.days_off))
       and not (p_date = any(b.vacation_dates))
       and v_start_min >= public.time_hhmm_to_minutes(b.work_start)
       and v_end_min <= public.time_hhmm_to_minutes(b.work_end)
       and not exists (
         select 1 from public.appointments a
          where a.assigned_barber_id = b.id
            and a.appointment_date = p_date
            and a.status in ('Pendente', 'Aguardando cliente', 'Confirmado')
            and v_start_min < (public.time_hhmm_to_minutes(a.appointment_time) + a.duration_minutes)
            and v_end_min > public.time_hhmm_to_minutes(a.appointment_time)
       )
     order by b.id
     limit 1;
  else
    select b.* into v_barber
      from public.barbers b
     where b.id = p_barber_id and b.active = true;
  end if;

  if not found then
    raise exception 'Nenhum profissional disponível neste horário.' using errcode = '23P01';
  end if;

  -- Trava por barbeiro + data impede corrida entre dois clientes simultâneos
  perform pg_advisory_xact_lock(
    hashtextextended(v_barber.id || '|' || p_date::text, 0)
  );

  if v_weekday = any(v_barber.days_off)
     or p_date = any(v_barber.vacation_dates)
     or v_start_min < public.time_hhmm_to_minutes(v_barber.work_start)
     or v_end_min > public.time_hhmm_to_minutes(v_barber.work_end) then
    raise exception 'Profissional indisponível neste dia ou horário.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.appointments a
     where a.assigned_barber_id = v_barber.id
       and a.appointment_date = p_date
       and a.status in ('Pendente', 'Aguardando cliente', 'Confirmado')
       and v_start_min < (public.time_hhmm_to_minutes(a.appointment_time) + a.duration_minutes)
       and v_end_min > public.time_hhmm_to_minutes(a.appointment_time)
  ) then
    raise exception 'Horário recém-reservado por outro cliente. Escolha outro horário.'
      using errcode = '23P01';
  end if;

  -- Validação de cupom no servidor
  if p_coupon_code is not null and trim(p_coupon_code) <> '' then
    select * into v_coupon
      from public.coupons
     where upper(code) = upper(trim(p_coupon_code))
       and active = true
       and expires_at >= current_date;
    if not found then
      raise exception 'Cupom inválido ou expirado.' using errcode = '22023';
    end if;
    if v_service.price < v_coupon.min_spend then
      raise exception 'Este cupom exige gasto mínimo de R$ %.', v_coupon.min_spend
        using errcode = '22023';
    end if;
    v_applied_code := upper(v_coupon.code);
    if v_coupon.discount_type = 'percent' then
      v_discount := round((v_service.price * v_coupon.discount_value) / 100.0, 2);
    else
      v_discount := least(v_service.price, v_coupon.discount_value);
    end if;
  end if;

  v_final := greatest(0, round(v_service.price - v_discount, 2));
  v_id := 'apt-' || replace(gen_random_uuid()::text, '-', '');

  perform set_config('rogers.internal_rpc', 'on', true);

  insert into public.appointments (
    id, client_id, client_name, service_id, service_name,
    barber_id, barber_name, assigned_barber_id,
    appointment_date, appointment_time, duration_minutes,
    original_price, discount_amount, coupon_code, final_price,
    status, notes
  ) values (
    v_id, v_uid, coalesce(nullif(v_profile.full_name, ''), v_profile.email),
    v_service.id, v_service.name,
    p_barber_id,
    case when p_barber_id = 'any' then v_barber.name || ' (Auto)' else v_barber.name end,
    v_barber.id,
    p_date, p_time, v_service.duration_minutes,
    v_service.price, v_discount, v_applied_code, v_final,
    'Pendente', nullif(left(trim(coalesce(p_notes, '')), 500), '')
  ) returning * into v_row;

  -- Notificação privada ao cliente + aviso operacional à equipe
  insert into public.notifications (id, recipient_id, audience, title, body, kind)
  values
    (
      'ntf-' || replace(gen_random_uuid()::text, '-', ''),
      v_uid, 'client',
      'Solicitação recebida',
      'Seu pedido de ' || v_service.name || ' em ' || to_char(p_date, 'DD/MM/YYYY') || ' às ' || p_time || ' aguarda aprovação.',
      'agendamento'
    ),
    (
      'ntf-' || replace(gen_random_uuid()::text, '-', ''),
      null, 'admin',
      'Nova solicitação de agendamento',
      v_row.client_name || ' solicitou ' || v_service.name || ' em ' || to_char(p_date, 'DD/MM/YYYY') || ' às ' || p_time || ' (' || v_barber.name || ').',
      'agendamento'
    );

  return v_row;
end;
$$;

-- 8.2 Cliente responde a horário alternativo sugerido pela barbearia
create or replace function public.respond_appointment_proposal(
  p_appointment_id text,
  p_accept boolean
)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.appointments%rowtype;
begin
  if v_uid is null then
    raise exception 'Autenticação obrigatória.' using errcode = '42501';
  end if;

  select * into v_row
    from public.appointments
   where id = p_appointment_id
     for update;

  if not found or v_row.client_id <> v_uid then
    raise exception 'Agendamento não encontrado.' using errcode = '42501';
  end if;

  if v_row.status <> 'Aguardando cliente' then
    raise exception 'Não há proposta pendente para este agendamento.' using errcode = '22023';
  end if;

  perform set_config('rogers.internal_rpc', 'on', true);

  if p_accept and v_row.proposed_date is not null and v_row.proposed_time is not null then
    update public.appointments
       set appointment_date = v_row.proposed_date,
           appointment_time = v_row.proposed_time,
           proposed_date = null,
           proposed_time = null,
           status = 'Confirmado',
           updated_at = now()
     where id = p_appointment_id
     returning * into v_row;
  else
    update public.appointments
       set status = 'Cancelado',
           updated_at = now()
     where id = p_appointment_id
     returning * into v_row;
  end if;

  return v_row;
end;
$$;

-- 8.3 Concluir atendimento de forma atômica (status + financeiro + pontos)
create or replace function public.complete_appointment(
  p_appointment_id text,
  p_payment_method text
)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role := public.current_user_role();
  v_row public.appointments%rowtype;
  v_points_per_real numeric(10,2) := 1;
  v_earned integer;
begin
  if v_uid is null or v_role is null then
    raise exception 'Autenticação obrigatória.' using errcode = '42501';
  end if;

  if p_payment_method not in ('PIX', 'Cartão Crédito', 'Cartão Débito', 'Dinheiro', 'Pontos Clube') then
    raise exception 'Forma de pagamento inválida.' using errcode = '22023';
  end if;

  select * into v_row
    from public.appointments
   where id = p_appointment_id
     for update;

  if not found then
    raise exception 'Agendamento não encontrado.' using errcode = '22023';
  end if;

  if v_role = 'client' then
    raise exception 'Clientes não podem concluir agendamentos.' using errcode = '42501';
  end if;

  if v_role = 'barber' and (
    v_row.assigned_barber_id is distinct from public.current_barber_id()
    or not public.has_permission('approveAppointments')
  ) then
    raise exception 'Sem permissão para concluir este atendimento.' using errcode = '42501';
  end if;

  if v_role = 'staff' and not public.has_permission('approveAppointments') then
    raise exception 'Sem permissão para concluir atendimentos.' using errcode = '42501';
  end if;

  if v_row.status <> 'Confirmado' then
    raise exception 'Apenas atendimentos confirmados podem ser concluídos.' using errcode = '22023';
  end if;

  select coalesce(points_per_real, 1) into v_points_per_real
    from public.business_settings where id = 1;
  v_earned := greatest(0, round(v_row.final_price * coalesce(v_points_per_real, 1))::integer);

  perform set_config('rogers.internal_rpc', 'on', true);

  update public.appointments
     set status = 'Concluído',
         payment_method = p_payment_method,
         updated_at = now()
   where id = p_appointment_id
   returning * into v_row;

  if v_row.final_price > 0 then
    insert into public.finance_entries (
      id, entry_type, category, description, amount, payment_method,
      entry_date, appointment_id, client_name, created_by
    ) values (
      'fin-' || replace(gen_random_uuid()::text, '-', ''),
      'receita',
      'Atendimentos',
      v_row.service_name || ' · ' || v_row.client_name,
      v_row.final_price,
      p_payment_method,
      v_row.appointment_date,
      v_row.id,
      v_row.client_name,
      v_uid
    )
    on conflict (appointment_id) where appointment_id is not null do nothing;
  end if;

  update public.profiles
     set loyalty_points = loyalty_points + v_earned,
         updated_at = now()
   where id = v_row.client_id;

  insert into public.notifications (id, recipient_id, audience, title, body, kind)
  values (
    'ntf-' || replace(gen_random_uuid()::text, '-', ''),
    v_row.client_id,
    'client',
    'Atendimento concluído!',
    'Comprovante de R$ ' || trim(to_char(v_row.final_price, '999990.00')) || ' via ' || p_payment_method || ' disponível. +' || v_earned || ' pontos creditados.',
    'fidelidade'
  );

  perform public.write_security_audit(
    'appointment_completed',
    'appointments',
    v_row.id,
    jsonb_build_object('amount', v_row.final_price, 'method', p_payment_method, 'points', v_earned)
  );

  return v_row;
end;
$$;

-- 8.4 Resgate ATÔMICO de pontos de fidelidade (com idempotência e lock de saldo)
create or replace function public.redeem_loyalty_reward(
  p_reward_id text,
  p_idempotency_key text default null
)
returns public.redeemed_rewards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_reward public.loyalty_rewards%rowtype;
  v_existing public.redeemed_rewards%rowtype;
  v_clean_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_code text;
  v_redeemed public.redeemed_rewards%rowtype;
begin
  if v_uid is null then
    raise exception 'Autenticação obrigatória.' using errcode = '42501';
  end if;

  -- Lock no perfil impede corrida com 2 resgates simultâneos
  select * into v_profile
    from public.profiles
   where id = v_uid and active = true and archived = false
     for update;

  if not found then
    raise exception 'Perfil não encontrado ou inativo.' using errcode = '42501';
  end if;

  -- Proteção contra clique duplo / repetição de requisição
  if v_clean_key is not null then
    select * into v_existing
      from public.redeemed_rewards
     where client_id = v_uid
       and idempotency_key = v_clean_key;
    if found then
      return v_existing;
    end if;
  end if;

  select * into v_reward
    from public.loyalty_rewards
   where id = p_reward_id and active = true;

  if not found then
    raise exception 'Benefício indisponível para resgate.' using errcode = '22023';
  end if;

  if v_profile.loyalty_points < v_reward.points_cost then
    raise exception 'Pontos insuficientes para este resgate.' using errcode = '22023';
  end if;

  perform set_config('rogers.internal_rpc', 'on', true);

  update public.profiles
     set loyalty_points = loyalty_points - v_reward.points_cost,
         updated_at = now()
   where id = v_uid
     and loyalty_points >= v_reward.points_cost;

  if not found then
    raise exception 'Saldo insuficiente.' using errcode = '22023';
  end if;

  v_code := 'RB-' || upper(encode(gen_random_bytes(5), 'hex'));

  insert into public.redeemed_rewards (
    id, client_id, title, points_cost, code, idempotency_key
  ) values (
    'rdm-' || replace(gen_random_uuid()::text, '-', ''),
    v_uid,
    v_reward.title,
    v_reward.points_cost,
    v_code,
    v_clean_key
  ) returning * into v_redeemed;

  insert into public.notifications (id, recipient_id, audience, title, body, kind)
  values (
    'ntf-' || replace(gen_random_uuid()::text, '-', ''),
    v_uid,
    'client',
    'Benefício resgatado!',
    'Apresente o código ' || v_code || ' na barbearia para usar "' || v_reward.title || '".',
    'fidelidade'
  );

  return v_redeemed;
end;
$$;

-- 8.5 Notificações: marcar apenas as próprias notificações como lidas
create or replace function public.mark_my_notification_read(p_notification_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role := public.current_user_role();
  v_notif public.notifications%rowtype;
begin
  if v_uid is null or v_role is null then
    raise exception 'Autenticação obrigatória.' using errcode = '42501';
  end if;

  select * into v_notif from public.notifications where id = p_notification_id;
  if not found then
    return false;
  end if;

  if v_notif.recipient_id = v_uid then
    update public.notifications set is_read = true where id = p_notification_id;
    return true;
  end if;

  -- Avisos globais: registra leitura individual por usuário
  if v_notif.recipient_id is null and (
    (v_notif.audience in ('client', 'both') and v_role = 'client')
    or (v_notif.audience in ('admin', 'both') and v_role in ('owner', 'barber', 'staff'))
  ) then
    insert into public.notification_reads (notification_id, user_id)
    values (p_notification_id, v_uid)
    on conflict (notification_id, user_id) do nothing;
    return true;
  end if;

  raise exception 'Acesso negado à notificação de outro usuário.' using errcode = '42501';
end;
$$;

-- 8.6 Estoque: consulta com ocultação real de cost_price para não-autorizados
create or replace function public.get_inventory_products()
returns table (
  id text,
  name text,
  sku text,
  category text,
  quantity integer,
  min_stock integer,
  cost_price numeric(10,2),
  sale_price numeric(10,2),
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_can_see_cost boolean;
begin
  if not (public.can_move_inventory() or public.can_manage_inventory_prices()) then
    raise exception 'Sem permissão para consultar o estoque.' using errcode = '42501';
  end if;

  v_can_see_cost := public.is_owner() or (
    public.current_user_role() = 'staff'
    and (
      public.has_permission('viewInventoryCosts')
      or public.has_permission('editInventoryPrices')
      or public.has_permission('finance')
    )
  );

  return query
  select
    p.id, p.name, p.sku, p.category, p.quantity, p.min_stock,
    case when v_can_see_cost then p.cost_price else null end,
    p.sale_price,
    p.updated_at
  from public.inventory_products p
  order by p.name;
end;
$$;

-- 8.7 Estoque: movimentação atômica (entrada/saída) sem alterar preços/custos
create or replace function public.move_inventory_stock(
  p_product_id text,
  p_movement_type text,
  p_quantity integer,
  p_reason text default ''
)
returns public.stock_movements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_prod public.inventory_products%rowtype;
  v_new_qty integer;
  v_mov public.stock_movements%rowtype;
begin
  if v_uid is null or not public.can_move_inventory() then
    raise exception 'Sem permissão para movimentar estoque.' using errcode = '42501';
  end if;

  if p_movement_type not in ('entrada', 'saida') then
    raise exception 'Tipo de movimentação inválido.' using errcode = '22023';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Informe uma quantidade maior que zero.' using errcode = '22023';
  end if;

  select * into v_profile from public.profiles where id = v_uid;

  select * into v_prod
    from public.inventory_products
   where id = p_product_id
     for update;

  if not found then
    raise exception 'Produto não encontrado.' using errcode = '22023';
  end if;

  if p_movement_type = 'saida' then
    if v_prod.quantity < p_quantity then
      raise exception 'Quantidade insuficiente em estoque.' using errcode = '22023';
    end if;
    v_new_qty := v_prod.quantity - p_quantity;
  else
    v_new_qty := v_prod.quantity + p_quantity;
  end if;

  perform set_config('rogers.internal_rpc', 'on', true);

  update public.inventory_products
     set quantity = v_new_qty,
         updated_at = now()
   where id = p_product_id;

  insert into public.stock_movements (
    id, product_id, product_name, movement_type, quantity, reason, operator_id, operator_name
  ) values (
    'mov-' || replace(gen_random_uuid()::text, '-', ''),
    v_prod.id,
    v_prod.name,
    p_movement_type,
    p_quantity,
    coalesce(nullif(left(trim(p_reason), 240), ''), case when p_movement_type = 'entrada' then 'Entrada manual' else 'Saída manual' end),
    v_uid,
    coalesce(nullif(v_profile.full_name, ''), v_profile.email)
  ) returning * into v_mov;

  return v_mov;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Permissões explícitas de execução (princípio do menor privilégio)
-- -----------------------------------------------------------------------------
revoke all on function public.current_user_role() from public, anon;
revoke all on function public.is_owner() from public, anon;
revoke all on function public.current_barber_id() from public, anon;
revoke all on function public.has_permission(text) from public, anon;
revoke all on function public.can_manage_inventory_prices() from public, anon;
revoke all on function public.can_move_inventory() from public, anon;
revoke all on function public.write_security_audit(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.protect_profile_privileges() from public, anon, authenticated;
revoke all on function public.protect_last_active_owner() from public, anon, authenticated;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.enforce_appointment_workflow() from public, anon, authenticated;
revoke all on function public.protect_notification_update() from public, anon, authenticated;
revoke all on function public.protect_inventory_financials() from public, anon, authenticated;
revoke all on function public.create_appointment_request(text, text, date, text, text, text) from public, anon;
revoke all on function public.respond_appointment_proposal(text, boolean) from public, anon;
revoke all on function public.complete_appointment(text, text) from public, anon;
revoke all on function public.redeem_loyalty_reward(text, text) from public, anon;
revoke all on function public.mark_my_notification_read(text) from public, anon;
revoke all on function public.get_inventory_products() from public, anon;
revoke all on function public.move_inventory_stock(text, text, integer, text) from public, anon;

grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.current_barber_id() to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.can_manage_inventory_prices() to authenticated;
grant execute on function public.can_move_inventory() to authenticated;
grant execute on function public.create_appointment_request(text, text, date, text, text, text) to authenticated;
grant execute on function public.respond_appointment_proposal(text, boolean) to authenticated;
grant execute on function public.complete_appointment(text, text) to authenticated;
grant execute on function public.redeem_loyalty_reward(text, text) to authenticated;
grant execute on function public.mark_my_notification_read(text) to authenticated;
grant execute on function public.get_inventory_products() to authenticated;
grant execute on function public.move_inventory_stock(text, text, integer, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 10. PROCEDIMENTO SEGURO PARA PROMOVER O PRIMEIRO PROPRIETÁRIO (inalterado)
-- -----------------------------------------------------------------------------
-- Execute manualmente UMA VEZ no SQL Editor do Supabase APÓS criar a conta
-- em Authentication -> Users:
--
--   update public.profiles
--      set role = 'owner',
--          active = true,
--          archived = false,
--          permissions = jsonb_build_object(
--            'dashboard', true, 'agenda', true, 'clients', true,
--            'services', true, 'team', true, 'hours', true,
--            'inventory', true, 'moveInventory', true,
--            'viewInventoryCosts', true, 'editInventoryPrices', true,
--            'finance', true, 'loyalty', true, 'settings', true,
--            'approveAppointments', true, 'managePrices', true
--          )
--    where email = 'roger.cps82@gmail.com';
--
-- Nunca permita alteração de role pelo cliente ou cadastro público.
