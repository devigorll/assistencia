-- =========================================================================================
-- 0015 — ENDURECIMENTO DE SEGURANÇA (auditoria)
--
-- FAÇA BACKUP ANTES (Supabase > Database > Backups). Esta migração NÃO apaga nem altera dados de negócio.
-- Ela só reduz permissões, troca políticas por versões mais estritas e cria 2 tabelas novas
-- (audit_log e rate_limits). Para desfazer: supabase/rollback/0015_rollback.sql.
--
--  1) Privilégios mínimos: "anon" só lê o catálogo público; "authenticated" só escreve onde o painel realmente
--     escreve direto (fotos, imagem de categoria, configurações). Todo o resto passa pelas funções do banco.
--  2) Políticas estritas: produtos, variações e usuários deixam de aceitar gravação direta pela API
--     (antes qualquer membro da equipe conseguia excluir produto/editar estoque sem passar pelas regras).
--  3) Limite de abuso no pedido público (por origem e por loja).
--  4) Trilha de auditoria (audit_log): quem alterou preço, produto, usuário, configuração, código de autorização.
--  5) Funções auxiliares deixam de ser executáveis por visitantes; search_path fixado nas que faltavam.
-- =========================================================================================
begin;

-- ---------------------------------------------------------
-- 1) PRIVILÉGIOS MÍNIMOS
-- ---------------------------------------------------------
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.categories, public.products, public.product_images, public.product_variants, public.store_settings to anon;

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- Escrita direta bloqueada: tudo isto só muda por funções do banco (que validam loja, papel, código e registram histórico)
revoke insert, update, delete on
  public.products, public.product_variants, public.profiles, public.stores, public.store_counters,
  public.store_security, public.stock_movements, public.payment_methods, public.orders, public.order_items,
  public.sales, public.financial_transactions, public.sale_adjustments, public.order_events
  from authenticated;

-- Categorias: o painel só troca a imagem (as demais colunas mudam por SQL/administração)
revoke insert, update, delete on public.categories from authenticated;
grant update (image_url) on public.categories to authenticated;
-- Configurações da loja: sem criar/apagar linhas (a atualização continua restrita a administradores pela política)
revoke insert, delete on public.store_settings from authenticated;
-- Fotos de produto: o painel envia/troca/remove direto (restrito à loja pela política)
grant select, insert, update, delete on public.product_images to authenticated;

-- Objetos futuros não nascem abertos para visitantes
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;

-- ---------------------------------------------------------
-- 2) POLÍTICAS ESTRITAS (RLS)
-- ---------------------------------------------------------
drop policy if exists tenant_staff_categories       on public.categories;
drop policy if exists tenant_staff_products         on public.products;
drop policy if exists tenant_staff_product_variants on public.product_variants;
drop policy if exists admin_manage_store_profiles   on public.profiles;

drop policy if exists tenant_staff_read_categories       on public.categories;
drop policy if exists tenant_staff_update_categories     on public.categories;
drop policy if exists tenant_staff_read_products         on public.products;
drop policy if exists tenant_staff_read_product_variants on public.product_variants;

create policy tenant_staff_read_categories on public.categories for select to authenticated
  using (store_id = (select public.current_store_id()));
create policy tenant_staff_update_categories on public.categories for update to authenticated
  using (store_id = (select public.current_store_id()))
  with check (store_id = (select public.current_store_id()));
create policy tenant_staff_read_products on public.products for select to authenticated
  using (store_id = (select public.current_store_id()));
create policy tenant_staff_read_product_variants on public.product_variants for select to authenticated
  using (store_id = (select public.current_store_id()));

