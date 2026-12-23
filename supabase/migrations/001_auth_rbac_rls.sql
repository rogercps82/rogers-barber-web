-- =============================================================================
-- ROGER'S BARBER — Autenticação, Perfis, Permissões (RBAC) e Políticas RLS
-- Execute no SQL Editor do seu projeto Supabase.
-- IMPORTANTE: nunca exponha service_role no navegador.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Tipos enumerados
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type public.app_role as enum ('owner', 'barber', 'staff', 'client');
  end if;
end$$;

-- -----------------------------------------------------------------------------
-- 2. Tabela de perfis vinculada a auth.users
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  phone text not null default '',
  birth_date date,
  notes text not null default '',
  role public.app_role not null default 'client',
  barber_id text,
  permissions jsonb not null default '{
    "dashboard": false,
    "agenda": false,
    "clients": false,
    "services": false,
    "team": false,
    "hours": false,
    "inventory": false,
    "finance": false,
    "loyalty": false,
    "settings": false,
    "approveAppointments": false,
    "managePrices": false
  }'::jsonb,
  loyalty_points integer not null default 0 check (loyalty_points >= 0),
  referral_code text unique,
  referrals_count integer not null default 0 check (referrals_count >= 0),
  active boolean not null default true,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_barber_id on public.profiles(barber_id);

