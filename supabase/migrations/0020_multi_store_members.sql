-- =========================================================================================
-- 0020 — UM USUÁRIO EM VÁRIAS EMPRESAS (vínculos por empresa)      Aplicar DEPOIS da 0019.
--
-- Antes: cada login pertencia a UMA empresa (profiles.store_id). Agora o mesmo e-mail pode ser membro de várias
-- empresas, com um papel diferente em cada uma (ex.: admin na loja de roupas E admin na assistência).
--
--   • store_members (nova): um vínculo por (usuário, empresa) com papel e situação próprios.
--   • profiles continua existindo e passa a significar a EMPRESA PRINCIPAL do usuário. Os dois ficam sincronizados
--     por gatilho — por isso o aplicativo da loja de roupas, que ainda lê profiles, continua funcionando sem mudança.
--   • Qual empresa vale em cada requisição:
--       - o aplicativo envia o cabeçalho  x-store-slug  (e/ou x-store-host); o banco resolve a empresa e EXIGE
--         um vínculo ativo do usuário nela. Sem vínculo = sem acesso (não cai para outra empresa).
--         O cabeçalho só ESCOLHE entre empresas das quais o usuário já é membro; não concede nada.
--       - sem cabeçalho (aplicativo da loja atual, Realtime, SQL Editor): comportamento antigo = empresa principal.
--   • Quem é membro de qual empresa só muda pelo SQL Editor (funções platform_*). Ninguém altera isso pela API.
--
-- Gerenciar (SQL Editor):
--   select * from public.platform_list_members();                                  -- todos os vínculos
--   select public.platform_add_member('ligado-demo', 'eu@exemplo.com', 'admin');   -- dar acesso / mudar papel
--   select public.platform_remove_member('ligado-demo', 'eu@exemplo.com');         -- tirar acesso (desativa)
--   select public.platform_set_primary_store('eu@exemplo.com', 'minha-loja');      -- empresa principal
-- Rollback: supabase/rollback/0020_rollback.sql
-- =========================================================================================
begin;

-- 1) Tabela de vínculos ---------------------------------------------------------------------
create table if not exists public.store_members (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  store_id   uuid        not null references public.stores (id) on delete cascade,
  role       app_role    not null default 'staff',
  full_name  text        not null default 'Usuário' check (char_length(full_name) between 1 and 120),
  is_active  boolean     not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, store_id)
);
create index if not exists store_members_store_idx on public.store_members (store_id) where is_active;

drop trigger if exists trg_store_members_updated on public.store_members;
create trigger trg_store_members_updated before update on public.store_members
  for each row execute function public.set_updated_at();

-- Todos os usuários atuais viram membros da empresa em que já estão (mesmo papel, mesma situação). Nada é apagado.
insert into public.store_members (user_id, store_id, role, full_name, is_active)
select p.id, p.store_id, p.role, coalesce(nullif(trim(p.full_name), ''), 'Usuário'), p.is_active
  from public.profiles p
 where p.store_id is not null
on conflict (user_id, store_id) do nothing;

-- 2) Qual empresa esta requisição pede (cabeçalhos do aplicativo) ------------------------------
create or replace function public.request_store_hint()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare h jsonb; v_slug text; v_host text; v uuid;
begin
  begin h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then return null; end;
  if h is null then return null; end if;
  v_slug := nullif(lower(trim(coalesce(h ->> 'x-store-slug', ''))), '');
  v_host := nullif(lower(trim(coalesce(h ->> 'x-store-host', ''))), '');
  if v_slug is null and v_host is null then return null; end if;
  if char_length(coalesce(v_slug, '')) > 80 or char_length(coalesce(v_host, '')) > 255 then return null; end if;
  select r.store_id into v from public.resolve_store(v_slug, v_host) r limit 1;
  return v;
end $$;
revoke all on function public.request_store_hint() from public, anon, authenticated;