-- ---------------------------------------------------------
-- 3) LIMITE DE ABUSO (pedido público)
-- ---------------------------------------------------------
create table if not exists public.rate_limits (
  bucket       text        not null,
  window_start timestamptz not null,
  hits         int         not null default 0,
  primary key (bucket, window_start)
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- IP de quem chamou a API. Usa só o cabeçalho que a Cloudflare (na frente do Supabase) sobrescreve e o cliente não consegue forjar.
-- Se o cabeçalho não existir, devolve NULL e o limite por IP é ignorado (o limite por loja continua valendo).
create or replace function public.request_ip()
returns text language plpgsql stable set search_path = public as $$
declare h jsonb; ip text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then return null; end;
  if h is null then return null; end if;
  ip := nullif(trim(h ->> 'cf-connecting-ip'), '');
  if ip is null then ip := nullif(trim(h ->> 'x-real-ip'), ''); end if;
  if ip is null or length(ip) > 64 then return null; end if;
  return ip;
end $$;
revoke all on function public.request_ip() from public, anon, authenticated;

-- Contador em janela fixa. Devolve false quando passou do limite.
create or replace function public.rl_allow(p_bucket text, p_window interval, p_max int)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_secs double precision := extract(epoch from p_window); v_start timestamptz; v_hits int;
begin
  v_start := to_timestamp(floor(extract(epoch from now()) / v_secs) * v_secs);
  insert into public.rate_limits as r (bucket, window_start, hits) values (left(p_bucket, 200), v_start, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  return v_hits <= p_max;
end $$;
revoke all on function public.rl_allow(text, interval, int) from public, anon, authenticated;

-- ---------------------------------------------------------
-- 4) TRILHA DE AUDITORIA (somente administradores leem; ninguém altera pela API)
-- ---------------------------------------------------------
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  store_id   uuid        not null,
  actor      uuid,                       -- NULL = alteração feita fora do app (SQL Editor / sistema)
  action     text        not null,       -- INSERT | UPDATE | DELETE
  table_name text        not null,
  row_id     text,
  label      text,                       -- nome do registro (produto, categoria, usuário...)
  changes    jsonb       not null default '{}'::jsonb
);
create index if not exists audit_log_store_time on public.audit_log (store_id, created_at desc);
alter table public.audit_log enable row level security;
drop policy if exists admin_read_audit on public.audit_log;
create policy admin_read_audit on public.audit_log for select to authenticated
  using (store_id = (select public.current_store_id()) and (select public.is_admin()));
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb; v_new jsonb; v_row jsonb; v_changes jsonb := '{}'::jsonb; k text;
  v_store uuid;
  -- ruído e segredos: nunca vão para o log (o hash do código de autorização, por exemplo)
  v_skip text[] := array['updated_at', 'created_at', 'stock', 'pin_hash', 'failed_attempts', 'locked_until', 'option_key', 'size', 'color'];
begin
  if tg_op = 'DELETE' then v_old := to_jsonb(old); v_row := v_old;
  elsif tg_op = 'INSERT' then v_new := to_jsonb(new); v_row := v_new;
  else v_old := to_jsonb(old); v_new := to_jsonb(new); v_row := v_new; end if;

  v_store := nullif(v_row ->> 'store_id', '')::uuid;
  if v_store is null then return null; end if;

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k <> all (v_skip) and (v_old -> k) is distinct from (v_new -> k) then
        v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('de', left(coalesce(v_old ->> k, '∅'), 200), 'para', left(coalesce(v_new ->> k, '∅'), 200)));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then return null; end if;   -- só mudou estoque/ruído (já há movimentação própria)
  end if;

  insert into public.audit_log (store_id, actor, action, table_name, row_id, label, changes)
  values (v_store, auth.uid(), tg_op, tg_table_name, coalesce(v_row ->> 'id', v_row ->> 'store_id'),
          coalesce(v_row ->> 'name', v_row ->> 'full_name', v_row ->> 'label'), v_changes);
  return null;
end $$;
revoke all on function public.audit_row_change() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['products', 'product_variants', 'categories', 'payment_methods', 'profiles', 'store_settings', 'store_security'] loop
    execute format('drop trigger if exists trg_audit_%s on public.%I', t, t);
    execute format('create trigger trg_audit_%s after insert or update or delete on public.%I for each row execute function public.audit_row_change()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------
-- 5) FUNÇÕES AUXILIARES: sem acesso de visitantes; search_path fixo
-- ---------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('current_store_id', 'is_staff', 'is_admin', 'orders_assign_code', 'variant_compute', 'prevent_store_change', 'set_updated_at')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    if r.proname in ('current_store_id', 'is_staff', 'is_admin') then
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
  end loop;
  for r in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('prevent_store_change', 'set_updated_at', 'slugify')
  loop
    execute format('alter function %s set search_path = public', r.sig);
  end loop;
end $$;

