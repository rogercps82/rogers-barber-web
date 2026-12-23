-- =============================================================================
-- ROGER'S BARBER — Script de Testes de Segurança RLS e RPC (Staging)
-- Execute SOMENTE em ambiente de teste/staging após aplicar as migrações 001 e 002.
-- Usa BEGIN ... ROLLBACK ao final para NÃO deixar dados residuais nem apagar nada.
-- =============================================================================

begin;

-- Verifica que RLS está habilitado em EXATAMENTE todas as 14 tabelas sensíveis
do $$
declare
  v_missing text[];
  v_count integer;
begin
  select array_agg(tablename)
    into v_missing
    from pg_tables
   where schemaname = 'public'
     and tablename in (
       'profiles', 'services', 'barbers', 'appointments', 'coupons',
       'loyalty_rewards', 'redeemed_rewards', 'inventory_products',
       'stock_movements', 'finance_entries', 'notifications',
       'notification_reads', 'business_settings', 'security_audit_log'
     )
     and rowsecurity = false;

  if v_missing is not null then
    raise exception 'FALHA: tabelas sem RLS ativo: %', v_missing;
  end if;

  select count(*)
    into v_count
    from pg_tables
   where schemaname = 'public'
     and tablename in (
       'profiles', 'services', 'barbers', 'appointments', 'coupons',
       'loyalty_rewards', 'redeemed_rewards', 'inventory_products',
       'stock_movements', 'finance_entries', 'notifications',
       'notification_reads', 'business_settings', 'security_audit_log'
     );

  if v_count <> 14 then
    raise exception 'FALHA: esperado 14 tabelas com RLS, encontradas %', v_count;
  end if;

  raise notice 'OK: RLS ativo em todas as 14 tabelas.';
end $$;

-- Verifica privilégios de anon e authenticated em tabelas privadas e colunas
do $$
begin
  if has_table_privilege('anon', 'public.profiles', 'SELECT') then
    raise exception 'FALHA: role anon possui SELECT em public.profiles.';
  end if;
  if has_table_privilege('anon', 'public.appointments', 'SELECT') then
    raise exception 'FALHA: role anon possui SELECT em public.appointments.';
  end if;
  if has_table_privilege('anon', 'public.inventory_products', 'SELECT') then
    raise exception 'FALHA: role anon possui SELECT em public.inventory_products.';
  end if;

  if has_table_privilege('authenticated', 'public.inventory_products', 'SELECT') then
    raise exception 'FALHA: role authenticated possui SELECT no nível da tabela em inventory_products.';
  end if;

  if has_column_privilege('authenticated', 'public.inventory_products', 'cost_price', 'SELECT') then
    raise exception 'FALHA: role authenticated possui SELECT direto em inventory_products.cost_price.';
  end if;

  if not has_column_privilege('authenticated', 'public.inventory_products', 'sale_price', 'SELECT') then
    raise exception 'FALHA: role authenticated não possui SELECT em inventory_products.sale_price.';
  end if;

  raise notice 'OK: privilégios de tabela e colunas verificados com sucesso.';
end $$;

-- Verifica que inserção direta em redeemed_rewards está bloqueada
do $$
declare
  v_qual text;
begin
  select with_check
    into v_qual
    from pg_policies
   where schemaname = 'public'
     and tablename = 'redeemed_rewards'
     and policyname = 'redeemed_insert_blocked';

  if v_qual is distinct from 'false' then
    raise exception 'FALHA: política redeemed_insert_blocked não está configurada como WITH CHECK (false).';
  end if;
  raise notice 'OK: inserção direta em redeemed_rewards bloqueada.';
end $$;

-- Verifica que existe índice único contra reserva exatamente duplicada
do $$
begin
  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public'
       and indexname = 'idx_appointments_no_exact_slot_conflict'
  ) then
    raise exception 'FALHA: índice anti-conflito idx_appointments_no_exact_slot_conflict ausente.';
  end if;
  raise notice 'OK: índice anti-conflito presente.';
end $$;

-- Verifica que existe índice único de idempotência para resgates de fidelidade
do $$
begin
  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public'
       and indexname = 'idx_redeemed_rewards_idempotency'
  ) then
    raise exception 'FALHA: índice idx_redeemed_rewards_idempotency ausente.';
  end if;
  raise notice 'OK: índice de idempotência de resgate presente.';
end $$;

-- Verifica que o trigger de proteção do último proprietário ativo existe
do $$
begin
  if not exists (
    select 1 from pg_trigger
     where tgname = 'trg_protect_last_active_owner'
  ) then
    raise exception 'FALHA: trigger trg_protect_last_active_owner ausente.';
  end if;
  raise notice 'OK: proteção do último proprietário ativo instalada.';
end $$;

-- Verifica que todas as funções SECURITY DEFINER em public fixam search_path
do $$
declare
  v_insecure text[];
begin
  select array_agg(p.proname)
    into v_insecure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef = true
     and (
       p.proconfig is null
       or not exists (
         select 1 from unnest(p.proconfig) cfg where cfg like 'search_path=%'
       )
     );

  if v_insecure is not null then
    raise exception 'FALHA: funções SECURITY DEFINER sem search_path fixo: %', v_insecure;
  end if;
  raise notice 'OK: todas as funções SECURITY DEFINER possuem search_path fixo.';
end $$;

-- Teste de simulação de erro ao tentar desativar/rebaixar o último owner ativo
do $$
declare
  v_owner_id uuid;
  v_owner_count integer;
begin
  select count(*) into v_owner_count
    from public.profiles
   where role = 'owner' and active = true and archived = false;

  if v_owner_count = 1 then
    select id into v_owner_id
      from public.profiles
     where role = 'owner' and active = true and archived = false
     limit 1;

    begin
      update public.profiles set role = 'client' where id = v_owner_id;
      raise exception 'FALHA: permitiu rebaixar o último proprietário ativo!';
    exception
      when check_violation then
        raise notice 'OK: rebaixamento do último proprietário bloqueado corretamente.';
    end;
  else
    raise notice 'AVISO: % proprietário(s) ativo(s) encontrado(s) — teste do último proprietário ignorado nesta base.', v_owner_count;
  end if;
end $$;

rollback;
