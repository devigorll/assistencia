-- =========================================================================================
-- 0016 — NÚCLEO MULTISSEGMENTO (aditivo)         Aplicar DEPOIS da 0015 da loja de roupas.
--
-- Cria o conceito de "segmento" e de "módulos habilitados" por empresa, sem alterar o que a loja de roupas
-- já faz. Tudo aqui é novo ou nulo/valor-padrão para as lojas existentes:
--   • business_segments / store_modules / store_sequences  (tabelas novas)
--   • stores.segment (padrão 'apparel') e stores.is_demo (padrão false)  -> toda loja atual vira 'apparel'
--   • funções: store_has_module, get_store_segment, current_staff_role, require_module, next_store_number
--   • platform_create_repair_store / platform_set_store_segment  (só pelo SQL Editor)
-- Rollback: supabase/rollback/0016_0019_rollback.sql
-- =========================================================================================
begin;

-- 1) Segmentos ---------------------------------------------------------------------------
create table if not exists public.business_segments (
  key             text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  name            text not null,
  default_modules text[] not null default '{}'
);
alter table public.business_segments enable row level security;
revoke all on public.business_segments from anon, authenticated;   -- informação interna: sem acesso pela API

insert into public.business_segments (key, name, default_modules) values
  ('apparel',      'Loja de roupas',                    array['catalog', 'stock', 'orders', 'sales']),
  ('phone_repair', 'Assistência técnica de celulares',  array['catalog', 'stock', 'orders', 'sales', 'customers', 'service_orders'])
on conflict (key) do nothing;

-- 2) Segmento e marcação de demonstração nas empresas ---------------------------------------
alter table public.stores add column if not exists segment text not null default 'apparel';
alter table public.stores add column if not exists is_demo boolean not null default false;
do $$ begin
  alter table public.stores add constraint stores_segment_fk foreign key (segment) references public.business_segments (key);
exception when duplicate_object then null; end $$;

-- 3) Módulos habilitados por empresa ----------------------------------------------------------
create table if not exists public.store_modules (
  store_id uuid not null references public.stores (id) on delete cascade,
  module   text not null check (module ~ '^[a-z][a-z0-9_]*$'),
  enabled  boolean not null default true,
  primary key (store_id, module)
);
alter table public.store_modules enable row level security;
revoke all on public.store_modules from anon, authenticated;
grant select on public.store_modules to authenticated;
drop policy if exists platform_staff_read_store_modules on public.store_modules;
create policy platform_staff_read_store_modules on public.store_modules for select to authenticated
  using (store_id = (select public.current_store_id()));

-- Lojas que já existem recebem os módulos padrão do segmento delas (apparel). Não altera nenhum comportamento.
insert into public.store_modules (store_id, module)
select s.id, m
  from public.stores s
  join public.business_segments b on b.key = s.segment
  cross join lateral unnest(b.default_modules) as m
on conflict (store_id, module) do nothing;

-- 4) Numeração por empresa e por tipo (OS-0001, ...). Substitui "um contador" sem tocar em store_counters ----------
create table if not exists public.store_sequences (
  store_id   uuid not null references public.stores (id) on delete cascade,
  key        text not null check (key ~ '^[a-z][a-z0-9_]*$'),
  next_value int  not null default 1 check (next_value >= 1),
  primary key (store_id, key)
);
alter table public.store_sequences enable row level security;
revoke all on public.store_sequences from anon, authenticated;

-- 5) Funções ------------------------------------------------------------------------------------
-- A empresa tem o módulo ligado (e está ativa)?  Usada pelas políticas RLS dos módulos.
create or replace function public.store_has_module(p_store uuid, p_module text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.store_modules m join public.stores s on s.id = m.store_id
     where m.store_id = p_store and m.module = p_module and m.enabled and s.is_active)
$$;
revoke all on function public.store_has_module(uuid, text) from public;
grant execute on function public.store_has_module(uuid, text) to anon, authenticated;