-- 3) Vínculo que vale nesta requisição -----------------------------------------------------
--    com empresa pedida: o vínculo do usuário NELA (ou nada);  sem empresa pedida: a empresa principal (como antes).
create or replace function public.current_membership(out store_id uuid, out role app_role)
language plpgsql stable security definer set search_path = public as $$
declare v_hint uuid := public.request_store_hint();
begin
  if auth.uid() is null then return; end if;
  if v_hint is null then
    select p.store_id, p.role into store_id, role
      from public.profiles p join public.stores s on s.id = p.store_id
     where p.id = auth.uid() and p.is_active and s.is_active;
  else
    select m.store_id, m.role into store_id, role
      from public.store_members m join public.stores s on s.id = m.store_id
     where m.user_id = auth.uid() and m.store_id = v_hint and m.is_active and s.is_active;
  end if;
end $$;
revoke all on function public.current_membership() from public, anon, authenticated;

-- As funções usadas por TODAS as políticas passam a ler o vínculo da requisição (assinaturas e permissões mantidas)
create or replace function public.current_store_id()
returns uuid language sql stable security definer set search_path = public as $$
  select (public.current_membership()).store_id
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((public.current_membership()).role = 'admin', false)
$$;

create or replace function public.current_staff_role()
returns text language sql stable security definer set search_path = public as $$
  select (public.current_membership()).role::text
$$;

revoke all on function public.current_store_id() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.current_staff_role() from public, anon;
grant execute on function public.current_store_id() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.current_staff_role() to authenticated;

create or replace function public.is_store_member(p_user uuid, p_store uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.store_members where user_id = p_user and store_id = p_store and is_active)
$$;
revoke all on function public.is_store_member(uuid, uuid) from public, anon, authenticated;

-- 4) Situação do login no aplicativo (usada pelo painel para decidir entrar / acesso negado) ----------
create or replace function public.my_staff_context()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_hint uuid := public.request_store_hint(); r record;
begin
  if auth.uid() is null then return jsonb_build_object('state', 'anonymous'); end if;
  if v_hint is null then
    select p.store_id, p.role, p.full_name, p.is_active, s.is_active as store_active, s.segment, s.slug
      into r from public.profiles p join public.stores s on s.id = p.store_id where p.id = auth.uid();
  else
    select m.store_id, m.role, m.full_name, m.is_active, s.is_active as store_active, s.segment, s.slug
      into r from public.store_members m join public.stores s on s.id = m.store_id
     where m.user_id = auth.uid() and m.store_id = v_hint;
  end if;
  if r.store_id is null then return jsonb_build_object('state', 'no-profile'); end if;
  if not r.is_active then return jsonb_build_object('state', 'inactive'); end if;
  if not r.store_active then return jsonb_build_object('state', 'store-suspended'); end if;
  return jsonb_build_object('state', 'ok', 'id', auth.uid(), 'store_id', r.store_id, 'role', r.role,
                            'full_name', r.full_name, 'segment', r.segment, 'store_slug', r.slug);
end $$;
revoke all on function public.my_staff_context() from public, anon;
grant execute on function public.my_staff_context() to authenticated;

-- 5) Segurança da tabela de vínculos: leitura da própria linha e da equipe da empresa atual; escrita só pelo SQL Editor
alter table public.store_members enable row level security;
revoke all on public.store_members from anon, authenticated;
grant select on public.store_members to authenticated;
drop policy if exists members_read_own_or_team on public.store_members;
create policy members_read_own_or_team on public.store_members for select to authenticated
  using (user_id = auth.uid() or store_id = (select public.current_store_id()));

-- O usuário enxerga as empresas das quais é membro (além da principal, que já era visível)
drop policy if exists member_read_stores on public.stores;
create policy member_read_stores on public.stores for select to authenticated
  using (id in (select m.store_id from public.store_members m where m.user_id = auth.uid()));

-- Histórico: inclusões, mudanças de papel e remoções ficam no registro de auditoria de cada empresa
drop trigger if exists trg_audit_store_members on public.store_members;
create trigger trg_audit_store_members after insert or update or delete on public.store_members
  for each row execute function public.audit_row_change();