-- Usada pelas políticas públicas: continua acessível a visitantes, agora de forma explícita
revoke all on function public.store_is_active(uuid) from public;
grant execute on function public.store_is_active(uuid) to anon, authenticated;

-- ---------------------------------------------------------
-- 6) PEDIDO PÚBLICO COM LIMITE DE ABUSO (cópia fiel da versão da 0013 + 2 verificações no início)
--    Pedidos recusados por regra não consomem a cota (a transação é revertida).
-- ---------------------------------------------------------
create or replace function public.create_order(
  p_store_id        uuid,
  p_customer_name   text,
  p_customer_phone  text,
  p_notes           text,
  p_items           jsonb,
  p_idempotency_key uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  r record;
  v record;
  v_total numeric(12,2) := 0;
  v_ip text;
begin
  if p_store_id is null or not public.store_is_active(p_store_id) then
    raise exception 'Loja não encontrada.';
  end if;
  if p_idempotency_key is null then
    raise exception 'Requisição inválida.';
  end if;
  -- Anti-abuso: teto por loja (proteção do banco) e por origem (quando a Cloudflare informa o IP)
  if not public.rl_allow('order:store:' || p_store_id::text, interval '1 hour', 300) then
    raise exception 'A loja está recebendo muitos pedidos neste momento. Tente novamente em alguns minutos.';
  end if;
  v_ip := public.request_ip();
  if v_ip is not null and not public.rl_allow('order:ip:' || v_ip, interval '10 minutes', 10) then
    raise exception 'Muitos pedidos enviados deste dispositivo. Aguarde alguns minutos e tente novamente.';
  end if;
  if char_length(trim(coalesce(p_customer_name, ''))) < 2 or char_length(coalesce(p_customer_name, '')) > 80 then
    raise exception 'Informe seu nome (de 2 a 80 caracteres).';
  end if;
  if (case when jsonb_typeof(p_items) = 'array' then jsonb_array_length(p_items) else 0 end) not between 1 and 30 then
    raise exception 'Seu carrinho está vazio ou inválido.';
  end if;

  insert into public.orders (store_id, customer_name, customer_phone, notes, total, idempotency_key)
  values (
    p_store_id,
    trim(p_customer_name),
    nullif(left(trim(coalesce(p_customer_phone, '')), 30), ''),
    nullif(left(trim(coalesce(p_notes, '')), 500), ''),
    0, p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning * into v_order;

  -- Mesmo pedido enviado duas vezes: devolve o que já existe (somente se for desta loja)
  if v_order.id is null then
    select * into v_order from public.orders where idempotency_key = p_idempotency_key and store_id = p_store_id;
    if v_order.id is null then raise exception 'Requisição inválida.'; end if;
    return public.order_json(v_order.id);
  end if;

  for r in
    select x.variant_id, sum(x.quantity)::int as qty
    from jsonb_to_recordset(p_items) as x(variant_id uuid, quantity int)
    group by x.variant_id
  loop
    if r.qty is null or r.qty < 1 or r.qty > 99 then
      raise exception 'Quantidade inválida.';
    end if;

    select pv.size, pv.color, pv.label, pv.stock, p.name,
           coalesce(pv.price_override, p.promo_price, p.price) as unit_price
      into v
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
     where pv.id = r.variant_id and pv.store_id = p_store_id and pv.is_active and p.is_active;

    if not found then
      raise exception 'Um dos produtos do carrinho não está mais disponível.';
    end if;
    if v.stock < r.qty then
      raise exception 'Estoque insuficiente: % tem apenas % unidade(s).', v.name || case when v.label <> '' then ' (' || v.label || ')' else '' end, v.stock;
    end if;

    insert into public.order_items (store_id, order_id, variant_id, product_name, size, color, variant_label, unit_price, quantity, subtotal)
    values (p_store_id, v_order.id, r.variant_id, v.name, v.size, v.color, v.label, v.unit_price, r.qty, v.unit_price * r.qty);

    v_total := v_total + v.unit_price * r.qty;
  end loop;

  update public.orders set total = v_total where id = v_order.id;
  return public.order_json(v_order.id);
end $$;

revoke all on function public.create_order(uuid, text, text, text, jsonb, uuid) from public;
grant execute on function public.create_order(uuid, text, text, text, jsonb, uuid) to anon, authenticated;

commit;
