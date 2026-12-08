-- =========================================================================================
-- 0021 — ESTOQUE EM DUAS FINALIDADES: INTERNO (peças de reparo) × VENDA (produtos)   Aplicar DEPOIS da 0020.
--
-- Não cria um segundo cadastro de produtos: continua usando products + product_variants (estoque, movimentações,
-- baixa automática na OS e vendas). Acrescenta só o que faltava para diferenciar a finalidade:
--   • products.stock_kind / categories.stock_kind  ('sale' = produto à venda | 'internal' = material de uso interno)
--     Tudo que já existe vira 'sale' (é o que era). A loja de roupas não muda: todos os itens dela são 'sale'.
--   • Item interno NUNCA aparece no site nem pode ser vendido: um gatilho mantém is_active = false (e o site, o
--     carrinho e a venda de balcão já exigem is_active). Duas políticas RESTRITIVAS para visitantes reforçam isso.
--   • product_stock_details (nova): custo, fornecedor, compatibilidade e observações. Fica em tabela separada
--     porque visitantes leem a tabela products (catálogo): custo e fornecedor nunca podem ir para lá.
--     Técnico não lê custo (usa repair_list_components, sem valores).
--   • Funções: repair_save_category, repair_save_component, repair_set_product_details, repair_set_stock_kind,
--     repair_list_components, repair_stock_alerts, repair_parts_consumption.
--   • repair_save_service_items: a peça interna usada na OS passa a levar o custo cadastrado (para o lucro da OS).
-- Rollback: supabase/rollback/0021_rollback.sql
-- =========================================================================================
begin;