-- Segmento de uma empresa ativa (o app confere se a empresa pertence a ele). Devolve só o texto do segmento.
create or replace function public.get_store_segment(p_store uuid)
returns text language sql stable security definer set search_path = public as $$
  select s.segment from public.stores s where s.id = p_store and s.is_active
$$;
revoke all on function public.get_store_segment(uuid) from public;
grant execute on function public.get_store_segment(uuid) to anon, authenticated;

-- Papel do usuário logado na empresa dele (admin | manager | staff | technician), ou NULL.
create or replace function public.current_staff_role()
returns text language sql stable security definer set search_path = public as $$
  select p.role::text from public.profiles p join public.stores s on s.id = p.store_id
   where p.id = auth.uid() and p.is_active and s.is_active
$$;
revoke all on function public.current_staff_role() from public, anon;
grant execute on function public.current_staff_role() to authenticated;

-- Uso interno das funções dos módulos: devolve a empresa do usuário ou recusa (sem sessão / módulo desligado).
create or replace function public.require_module(p_module text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid := public.current_store_id();
begin
  if v is null then raise exception 'Acesso negado.'; end if;
  if not public.store_has_module(v, p_module) then raise exception 'Este recurso não está habilitado para a sua empresa.'; end if;
  return v;
end $$;
revoke all on function public.require_module(text) from public, anon, authenticated;

-- Próximo número de uma sequência da empresa (1, 2, 3...).
create or replace function public.next_store_number(p_store uuid, p_key text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.store_sequences as q (store_id, key, next_value) values (p_store, p_key, 2)
  on conflict (store_id, key) do update set next_value = q.next_value + 1
  returning q.next_value - 1 into n;
  return n;
end $$;
revoke all on function public.next_store_number(uuid, text) from public, anon, authenticated;

-- 6) Administração da plataforma (somente SQL Editor, como as da 0012) --------------------------
create or replace function public.platform_set_store_segment(p_store_slug text, p_segment text)
returns void language plpgsql security definer set search_path = public as $$
declare v_store uuid; v_mods text[];
begin
  if auth.uid() is not null then raise exception 'Função de plataforma: execute pelo SQL Editor do Supabase.'; end if;
  select id into v_store from public.stores where slug = lower(trim(p_store_slug));
  if v_store is null then raise exception 'Loja "%" não encontrada.', p_store_slug; end if;
  select default_modules into v_mods from public.business_segments where key = p_segment;
  if v_mods is null then raise exception 'Segmento "%" não existe.', p_segment; end if;
  update public.stores set segment = p_segment where id = v_store;
  insert into public.store_modules (store_id, module) select v_store, m from unnest(v_mods) m
  on conflict (store_id, module) do update set enabled = true;
end $$;
revoke all on function public.platform_set_store_segment(text, text) from public, anon, authenticated;

-- Cria uma assistência técnica completa (reutiliza platform_create_store da 0012: loja, configurações, PIX/cartões...).
create or replace function public.platform_create_repair_store(
  p_name text,
  p_slug text default null,
  p_admin_email text default null,
  p_admin_name text default 'Administrador',
  p_custom_domain text default null,
  p_whatsapp text default null,
  p_demo boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_slug text;
begin
  if auth.uid() is not null then raise exception 'Função de plataforma: execute pelo SQL Editor do Supabase.'; end if;
  v_id := public.platform_create_store(p_name, p_slug, p_admin_email, p_admin_name, p_custom_domain, p_whatsapp);
  select slug into v_slug from public.stores where id = v_id;
  perform public.platform_set_store_segment(v_slug, 'phone_repair');
  if p_demo then update public.stores set is_demo = true where id = v_id; end if;
  return v_id;
end $$;
revoke all on function public.platform_create_repair_store(text, text, text, text, text, text, boolean) from public, anon, authenticated;

commit;