-- 6) Sincronização profiles (empresa principal) <-> store_members ------------------------------
create or replace function public.sync_member_from_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 or new.store_id is null then return null; end if;
  insert into public.store_members (user_id, store_id, role, full_name, is_active)
  values (new.id, new.store_id, new.role, coalesce(nullif(trim(new.full_name), ''), 'Usuário'), new.is_active)
  on conflict (user_id, store_id) do update
    set role = excluded.role, full_name = excluded.full_name, is_active = excluded.is_active;
  return null;
end $$;
revoke all on function public.sync_member_from_profile() from public, anon, authenticated;
drop trigger if exists trg_profiles_sync_member on public.profiles;
create trigger trg_profiles_sync_member after insert or update of store_id, role, is_active, full_name on public.profiles
  for each row execute function public.sync_member_from_profile();

create or replace function public.sync_profile_from_member()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if not exists (select 1 from public.profiles where id = new.user_id) then
    -- primeiro vínculo do usuário: esta vira a empresa principal
    insert into public.profiles (id, full_name, role, is_active, store_id)
    values (new.user_id, new.full_name, new.role, new.is_active, new.store_id);
  else
    update public.profiles set role = new.role, full_name = new.full_name, is_active = new.is_active
     where id = new.user_id and store_id = new.store_id;
  end if;
  return null;
end $$;
revoke all on function public.sync_profile_from_member() from public, anon, authenticated;
drop trigger if exists trg_members_sync_profile on public.store_members;
create trigger trg_members_sync_profile after insert or update on public.store_members
  for each row execute function public.sync_profile_from_member();

-- 7) Gestão pelo SQL Editor (recusam chamadas feitas por usuários logados pela API) ----------------
create or replace function public.platform_add_member(
  p_store_slug text, p_email text, p_role app_role default 'admin', p_full_name text default null
) returns text language plpgsql security definer set search_path = public as $$
declare v_store uuid; v_user uuid; v_name text;
begin
  if auth.uid() is not null then raise exception 'Função de plataforma: execute pelo SQL Editor do Supabase.'; end if;
  select id into v_store from public.stores where slug = lower(trim(p_store_slug));
  if v_store is null then raise exception 'Empresa "%" não encontrada. Veja os slugs com: select slug, name from public.stores;', p_store_slug; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'Usuário "%" não encontrado. Crie-o antes em Authentication > Users (marque Auto Confirm).', p_email; end if;

  v_name := coalesce(nullif(trim(p_full_name), ''),
                     (select full_name from public.store_members where user_id = v_user and store_id = v_store),
                     (select full_name from public.profiles where id = v_user), 'Usuário');
  insert into public.store_members (user_id, store_id, role, full_name, is_active)
  values (v_user, v_store, p_role, left(v_name, 120), true)
  on conflict (user_id, store_id) do update set role = excluded.role, full_name = excluded.full_name, is_active = true;
  return format('%s agora é %s em "%s".', lower(trim(p_email)), p_role, lower(trim(p_store_slug)));
end $$;