-- 1) Finalidade do item e da categoria ------------------------------------------------------
alter table public.products   add column if not exists stock_kind text not null default 'sale';
alter table public.categories add column if not exists stock_kind text not null default 'sale';
do $$ begin
  alter table public.products add constraint products_stock_kind_check check (stock_kind in ('sale', 'internal'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.categories add constraint categories_stock_kind_check check (stock_kind in ('sale', 'internal'));
exception when duplicate_object then null; end $$;
create index if not exists products_store_stock_kind_idx on public.products (store_id, stock_kind);

-- Item interno: nunca ativo para venda, nunca destaque, sem promoção (vale para qualquer caminho de gravação),
-- e a categoria precisa ser da mesma finalidade do item (na loja de roupas tudo é 'sale': nada muda)
create or replace function public.repair_internal_product_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stock_kind = 'internal' then
    new.is_active := false; new.is_featured := false; new.promo_price := null;
  end if;
  if new.category_id is not null and exists (select 1 from public.categories c where c.id = new.category_id and c.stock_kind <> new.stock_kind) then
    raise exception 'A categoria escolhida é de outra finalidade (%). Use uma categoria de %.',
      case new.stock_kind when 'internal' then 'venda' else 'uso interno' end,
      case new.stock_kind when 'internal' then 'uso interno' else 'produtos para venda' end;
  end if;
  return new;
end $$;
revoke all on function public.repair_internal_product_guard() from public, anon, authenticated;
drop trigger if exists trg_products_internal_guard on public.products;
create trigger trg_products_internal_guard before insert or update on public.products
  for each row execute function public.repair_internal_product_guard();

-- Visitante: além das regras atuais (ativo + loja ativa), só enxerga o que é de venda
drop policy if exists repair_public_only_sale_categories on public.categories;
create policy repair_public_only_sale_categories on public.categories as restrictive for select to anon
  using (stock_kind = 'sale');
drop policy if exists repair_public_only_sale_products on public.products;
create policy repair_public_only_sale_products on public.products as restrictive for select to anon
  using (stock_kind = 'sale');

-- 2) Dados internos do item (custo, fornecedor, compatibilidade, observações) ---------------------------
create table if not exists public.product_stock_details (
  product_id    uuid        primary key,
  store_id      uuid        not null references public.stores (id) on delete cascade,
  cost_price    numeric(12,2) check (cost_price is null or cost_price between 0 and 1000000),
  supplier      text        check (supplier is null or char_length(supplier) <= 120),
  compatibility text        check (compatibility is null or char_length(compatibility) <= 500),
  notes         text        check (notes is null or char_length(notes) <= 1000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint product_stock_details_product_fk foreign key (product_id, store_id)
    references public.products (id, store_id) on delete cascade
);
create index if not exists product_stock_details_store_idx on public.product_stock_details (store_id);

drop trigger if exists trg_product_stock_details_updated on public.product_stock_details;
create trigger trg_product_stock_details_updated before update on public.product_stock_details
  for each row execute function public.set_updated_at();
drop trigger if exists trg_product_stock_details_keep_store on public.product_stock_details;
create trigger trg_product_stock_details_keep_store before update on public.product_stock_details
  for each row execute function public.prevent_store_change();
drop trigger if exists trg_audit_product_stock_details on public.product_stock_details;
create trigger trg_audit_product_stock_details after insert or update or delete on public.product_stock_details
  for each row execute function public.audit_row_change();

alter table public.product_stock_details enable row level security;
revoke all on public.product_stock_details from anon, authenticated;
grant select on public.product_stock_details to authenticated;
drop policy if exists repair_office_read_product_stock_details on public.product_stock_details;
create policy repair_office_read_product_stock_details on public.product_stock_details for select to authenticated
  using (store_id = (select public.current_store_id())
         and (select public.current_staff_role()) in ('admin', 'manager', 'staff')
         and public.store_has_module(store_id, 'stock'));

-- 3) Auxiliar: quem pode gerenciar o estoque (administração/atendimento; técnico não) ----------------
create or replace function public.repair_require_stock_office()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid := public.current_store_id();
begin
  if v is null then raise exception 'Acesso negado.'; end if;
  if not public.store_has_module(v, 'stock') then raise exception 'Este recurso não está habilitado para a sua empresa.'; end if;
  if public.current_staff_role() not in ('admin', 'manager', 'staff') then raise exception 'Sem permissão para gerenciar o estoque.'; end if;
  return v;
end $$;
revoke all on function public.repair_require_stock_office() from public, anon, authenticated;

-- Detalhes internos: grava/atualiza (texto vazio = apagar o campo). Uso interno das funções abaixo.
create or replace function public.repair_upsert_stock_details(p_store uuid, p_product uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_cost numeric;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then return; end if;
  if p_data ? 'cost_price' then
    v_cost := nullif(p_data ->> 'cost_price', '')::numeric;
    if v_cost is not null and (v_cost < 0 or v_cost > 1000000) then raise exception 'Custo inválido.'; end if;
  end if;
  insert into public.product_stock_details (product_id, store_id) values (p_product, p_store) on conflict (product_id) do nothing;
  update public.product_stock_details d
     set cost_price    = case when p_data ? 'cost_price'    then round(v_cost, 2) else d.cost_price end,
         supplier      = case when p_data ? 'supplier'      then nullif(left(trim(p_data ->> 'supplier'), 120), '') else d.supplier end,
         compatibility = case when p_data ? 'compatibility' then nullif(left(trim(p_data ->> 'compatibility'), 500), '') else d.compatibility end,
         notes         = case when p_data ? 'notes'         then nullif(left(trim(p_data ->> 'notes'), 1000), '') else d.notes end
   where d.product_id = p_product and d.store_id = p_store;
end $$;
revoke all on function public.repair_upsert_stock_details(uuid, uuid, jsonb) from public, anon, authenticated;

-- 4) Categorias (criar / renomear / finalidade / ativar) — administrador ou gerente --------------------
-- p_data: {name, stock_kind: 'sale'|'internal', is_active?, position?}
create or replace function public.repair_save_category(p_id uuid, p_data jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_store uuid := public.repair_require_stock_office(); v_name text; v_kind text; v_slug text; v_base text; v_n int := 1; v_id uuid;
begin
  if public.current_staff_role() not in ('admin', 'manager') then raise exception 'Somente administrador ou gerente gerencia categorias.'; end if;
  v_name := trim(coalesce(p_data ->> 'name', ''));
  if char_length(v_name) not between 2 and 60 then raise exception 'O nome da categoria deve ter de 2 a 60 caracteres.'; end if;
  v_kind := coalesce(nullif(p_data ->> 'stock_kind', ''), 'sale');
  if v_kind not in ('sale', 'internal') then raise exception 'Finalidade inválida (use sale ou internal).'; end if;
  if exists (select 1 from public.categories where store_id = v_store and lower(name) = lower(v_name) and stock_kind = v_kind and (p_id is null or id <> p_id)) then
    raise exception 'Já existe uma categoria com este nome.';
  end if;
  if p_id is null then
    v_base := public.slugify(v_name); v_slug := v_base;
    while exists (select 1 from public.categories where store_id = v_store and slug = v_slug) loop
      v_n := v_n + 1; v_slug := v_base || '-' || v_n;
    end loop;
    insert into public.categories (store_id, name, slug, position, is_active, stock_kind)
    values (v_store, v_name, v_slug, coalesce(nullif(p_data ->> 'position', '')::int, 0), coalesce((p_data ->> 'is_active')::boolean, true), v_kind)
    returning id into v_id;
  else
    if exists (select 1 from public.products p where p.category_id = p_id and p.store_id = v_store and p.stock_kind <> v_kind) then
      raise exception 'Esta categoria tem itens da outra finalidade. Mova ou reclassifique esses itens antes.';
    end if;
    update public.categories
       set name = v_name, stock_kind = v_kind,
           is_active = coalesce((p_data ->> 'is_active')::boolean, is_active),
           position  = coalesce(nullif(p_data ->> 'position', '')::int, position)
     where id = p_id and store_id = v_store
    returning id into v_id;
    if v_id is null then raise exception 'Categoria não encontrada.'; end if;
  end if;
  return v_id;
end $$;
revoke all on function public.repair_save_category(uuid, jsonb) from public, anon;
grant execute on function public.repair_save_category(uuid, jsonb) to authenticated;

-- 5) Componente de uso interno (sem preço de venda) ------------------------------------------------
-- p_data: {name, category_id?, sku?, low_stock_threshold?, initial_stock? (só ao criar), archived?,
--          cost_price?, supplier?, compatibility?, notes?}
-- Quantidade depois de criado: adjust_stock (entrada/saída/ajuste, com histórico).
create or replace function public.repair_save_component(p_id uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.repair_require_stock_office();
  v_name text := trim(coalesce(p_data ->> 'name', ''));
  v_cat uuid := nullif(p_data ->> 'category_id', '')::uuid;
  v_sku text := nullif(trim(coalesce(p_data ->> 'sku', '')), '');
  v_low int := coalesce(nullif(p_data ->> 'low_stock_threshold', '')::int, 1);
  v_init int := coalesce(nullif(p_data ->> 'initial_stock', '')::int, 0);
  v_arch boolean := coalesce((p_data ->> 'archived')::boolean, false);
  v_pid uuid; v_vid uuid; v_kind text; v_base text; v_slug text; v_n int := 1;
begin
  if char_length(v_name) not between 2 and 120 then raise exception 'O nome deve ter de 2 a 120 caracteres.'; end if;
  if exists (select 1 from public.products where store_id = v_store and lower(name) = lower(v_name) and (p_id is null or id <> p_id)) then
    raise exception 'Já existe um item com este nome no estoque.';
  end if;
  if v_cat is not null and not exists (select 1 from public.categories where id = v_cat and store_id = v_store and stock_kind = 'internal') then
    raise exception 'Escolha uma categoria do estoque interno.';
  end if;
  if v_sku is not null and char_length(v_sku) > 60 then raise exception 'Código (SKU) com até 60 caracteres.'; end if;
  if v_low not between 0 and 100000 then raise exception 'Estoque mínimo inválido.'; end if;
  if v_init not between 0 and 1000000 then raise exception 'Quantidade inicial inválida.'; end if;

  if p_id is null then
    v_base := public.slugify(v_name); v_slug := v_base;
    while exists (select 1 from public.products where store_id = v_store and slug = v_slug) loop
      v_n := v_n + 1; v_slug := v_base || '-' || v_n;
    end loop;
    insert into public.products (store_id, category_id, name, slug, price, is_active, is_archived, option_names, stock_kind)
    values (v_store, v_cat, v_name, v_slug, 0, false, v_arch, '{}', 'internal')
    returning id into v_pid;
    begin
      insert into public.product_variants (store_id, product_id, options, sku, stock, low_stock_threshold, is_active)
      values (v_store, v_pid, '{}'::jsonb, v_sku, v_init, v_low, true)
      returning id into v_vid;
    exception when unique_violation then raise exception 'Já existe um item com este código (SKU).';
    end;
    if v_init > 0 then
      insert into public.stock_movements (store_id, variant_id, product_id, type, quantity_before, quantity_change, quantity_after, reason, created_by)
      values (v_store, v_vid, v_pid, 'entry', 0, v_init, v_init, 'Estoque inicial', auth.uid());
    end if;
  else
    select stock_kind into v_kind from public.products where id = p_id and store_id = v_store for update;
    if v_kind is null then raise exception 'Item não encontrado.'; end if;
    if v_kind <> 'internal' then raise exception 'Este item é um produto de venda. Edite-o na aba "Produtos para venda".'; end if;
    update public.products set name = v_name, category_id = v_cat, is_archived = v_arch where id = p_id and store_id = v_store;
    v_pid := p_id;
    update public.product_variants set low_stock_threshold = v_low where product_id = v_pid and store_id = v_store;
    if (select count(*) from public.product_variants where product_id = v_pid) = 1 then
      begin
        update public.product_variants set sku = v_sku where product_id = v_pid and store_id = v_store returning id into v_vid;
      exception when unique_violation then raise exception 'Já existe um item com este código (SKU).';
      end;
    end if;
  end if;

  perform public.repair_upsert_stock_details(v_store, v_pid, p_data);
  return jsonb_build_object('id', v_pid, 'variant_id', v_vid);
end $$;
revoke all on function public.repair_save_component(uuid, jsonb) from public, anon;
grant execute on function public.repair_save_component(uuid, jsonb) to authenticated;

-- 6) Dados internos de um produto de venda (custo, fornecedor, observações) ----------------------------
-- Preço de venda, descrição, fotos e situação continuam no cadastro atual (admin_save_product).
create or replace function public.repair_set_product_details(p_product_id uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_store uuid := public.repair_require_stock_office();
begin
  if not exists (select 1 from public.products where id = p_product_id and store_id = v_store) then raise exception 'Item não encontrado.'; end if;
  perform public.repair_upsert_stock_details(v_store, p_product_id, p_data);
end $$;
revoke all on function public.repair_set_product_details(uuid, jsonb) from public, anon;
grant execute on function public.repair_set_product_details(uuid, jsonb) to authenticated;

-- 7) Reclassificar um item (venda <-> interno) — administrador ou gerente ---------------------------------
-- Para venda: o item fica INDISPONÍVEL até receber preço e ser ativado no cadastro de produtos.
-- A categoria precisa ser da nova finalidade (ou nenhuma).
create or replace function public.repair_set_stock_kind(p_product_id uuid, p_kind text, p_category_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_store uuid := public.repair_require_stock_office();
begin
  if public.current_staff_role() not in ('admin', 'manager') then raise exception 'Somente administrador ou gerente reclassifica itens.'; end if;
  if p_kind not in ('sale', 'internal') then raise exception 'Finalidade inválida (use sale ou internal).'; end if;
  if p_category_id is not null and not exists (select 1 from public.categories where id = p_category_id and store_id = v_store and stock_kind = p_kind) then
    raise exception 'A categoria escolhida não é da finalidade "%".', p_kind;
  end if;
  update public.products
     set stock_kind = p_kind,
         is_active = false,
         category_id = coalesce(p_category_id,
                                case when exists (select 1 from public.categories c where c.id = products.category_id and c.stock_kind = p_kind)
                                     then products.category_id end)
   where id = p_product_id and store_id = v_store;
  if not found then raise exception 'Item não encontrado.'; end if;
end $$;
revoke all on function public.repair_set_stock_kind(uuid, text, uuid) from public, anon;
grant execute on function public.repair_set_stock_kind(uuid, text, uuid) to authenticated;

-- 8) Consultas ------------------------------------------------------------------------------------
-- Componentes internos para escolher na OS (qualquer papel da equipe, inclusive técnico; sem custo)
create or replace function public.repair_list_components(p_include_archived boolean default false)
returns table (product_id uuid, variant_id uuid, name text, label text, category text, stock int, low_stock_threshold int,
               sku text, compatibility text, is_archived boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_store uuid := public.require_module('service_orders');
begin
  if public.current_staff_role() is null then raise exception 'Acesso negado.'; end if;
  return query
    select p.id, pv.id, p.name, pv.label, c.name, pv.stock, pv.low_stock_threshold, pv.sku, d.compatibility, p.is_archived
      from public.products p
      join public.product_variants pv on pv.product_id = p.id and pv.store_id = p.store_id
      left join public.categories c on c.id = p.category_id
      left join public.product_stock_details d on d.product_id = p.id
     where p.store_id = v_store and p.stock_kind = 'internal' and pv.is_active and (p_include_archived or not p.is_archived)
     order by c.name nulls last, p.name, pv.label;
end $$;
revoke all on function public.repair_list_components(boolean) from public, anon;
grant execute on function public.repair_list_components(boolean) to authenticated;

-- Itens no estoque mínimo ou abaixo (reposição). p_kind: null = todos | 'sale' | 'internal'
create or replace function public.repair_stock_alerts(p_kind text default null)
returns table (product_id uuid, variant_id uuid, stock_kind text, name text, label text, stock int, low_stock_threshold int, supplier text)
language plpgsql stable security definer set search_path = public as $$
declare v_store uuid := public.repair_require_stock_office();
begin
  if p_kind is not null and p_kind not in ('sale', 'internal') then raise exception 'Finalidade inválida.'; end if;
  return query
    select p.id, pv.id, p.stock_kind, p.name, pv.label, pv.stock, pv.low_stock_threshold, d.supplier
      from public.products p
      join public.product_variants pv on pv.product_id = p.id and pv.store_id = p.store_id
      left join public.product_stock_details d on d.product_id = p.id
     where p.store_id = v_store and not p.is_archived and pv.is_active and pv.stock <= pv.low_stock_threshold
       and (p_kind is null or p.stock_kind = p_kind)
     order by (pv.stock::numeric / greatest(pv.low_stock_threshold, 1)), p.name;
end $$;
revoke all on function public.repair_stock_alerts(text) from public, anon;
grant execute on function public.repair_stock_alerts(text) to authenticated;

-- Consumo de peças nas OS por período (líquido: baixas na conclusão menos devoluções por retrabalho)
create or replace function public.repair_parts_consumption(p_from date, p_to date)
returns table (product_id uuid, name text, stock_kind text, quantity bigint, os_count bigint, cost_total numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_store uuid := public.repair_require_stock_office(); v_tz text := 'America/Sao_Paulo';
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 731 then raise exception 'Período inválido (até 2 anos).'; end if;
  return query
    select p.id, p.name, p.stock_kind, sum(-m.quantity_change)::bigint, count(distinct m.service_order_id)::bigint,
           round(sum(-m.quantity_change) * coalesce(max(d.cost_price), 0), 2)
      from public.stock_movements m
      join public.products p on p.id = m.product_id
      left join public.product_stock_details d on d.product_id = p.id
     where m.store_id = v_store and m.service_order_id is not null
       and (m.created_at at time zone v_tz)::date between p_from and p_to
     group by p.id, p.name, p.stock_kind
    having sum(-m.quantity_change) <> 0
     order by 4 desc, p.name;
end $$;
revoke all on function public.repair_parts_consumption(date, date) from public, anon;
grant execute on function public.repair_parts_consumption(date, date) to authenticated;

-- 9) Itens da OS: a peça do estoque leva o CUSTO cadastrado quando o custo não é informado.
--    Mesma função da 0019; mudanças: busca do custo e reinício das variáveis da peça a cada item.
create or replace function public.repair_save_service_items(p_id uuid, p_items jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role();
  so public.service_orders%rowtype; it record; v_var record; v_desc text; v_price numeric; v_cost numeric; v_pos int := 0; n_after public.service_orders%rowtype;
begin
  if v_role is null then raise exception 'Acesso negado.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then raise exception 'Informe até 50 itens.'; end if;
  select * into so from public.service_orders where id = p_id and store_id = v_store for update;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if so.status not in ('awaiting_evaluation', 'in_analysis', 'awaiting_approval', 'awaiting_parts', 'in_repair') then
    raise exception 'Não é possível alterar os itens neste status.';
  end if;

  delete from public.service_order_items where service_order_id = p_id and store_id = v_store;   -- nada foi baixado do estoque antes de "concluído"
  for it in
    select * from jsonb_to_recordset(p_items) as t(kind text, variant_id uuid, description text, quantity int, unit_price numeric, unit_cost numeric)
  loop
    if it.kind is null or it.kind not in ('service', 'part', 'other') then raise exception 'Tipo de item inválido.'; end if;
    if it.quantity is null or it.quantity not between 1 and 9999 then raise exception 'Quantidade inválida (1 a 9999).'; end if;
    v_desc := nullif(trim(coalesce(it.description, '')), '');
    v_price := it.unit_price; v_cost := it.unit_cost;
    if it.variant_id is not null then
      if it.kind <> 'part' then raise exception 'Somente peças podem vir do estoque.'; end if;
      select p.name || case when pv.label <> '' then ' — ' || pv.label else '' end as nm, coalesce(pv.price_override, p.promo_price, p.price) as pr,
             d.cost_price as cost
        into v_var
        from public.product_variants pv join public.products p on p.id = pv.product_id
        left join public.product_stock_details d on d.product_id = p.id
       where pv.id = it.variant_id and pv.store_id = v_store;
      if not found then raise exception 'Peça não encontrada no estoque.'; end if;
      v_desc := coalesce(v_desc, v_var.nm); v_price := coalesce(v_price, v_var.pr); v_cost := coalesce(v_cost, v_var.cost);
    end if;
    if v_desc is null or char_length(v_desc) > 200 then raise exception 'Descreva cada item (até 200 caracteres).'; end if;
    if v_price is null or v_price < 0 or v_price > 1000000 then raise exception 'Informe o valor de cada item.'; end if;
    if v_cost is not null and (v_cost < 0 or v_cost > 1000000) then raise exception 'Custo inválido.'; end if;
    v_pos := v_pos + 1;
    insert into public.service_order_items (store_id, service_order_id, position, kind, variant_id, description, quantity, unit_price, unit_cost)
    values (v_store, p_id, v_pos, it.kind, it.variant_id, v_desc, it.quantity, round(v_price, 2), round(v_cost, 2));
  end loop;
  perform public.repair_recalc(p_id);

  select * into n_after from public.service_orders where id = p_id;
  if n_after.budget_approved_at is not null then
    if n_after.status = 'awaiting_approval' and n_after.total is distinct from n_after.approved_total then
      update public.service_orders set budget_approved_at = null, budget_approved_via = null, approved_total = null where id = p_id;
      insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by)
      values (v_store, p_id, 'budget', 'Orçamento alterado: a aprovação anterior foi cancelada e precisa ser refeita.', true, auth.uid());
    elsif n_after.status in ('awaiting_parts', 'in_repair') and n_after.total > coalesce(n_after.approved_total, 0) then
      raise exception 'O valor (R$ %) passou do orçamento aprovado (R$ %). Volte a OS para "Aguardando aprovação" e peça nova aprovação do cliente.',
        n_after.total, coalesce(n_after.approved_total, 0);
    end if;
  end if;
  insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by)
  values (v_store, p_id, 'item', 'Itens do orçamento atualizados.', false, auth.uid());
end $$;
revoke all on function public.repair_save_service_items(uuid, jsonb) from public, anon;
grant execute on function public.repair_save_service_items(uuid, jsonb) to authenticated;

commit;