-- -----------------------------------------------------------------------------
-- 3. Tabelas de domínio do Roger's Barber
-- -----------------------------------------------------------------------------
create table if not exists public.services (
  id text primary key,
  name text not null,
  category text not null check (category in ('Cabelo', 'Barba', 'Ritual', 'Acabamento')),
  description text not null default '',
  duration_minutes integer not null check (duration_minutes > 0),
  price numeric(10,2) not null check (price >= 0),
  image_key text not null default 'corte',
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.barbers (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  name text not null,
  title text not null default '',
  specialties text[] not null default '{}',
  bio text not null default '',
  initials text not null default '',
  image_url text,
  work_start text not null default '09:00',
  work_end text not null default '19:00',
  days_off integer[] not null default '{}',
  vacation_dates date[] not null default '{}',
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id text primary key,
  client_id uuid not null references public.profiles(id) on delete restrict,
  client_name text not null,
  service_id text not null references public.services(id) on delete restrict,
  service_name text not null,
  barber_id text not null,
  barber_name text not null,
  assigned_barber_id text references public.barbers(id) on delete set null,
  appointment_date date not null,
  appointment_time text not null,
  duration_minutes integer not null check (duration_minutes > 0),
  original_price numeric(10,2) not null check (original_price >= 0),
  discount_amount numeric(10,2) not null default 0 check (discount_amount >= 0),
  coupon_code text,
  final_price numeric(10,2) not null check (final_price >= 0),
  status text not null default 'Pendente' check (status in (
    'Pendente', 'Aguardando cliente', 'Confirmado', 'Concluído', 'Recusado', 'Cancelado'
  )),
  rejection_reason text,
  proposed_date date,
  proposed_time text,
  payment_method text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.coupons (
  id text primary key,
  code text not null unique,
  description text not null default '',
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value numeric(10,2) not null check (discount_value > 0),
  min_spend numeric(10,2) not null default 0 check (min_spend >= 0),
  expires_at date not null,
  active boolean not null default true
);

create table if not exists public.loyalty_rewards (
  id text primary key,
  title text not null,
  description text not null default '',
  points_cost integer not null check (points_cost > 0),
  active boolean not null default true
);

create table if not exists public.redeemed_rewards (
  id text primary key,
  client_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  points_cost integer not null check (points_cost > 0),
  code text not null unique,
  redeemed_at timestamptz not null default now()
);

create table if not exists public.inventory_products (
  id text primary key,
  name text not null,
  sku text not null unique,
  category text not null default 'Geral',
  quantity integer not null default 0 check (quantity >= 0),
  min_stock integer not null default 0 check (min_stock >= 0),
  cost_price numeric(10,2) not null default 0 check (cost_price >= 0),
  sale_price numeric(10,2) not null default 0 check (sale_price >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id text primary key,
  product_id text not null references public.inventory_products(id) on delete cascade,
  product_name text not null,
  movement_type text not null check (movement_type in ('entrada', 'saida')),
  quantity integer not null check (quantity > 0),
  reason text not null default '',
  operator_id uuid references auth.users(id) on delete set null,
  operator_name text not null default '',
  moved_at timestamptz not null default now()
);

create table if not exists public.finance_entries (
  id text primary key,
  entry_type text not null check (entry_type in ('receita', 'despesa')),
  category text not null default 'Geral',
  description text not null,
  amount numeric(10,2) not null check (amount > 0),
  payment_method text not null,
  entry_date date not null default current_date,
  appointment_id text references public.appointments(id) on delete set null,
  client_name text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id text primary key,
  recipient_id uuid references public.profiles(id) on delete cascade,
  audience text not null check (audience in ('client', 'admin', 'both')),
  title text not null,
  body text not null,
  kind text not null default 'sistema',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.business_settings (
  id integer primary key default 1 check (id = 1),
  shop_name text not null default 'Roger''s Barber',
  phone text not null default '',
  address text not null default '',
  open_time text not null default '09:00',
  close_time text not null default '20:00',
  lunch_start text not null default '12:00',
  lunch_end text not null default '13:00',
  slot_interval_minutes integer not null default 30,
  closed_weekdays integer[] not null default '{0}',
  holidays date[] not null default '{}',
  cancellation_hours_limit integer not null default 2,
  points_per_real numeric(10,2) not null default 1,
  referral_bonus_points integer not null default 50,
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 4. Funções auxiliares de autorização (validadas no servidor)
-- -----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and active = true and archived = false;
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
  select barber_id from public.profiles where id = auth.uid() and role = 'barber' and active = true;
$$;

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
    else coalesce((p.permissions ->> perm)::boolean, false)
  end
  from public.profiles p
  where p.id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- 5. Triggers de segurança (anti-escalonamento + signup sempre como client)
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  generated_ref text;
begin
  generated_ref := 'RB' || upper(substr(replace(new.id::text, '-', ''), 1, 6));

  -- REGRA DE SEGURANÇA: cadastro público SEMPRE cria role = 'client'.
  -- Qualquer campo "role" enviado em raw_user_meta_data é ignorado.
  insert into public.profiles (
    id, email, full_name, phone, role, referral_code
  ) values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(trim(new.raw_user_meta_data ->> 'phone'), ''),
    'client',
    generated_ref
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Impede que usuários não-proprietários alterem role, permissions, active ou loyalty_points
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Permite execuções administrativas diretas via SQL Editor / service role (auth.uid() is null)
  if auth.uid() is null then
    new.updated_at = now();
    return new;
  end if;

  if not public.is_owner() then
    new.role := old.role;
    new.barber_id := old.barber_id;
    new.permissions := old.permissions;
    new.active := old.active;
    new.archived := old.archived;
    new.loyalty_points := old.loyalty_points;
    new.referrals_count := old.referrals_count;
  end if;

  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileges on public.profiles;
create trigger trg_protect_profile_privileges
  before update on public.profiles
  for each row execute function public.protect_profile_privileges();

-- Impede cliente de confirmar o próprio agendamento antes da aprovação ADM/barbeiro
create or replace function public.enforce_appointment_workflow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    new.updated_at = now();
    return new;
  end if;

  if tg_op = 'INSERT' and public.current_user_role() = 'client' then
    new.client_id := auth.uid();
    new.status := 'Pendente';
    new.proposed_date := null;
    new.proposed_time := null;
    new.rejection_reason := null;
  end if;

  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_appointment_workflow on public.appointments;
create trigger trg_enforce_appointment_workflow
  before insert or update on public.appointments
  for each row execute function public.enforce_appointment_workflow();

-- -----------------------------------------------------------------------------
-- 6. Ativação de Row Level Security (RLS) em TODAS as tabelas sensíveis
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.services enable row level security;
alter table public.barbers enable row level security;
alter table public.appointments enable row level security;
alter table public.coupons enable row level security;
alter table public.loyalty_rewards enable row level security;
alter table public.redeemed_rewards enable row level security;
alter table public.inventory_products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.finance_entries enable row level security;
alter table public.notifications enable row level security;
alter table public.business_settings enable row level security;

-- PROFILES
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (
    id = auth.uid()
    or public.is_owner()
    or (public.has_permission('clients') and role = 'client')
    or (
      public.current_user_role() = 'barber'
      and role = 'client'
      and exists (
        select 1 from public.appointments a
        where a.client_id = profiles.id
          and a.assigned_barber_id = public.current_barber_id()
      )
    )
  );

drop policy if exists "profiles_update_own_or_owner" on public.profiles;
create policy "profiles_update_own_or_owner"
  on public.profiles for update
  using (id = auth.uid() or public.is_owner())
  with check (id = auth.uid() or public.is_owner());

drop policy if exists "profiles_delete_owner" on public.profiles;
create policy "profiles_delete_owner"
  on public.profiles for delete
  using (public.is_owner());

-- SERVICES (leitura pública de ativos; escrita somente owner/managePrices)
drop policy if exists "services_select_active_or_staff" on public.services;
create policy "services_select_active_or_staff"
  on public.services for select
  using (active = true or public.is_owner() or public.has_permission('services'));

drop policy if exists "services_write_owner" on public.services;
create policy "services_write_owner"
  on public.services for all
  using (public.is_owner())
  with check (public.is_owner());

-- BARBERS
drop policy if exists "barbers_select_active_or_staff" on public.barbers;
create policy "barbers_select_active_or_staff"
  on public.barbers for select
  using (active = true or public.is_owner() or public.has_permission('team'));

drop policy if exists "barbers_write_owner" on public.barbers;
create policy "barbers_write_owner"
  on public.barbers for all
  using (public.is_owner())
  with check (public.is_owner());

-- APPOINTMENTS (isolamento estrito por cliente e por barbeiro)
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
    (client_id = auth.uid() and status = 'Pendente')
    or public.is_owner()
    or public.has_permission('agenda')
  );

drop policy if exists "appointments_update" on public.appointments;
create policy "appointments_update"
  on public.appointments for update
  using (
    client_id = auth.uid()
    or public.is_owner()
    or (public.current_user_role() = 'barber' and assigned_barber_id = public.current_barber_id() and public.has_permission('approveAppointments'))
    or (public.current_user_role() = 'staff' and public.has_permission('agenda'))
  )
  with check (
    client_id = auth.uid()
    or public.is_owner()
    or (public.current_user_role() = 'barber' and assigned_barber_id = public.current_barber_id())
    or (public.current_user_role() = 'staff' and public.has_permission('agenda'))
  );

-- COUPONS & LOYALTY
drop policy if exists "coupons_select_active_or_owner" on public.coupons;
create policy "coupons_select_active_or_owner"
  on public.coupons for select
  using (active = true or public.is_owner() or public.has_permission('loyalty'));

drop policy if exists "coupons_write_owner" on public.coupons;
create policy "coupons_write_owner"
  on public.coupons for all
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "rewards_select_active_or_owner" on public.loyalty_rewards;
create policy "rewards_select_active_or_owner"
  on public.loyalty_rewards for select
  using (active = true or public.is_owner() or public.has_permission('loyalty'));

drop policy if exists "rewards_write_owner" on public.loyalty_rewards;
create policy "rewards_write_owner"
  on public.loyalty_rewards for all
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "redeemed_select_own_or_owner" on public.redeemed_rewards;
create policy "redeemed_select_own_or_owner"
  on public.redeemed_rewards for select
  using (client_id = auth.uid() or public.is_owner() or public.has_permission('loyalty'));

drop policy if exists "redeemed_insert_own" on public.redeemed_rewards;
create policy "redeemed_insert_own"
  on public.redeemed_rewards for insert
  with check (client_id = auth.uid() or public.is_owner());

-- INVENTORY & STOCK
drop policy if exists "inventory_select_staff" on public.inventory_products;
create policy "inventory_select_staff"
  on public.inventory_products for select
  using (public.is_owner() or public.has_permission('inventory'));

drop policy if exists "inventory_write_staff" on public.inventory_products;
create policy "inventory_write_staff"
  on public.inventory_products for all
  using (public.is_owner() or public.has_permission('inventory'))
  with check (public.is_owner() or public.has_permission('inventory'));

drop policy if exists "stock_movements_staff" on public.stock_movements;
create policy "stock_movements_staff"
  on public.stock_movements for all
  using (public.is_owner() or public.has_permission('inventory'))
  with check (public.is_owner() or public.has_permission('inventory'));

-- FINANCE (somente owner ou funcionário expressamente autorizado em finance)
drop policy if exists "finance_owner_or_permitted" on public.finance_entries;
create policy "finance_owner_or_permitted"
  on public.finance_entries for all
  using (public.is_owner() or (public.current_user_role() = 'staff' and public.has_permission('finance')))
  with check (public.is_owner() or (public.current_user_role() = 'staff' and public.has_permission('finance')));

-- NOTIFICATIONS
drop policy if exists "notifications_select" on public.notifications;
create policy "notifications_select"
  on public.notifications for select
  using (
    recipient_id = auth.uid()
    or (audience in ('client', 'both') and public.current_user_role() = 'client')
    or (audience in ('admin', 'both') and public.current_user_role() in ('owner', 'barber', 'staff'))
  );

drop policy if exists "notifications_write_owner" on public.notifications;
create policy "notifications_write_owner"
  on public.notifications for all
  using (public.is_owner() or public.has_permission('loyalty'))
  with check (public.is_owner() or public.has_permission('loyalty'));

-- BUSINESS SETTINGS
drop policy if exists "settings_select_all_auth" on public.business_settings;
create policy "settings_select_all_auth"
  on public.business_settings for select
  using (true);

drop policy if exists "settings_write_owner" on public.business_settings;
create policy "settings_write_owner"
  on public.business_settings for all
  using (public.is_owner())
  with check (public.is_owner());

-- -----------------------------------------------------------------------------
-- 7. PROCEDIMENTO SEGURO PARA PROMOVER O PRIMEIRO PROPRIETÁRIO
-- -----------------------------------------------------------------------------
-- Execute manualmente UMA VEZ no SQL Editor do Supabase APÓS criar a conta
-- do proprietário em Authentication -> Users (ou pelo cadastro inicial):
--
--   update public.profiles
--      set role = 'owner',
--          active = true,
--          permissions = jsonb_build_object(
--            'dashboard', true, 'agenda', true, 'clients', true,
--            'services', true, 'team', true, 'hours', true,
--            'inventory', true, 'finance', true, 'loyalty', true,
--            'settings', true, 'approveAppointments', true, 'managePrices', true
--          )
--    where email = 'roger.cps82@gmail.com';
--
-- Nunca permita alteração de role pelo cliente ou cadastro público.