create or replace function public.platform_remove_member(p_store_slug text, p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare v_store uuid; v_user uuid; v_primary uuid;
begin
  if auth.uid() is not null then raise exception 'Função de plataforma: execute pelo SQL Editor do Supabase.'; end if;
  select id into v_store from public.stores where slug = lower(trim(p_store_slug));
  if v_store is null then raise exception 'Empresa "%" não encontrada.', p_store_slug; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'Usuário "%" não encontrado.', p_email; end if;
  -- desativa (não apaga): o histórico de quem fez o quê continua com nome
  update public.store_members set is_active = false where user_id = v_user and store_id = v_store;
  if not found then raise exception '% não é membro de "%".', p_email, p_store_slug; end if;
  select store_id into v_primary from public.profiles where id = v_user;
  if v_primary = v_store then
    return format('Acesso removido. ATENÇÃO: "%s" era a empresa principal de %s. Se ele ainda usa outra empresa, defina-a com platform_set_primary_store.', lower(trim(p_store_slug)), lower(trim(p_email)));
  end if;
  return format('Acesso de %s a "%s" removido.', lower(trim(p_email)), lower(trim(p_store_slug)));
end $$;

create or replace function public.platform_set_primary_store(p_email text, p_store_slug text)
returns text language plpgsql security definer set search_path = public as $$
declare v_store uuid; v_user uuid; m record;
begin
  if auth.uid() is not null then raise exception 'Função de plataforma: execute pelo SQL Editor do Supabase.'; end if;
  select id into v_store from public.stores where slug = lower(trim(p_store_slug));
  if v_store is null then raise exception 'Empresa "%" não encontrada.', p_store_slug; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'Usuário "%" não encontrado.', p_email; end if;
  select * into m from public.store_members where user_id = v_user and store_id = v_store and is_active;
  if m.user_id is null then raise exception '% não é membro ativo de "%". Use antes platform_add_member.', p_email, p_store_slug; end if;
  update public.profiles set store_id = v_store, role = m.role, full_name = m.full_name, is_active = true where id = v_user;
  return format('Empresa principal de %s: "%s".', lower(trim(p_email)), lower(trim(p_store_slug)));
end $$;

create or replace function public.platform_list_members(p_store_slug text default null)
returns table (email text, store_slug text, store_name text, segment text, role app_role, is_active boolean, is_primary boolean)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Função de plataforma: execute pelo SQL Editor do Supabase.'; end if;
  return query
    select u.email::text, s.slug, s.name, s.segment, m.role, m.is_active, (p.store_id = m.store_id)
      from public.store_members m
      join auth.users u on u.id = m.user_id
      join public.stores s on s.id = m.store_id
      left join public.profiles p on p.id = m.user_id
     where p_store_slug is null or s.slug = lower(trim(p_store_slug))
     order by s.slug, m.is_active desc, m.role, u.email;
end $$;

-- A função antiga continua funcionando (platform_create_store a usa), mas não tira mais o usuário das outras empresas:
-- dá o acesso e torna esta a empresa principal.
create or replace function public.platform_assign_user(
  p_store_slug text, p_email text, p_full_name text default 'Administrador', p_role app_role default 'admin'
) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Função de plataforma: execute pelo SQL Editor do Supabase.'; end if;
  perform public.platform_add_member(p_store_slug, p_email, p_role, p_full_name);
  perform public.platform_set_primary_store(p_email, p_store_slug);
end $$;

revoke all on function public.platform_add_member(text, text, app_role, text) from public, anon, authenticated;
revoke all on function public.platform_remove_member(text, text) from public, anon, authenticated;
revoke all on function public.platform_set_primary_store(text, text) from public, anon, authenticated;
revoke all on function public.platform_list_members(text) from public, anon, authenticated;
revoke all on function public.platform_assign_user(text, text, text, app_role) from public, anon, authenticated;

-- 8) Ordens de serviço: o técnico atribuído precisa ser membro ATIVO da empresa (antes: empresa principal).
--    Mesmas funções da 0019; a única mudança é essa verificação.
create or replace function public.repair_create_service_order(p_data jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role();
  v_cust uuid; v_dev uuid; v_norm text; v_num int; v_code text; v_os uuid; v_token uuid;
  v_problem text := trim(coalesce(p_data ->> 'reported_problem', ''));
  v_tech uuid := nullif(p_data ->> 'technician_id', '')::uuid;
  v_est date := nullif(p_data ->> 'estimated_completion_at', '')::date;
  v_warr int := coalesce(nullif(p_data ->> 'warranty_days', '')::int, 90);
  v_parent uuid := nullif(p_data ->> 'parent_service_order_id', '')::uuid;
  v_name text; v_brand text; v_model text;
begin
  if v_role is null or v_role not in ('admin', 'manager', 'staff') then raise exception 'Seu perfil não tem permissão para abrir ordens de serviço.'; end if;
  if not public.store_has_module(v_store, 'customers') then raise exception 'Este recurso não está habilitado para a sua empresa.'; end if;
  if char_length(v_problem) not between 3 and 500 then raise exception 'Descreva o problema relatado (3 a 500 caracteres).'; end if;
  if v_warr not between 0 and 3650 then raise exception 'Garantia inválida.'; end if;
  if v_est is not null and v_est < current_date then raise exception 'A previsão de conclusão não pode ser no passado.'; end if;
  if v_tech is not null and not public.is_store_member(v_tech, v_store) then
    raise exception 'Técnico inválido.';
  end if;
  if v_parent is not null and not exists (select 1 from public.service_orders where id = v_parent and store_id = v_store) then
    raise exception 'Ordem de serviço de origem não encontrada.';
  end if;

  -- Cliente
  v_cust := nullif(p_data ->> 'customer_id', '')::uuid;
  if v_cust is not null then
    if not exists (select 1 from public.customers where id = v_cust and store_id = v_store) then raise exception 'Cliente não encontrado.'; end if;
  else
    v_name := trim(coalesce(p_data #>> '{customer,name}', ''));
    v_norm := public.repair_norm_phone(p_data #>> '{customer,phone}');
    if char_length(v_name) not between 2 and 120 then raise exception 'Informe o nome do cliente.'; end if;
    if v_norm !~ '^[0-9]{10,11}$' then raise exception 'Informe um telefone válido, com DDD.'; end if;
    select id into v_cust from public.customers where store_id = v_store and phone_norm = v_norm;   -- reaproveita quem já existe
    if v_cust is null then
      insert into public.customers (store_id, name, phone, phone_norm, email)
      values (v_store, v_name, trim(p_data #>> '{customer,phone}'), v_norm, nullif(trim(coalesce(p_data #>> '{customer,email}', '')), ''))
      returning id into v_cust;
    end if;
  end if;

  -- Aparelho
  v_dev := nullif(p_data ->> 'device_id', '')::uuid;
  if v_dev is not null then
    if not exists (select 1 from public.devices where id = v_dev and store_id = v_store and customer_id = v_cust) then
      raise exception 'Aparelho não encontrado para este cliente.';
    end if;
  else
    v_brand := trim(coalesce(p_data #>> '{device,brand}', ''));
    v_model := trim(coalesce(p_data #>> '{device,model}', ''));
    if char_length(v_brand) not between 1 and 40 then raise exception 'Informe a marca do aparelho.'; end if;
    if char_length(v_model) not between 1 and 60 then raise exception 'Informe o modelo do aparelho.'; end if;
    insert into public.devices (store_id, customer_id, brand, model, color, imei, serial, accessories)
    values (v_store, v_cust, v_brand, v_model,
            nullif(trim(coalesce(p_data #>> '{device,color}', '')), ''), nullif(trim(coalesce(p_data #>> '{device,imei}', '')), ''),
            nullif(trim(coalesce(p_data #>> '{device,serial}', '')), ''), nullif(trim(coalesce(p_data #>> '{device,accessories}', '')), ''))
    returning id into v_dev;
  end if;

  v_num := public.next_store_number(v_store, 'service_order');
  v_code := 'OS-' || lpad(v_num::text, 4, '0');
  insert into public.service_orders (store_id, number, code, customer_id, device_id, source, reported_problem, defect_description, notes,
                                     technician_id, estimated_completion_at, warranty_days, parent_service_order_id, created_by)
  values (v_store, v_num, v_code, v_cust, v_dev, 'admin', v_problem,
          nullif(trim(coalesce(p_data ->> 'defect_description', '')), ''), nullif(trim(coalesce(p_data ->> 'notes', '')), ''),
          v_tech, v_est, v_warr, v_parent, auth.uid())
  returning id, tracking_token into v_os, v_token;

  insert into public.service_order_events (store_id, service_order_id, type, to_status, message, visible_to_customer, created_by)
  values (v_store, v_os, 'created', 'awaiting_evaluation', 'Ordem de serviço aberta.', true, auth.uid());
  return jsonb_build_object('id', v_os, 'code', v_code, 'tracking_token', v_token);
end $$;
revoke all on function public.repair_create_service_order(jsonb) from public, anon;
grant execute on function public.repair_create_service_order(jsonb) to authenticated;

create or replace function public.repair_update_service_order(p_id uuid, p_data jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role();
  so public.service_orders%rowtype; v_extra int;
  v_problem text; v_defect text; v_diag text; v_serv text; v_notes text; v_tech uuid; v_est date; v_warr int; v_disc numeric(12,2);
begin
  if v_role is null then raise exception 'Acesso negado.'; end if;
  if jsonb_typeof(p_data) <> 'object' then raise exception 'Requisição inválida.'; end if;
  select * into so from public.service_orders where id = p_id and store_id = v_store for update;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if so.status in ('delivered', 'cancelled') then raise exception 'Esta ordem de serviço está encerrada e não pode ser alterada.'; end if;

  if v_role = 'technician' then
    select count(*) into v_extra from jsonb_object_keys(p_data) k where k not in ('diagnosis', 'defect_description', 'service_description', 'notes');
    if v_extra > 0 then raise exception 'Seu perfil só pode alterar diagnóstico, defeito, serviço e observações.'; end if;
  end if;

  v_problem := so.reported_problem; v_defect := so.defect_description; v_diag := so.diagnosis; v_serv := so.service_description;
  v_notes := so.notes; v_tech := so.technician_id; v_est := so.estimated_completion_at; v_warr := so.warranty_days; v_disc := so.discount;

  if p_data ? 'reported_problem' then
    v_problem := trim(coalesce(p_data ->> 'reported_problem', ''));
    if char_length(v_problem) not between 3 and 500 then raise exception 'Descreva o problema relatado (3 a 500 caracteres).'; end if;
  end if;
  if p_data ? 'defect_description'  then v_defect := nullif(trim(coalesce(p_data ->> 'defect_description', '')), ''); end if;
  if p_data ? 'diagnosis'           then v_diag   := nullif(trim(coalesce(p_data ->> 'diagnosis', '')), ''); end if;
  if p_data ? 'service_description' then v_serv   := nullif(trim(coalesce(p_data ->> 'service_description', '')), ''); end if;
  if p_data ? 'notes'               then v_notes  := nullif(trim(coalesce(p_data ->> 'notes', '')), ''); end if;
  if char_length(coalesce(v_defect, '')) > 2000 or char_length(coalesce(v_diag, '')) > 2000
     or char_length(coalesce(v_serv, '')) > 2000 or char_length(coalesce(v_notes, '')) > 2000 then
    raise exception 'Texto muito longo (máximo 2000 caracteres por campo).';
  end if;
  if p_data ? 'technician_id' then
    v_tech := nullif(p_data ->> 'technician_id', '')::uuid;
    if v_tech is not null and not public.is_store_member(v_tech, v_store) then raise exception 'Técnico inválido.'; end if;
  end if;
  if p_data ? 'estimated_completion_at' then v_est := nullif(p_data ->> 'estimated_completion_at', '')::date; end if;
  if p_data ? 'warranty_days' then
    v_warr := (p_data ->> 'warranty_days')::int;
    if v_warr not between 0 and 3650 then raise exception 'Garantia inválida.'; end if;
  end if;
  if p_data ? 'discount' then
    v_disc := round(coalesce(nullif(p_data ->> 'discount', '')::numeric, 0), 2);
    if v_disc < 0 then raise exception 'Desconto inválido.'; end if;
    if v_disc is distinct from so.discount and v_role not in ('admin', 'manager') then raise exception 'Somente gerente ou administrador pode conceder desconto.'; end if;
    if v_disc > so.services_amount + so.parts_amount then raise exception 'O desconto não pode ser maior que o valor da OS.'; end if;
  end if;

  update public.service_orders
     set reported_problem = v_problem, defect_description = v_defect, diagnosis = v_diag, service_description = v_serv, notes = v_notes,
         technician_id = v_tech, estimated_completion_at = v_est, warranty_days = v_warr, discount = v_disc
   where id = p_id;
  perform public.repair_recalc(p_id);
end $$;
revoke all on function public.repair_update_service_order(uuid, jsonb) from public, anon;
grant execute on function public.repair_update_service_order(uuid, jsonb) to authenticated;

commit;
