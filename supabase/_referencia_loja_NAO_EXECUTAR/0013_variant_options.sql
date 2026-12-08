-- =========================================================================================
-- 0013 — Variações flexíveis (opções livres: Cor, Tamanho, Modelo, Material...)
--
-- O que muda (sem apagar nem zerar nada):
--   • products.option_names   -> nomes das opções do produto, em ordem (ex.: {Cor,Tamanho}). Vazio = produto simples.
--   • product_variants.options -> valores da combinação (ex.: {"Cor":"Preto","Tamanho":"P"}).
--   • product_variants.label / option_key -> rótulo ("Preto / P") e chave única normalizada, mantidos por gatilho.
--   • size e color continuam existindo, agora como "espelho" das opções chamadas Tamanho e Cor
--     (a loja e os filtros continuam funcionando sem mudanças).
--   • order_items.variant_label -> rótulo gravado no pedido (histórico não depende do cadastro atual).
--   • Unicidade passa a ser (produto, combinação) e não mais (produto, tamanho, cor).
-- Produtos existentes são convertidos automaticamente para as opções Cor e Tamanho.
-- Estoque, vendas, movimentações e estornos não são tocados.
-- =========================================================================================

-- 1) Colunas novas ------------------------------------------------------------------------
alter table public.products add column if not exists option_names text[] not null default '{}';

alter table public.product_variants add column if not exists options    jsonb not null default '{}'::jsonb;
alter table public.product_variants add column if not exists label      text  not null default '';
alter table public.product_variants add column if not exists option_key text  not null default '';
alter table public.product_variants alter column size  set default '';
alter table public.product_variants alter column color set default '';
do $$ begin
  alter table public.product_variants add constraint variants_options_is_object check (jsonb_typeof(options) = 'object');
exception when duplicate_object then null; end $$;

alter table public.order_items add column if not exists variant_label text;
alter table public.order_items alter column size  set default '';
alter table public.order_items alter column color set default '';

-- 2) Gatilho: calcula rótulo, chave e os espelhos size/color a partir das opções ------------
create or replace function public.variant_compute()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_names text[]; n text; v text; parts text[] := '{}'; keys text[] := '{}'; sz text := ''; cl text := '';
begin
  select option_names into v_names from public.products where id = new.product_id;
  new.options := coalesce(new.options, '{}'::jsonb);

  -- Compatibilidade: linha antiga (só size/color) em produto que ainda não tem opções definidas
  if coalesce(array_length(v_names, 1), 0) = 0 and new.options = '{}'::jsonb and (new.size <> '' or new.color <> '') then
    new.label      := array_to_string(array(select p from unnest(array[new.color, new.size]) p where p <> ''), ' / ');
    new.option_key := lower(new.color) || '|' || lower(new.size);
    return new;
  end if;

  foreach n in array coalesce(v_names, '{}') loop
    v := trim(coalesce(new.options ->> n, ''));
    parts := parts || v;
    keys  := keys  || lower(v);
    if lower(n) in ('tamanho', 'tam', 'size') then sz := v; end if;
    if lower(n) in ('cor', 'color') then cl := v; end if;
  end loop;

  new.label      := array_to_string(array(select p from unnest(parts) p where p <> ''), ' / ');
  new.option_key := array_to_string(keys, '|');
  new.size       := sz;
  new.color      := cl;
  return new;
end $$;

drop trigger if exists trg_variants_compute on public.product_variants;
create trigger trg_variants_compute before insert or update on public.product_variants
  for each row execute function public.variant_compute();

-- 3) Conversão dos produtos existentes (Cor + Tamanho). Só mexe no que ainda não foi convertido.
update public.products p
   set option_names = array['Cor', 'Tamanho']
 where coalesce(array_length(p.option_names, 1), 0) = 0
   and exists (select 1 from public.product_variants v where v.product_id = p.id and (v.size <> '' or v.color <> ''));

update public.product_variants v
   set options = jsonb_build_object('Cor', v.color, 'Tamanho', v.size)
 where v.options = '{}'::jsonb and (v.size <> '' or v.color <> '');   -- o gatilho preenche label e option_key

update public.order_items
   set variant_label = array_to_string(array(select p from unnest(array[color, size]) p where p <> ''), ' / ')
 where variant_label is null;

-- 4) Unicidade por combinação (sem diferenciar maiúsculas) --------------------------------
do $$
declare dup record;
begin
  select p.name, v.option_key, count(*) as n into dup
    from public.product_variants v join public.products p on p.id = v.product_id
   group by p.name, v.product_id, v.option_key having count(*) > 1 limit 1;
  if found then
    raise exception 'Migração interrompida: o produto "%" tem variações repetidas (%). Ajuste-as e rode de novo.', dup.name, dup.option_key;
  end if;
end $$;

alter table public.product_variants drop constraint if exists product_variants_product_id_size_color_key;
do $$ begin
  alter table public.product_variants add constraint variants_product_option_key unique (product_id, option_key);
exception when duplicate_table or duplicate_object then null; end $$;

-- 5) Resumo do pedido: inclui o rótulo ----------------------------------------------------
create or replace function public.order_json(p_order_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', o.id, 'code', o.code, 'customer_name', o.customer_name,
    'notes', o.notes, 'total', o.total, 'created_at', o.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', i.product_name, 'size', i.size, 'color', i.color, 'variant_label', i.variant_label,
        'unit_price', i.unit_price, 'quantity', i.quantity, 'subtotal', i.subtotal
      ) order by i.product_name)
      from public.order_items i where i.order_id = o.id
    ), '[]'::jsonb))
  from public.orders o where o.id = p_order_id
$$;

-- ---------------------------------------------------------
-- Funções de venda: passam a gravar o rótulo da variação (cópia fiel das versões da 0011, com 3 ajustes pontuais)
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
begin
  if p_store_id is null or not public.store_is_active(p_store_id) then
    raise exception 'Loja não encontrada.';
  end if;
  if p_idempotency_key is null then
    raise exception 'Requisição inválida.';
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

create or replace function public.update_order_items(p_order_id uuid, p_items jsonb, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_store uuid;
  err text; o public.orders%rowtype; x record; v record;
  keep uuid[] := '{}'; new_id uuid; v_total numeric(12,2);
begin
  v_store := public.current_store_id();
  if v_store is null then raise exception 'Acesso negado.'; end if;

  err := public.check_store_pin(p_pin);
  if err is not null then return jsonb_build_object('ok', false, 'error', err); end if;

  select * into o from public.orders where id = p_order_id and store_id = v_store for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if o.status not in ('awaiting_confirmation', 'in_progress') then
    raise exception 'Este pedido não pode mais ser editado.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'O pedido precisa ter de 1 a 50 itens.';
  end if;

  for x in
    select * from jsonb_to_recordset(p_items) as t(item_id uuid, variant_id uuid, quantity int, unit_price numeric)
  loop
    if x.quantity is null or x.quantity < 1 or x.quantity > 999 then raise exception 'Quantidade inválida.'; end if;
    if x.unit_price is null or x.unit_price < 0 or x.unit_price > 1000000 then raise exception 'Preço inválido.'; end if;

    if x.item_id is not null then
      update public.order_items
         set quantity = x.quantity, unit_price = round(x.unit_price, 2),
             subtotal = round(x.unit_price, 2) * x.quantity
       where id = x.item_id and order_id = p_order_id;
      if not found then raise exception 'Item do pedido não encontrado.'; end if;
      keep := keep || x.item_id;
    else
      select pv.size, pv.color, pv.label, p.name into v
        from public.product_variants pv join public.products p on p.id = pv.product_id
       where pv.id = x.variant_id and pv.store_id = v_store;
      if not found then raise exception 'Produto não encontrado.'; end if;

      insert into public.order_items (order_id, variant_id, product_name, size, color, variant_label, unit_price, quantity, subtotal)
      values (p_order_id, x.variant_id, v.name, v.size, v.color, v.label,
              round(x.unit_price, 2), x.quantity, round(x.unit_price, 2) * x.quantity)
      returning id into new_id;
      keep := keep || new_id;
    end if;
  end loop;

  delete from public.order_items where order_id = p_order_id and id <> all (keep);

  select coalesce(sum(subtotal), 0) into v_total from public.order_items where order_id = p_order_id;
  update public.orders set total = v_total, was_edited = true where id = p_order_id;

  insert into public.order_events (order_id, type, details, created_by)
  values (p_order_id, 'items_updated', jsonb_build_object('total', v_total, 'lines', jsonb_array_length(p_items)), auth.uid());

  return jsonb_build_object('ok', true, 'total', v_total);
end $$;

create or replace function public.admin_create_order(
  p_customer_name   text,
  p_customer_phone  text,
  p_notes           text,
  p_items           jsonb,
  p_pin             text,
  p_idempotency_key uuid
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_store uuid;
  err text; o public.orders%rowtype; x record; v record;
  v_total numeric(12,2) := 0; seen uuid[] := '{}';
begin
  v_store := public.current_store_id();
  if v_store is null then raise exception 'Acesso negado.'; end if;
  if p_idempotency_key is null then raise exception 'Requisição inválida.'; end if;
  if char_length(trim(coalesce(p_customer_name, ''))) < 2 or char_length(coalesce(p_customer_name, '')) > 80 then
    raise exception 'Informe o nome do cliente (de 2 a 80 caracteres).';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'O pedido precisa ter de 1 a 50 itens.';
  end if;

  -- Mesma regra de segurança dos demais pedidos: código de 4 dígitos validado no banco
  err := public.check_store_pin(p_pin);
  if err is not null then return jsonb_build_object('ok', false, 'error', err); end if;

  insert into public.orders (customer_name, customer_phone, notes, total, idempotency_key, source)
  values (
    trim(p_customer_name),
    nullif(left(trim(coalesce(p_customer_phone, '')), 30), ''),
    nullif(left(trim(coalesce(p_notes, '')), 500), ''),
    0, p_idempotency_key, 'admin')
  on conflict (idempotency_key) do nothing
  returning * into o;

  -- Mesmo envio repetido: devolve o pedido que já existe (não duplica)
  if o.id is null then
    select * into o from public.orders where idempotency_key = p_idempotency_key and store_id = v_store;
    return jsonb_build_object('ok', true, 'order', public.order_json(o.id));
  end if;

  for x in
    select * from jsonb_to_recordset(p_items) as t(variant_id uuid, quantity int, unit_price numeric)
  loop
    if x.variant_id is null then raise exception 'Item inválido.'; end if;
    if x.variant_id = any(seen) then raise exception 'Há produtos repetidos no pedido.'; end if;
    seen := seen || x.variant_id;
    if x.quantity is null or x.quantity < 1 or x.quantity > 999 then raise exception 'Quantidade inválida.'; end if;
    if x.unit_price is null or x.unit_price < 0 or x.unit_price > 1000000 then raise exception 'Preço inválido.'; end if;

    select pv.size, pv.color, pv.label, pv.stock, p.name into v
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
     where pv.id = x.variant_id and pv.store_id = v_store and pv.is_active and p.is_active;
    if not found then raise exception 'Um dos produtos não está mais disponível.'; end if;
    if v.stock < x.quantity then
      raise exception 'Estoque insuficiente: % tem apenas % unidade(s).', v.name || case when v.label <> '' then ' (' || v.label || ')' else '' end, v.stock;
    end if;

    insert into public.order_items (order_id, variant_id, product_name, size, color, variant_label, unit_price, quantity, subtotal)
    values (o.id, x.variant_id, v.name, v.size, v.color, v.label, round(x.unit_price, 2), x.quantity, round(x.unit_price, 2) * x.quantity);

    v_total := v_total + round(x.unit_price, 2) * x.quantity;
  end loop;

  update public.orders set total = v_total where id = o.id;

  insert into public.order_events (order_id, type, details, created_by)
  values (o.id, 'created_manually', jsonb_build_object('total', v_total), auth.uid());

  return jsonb_build_object('ok', true, 'order', public.order_json(o.id));
end $$;

create or replace function public.list_sales(
  p_from date, p_to date,
  p_method uuid default null, p_q text default null, p_product text default null, p_adjust text default null,
  p_limit int default 20, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_store uuid; r jsonb; v_q text; v_p text; v_adj text;
begin
  v_store := public.current_store_id();
  if v_store is null then raise exception 'Acesso negado.'; end if;
  v_q := nullif(trim(coalesce(p_q, '')), '');
  v_p := nullif(trim(coalesce(p_product, '')), '');
  v_adj := nullif(trim(coalesce(p_adjust, '')), '');
  if v_adj is not null and v_adj not in ('none', 'partial', 'full') then raise exception 'Filtro de estorno inválido.'; end if;

  with f as (
    select s.*, o.code, o.customer_name
      from public.sales s
      join public.orders o on o.id = s.order_id
     where s.store_id = v_store and (s.sold_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
       and (p_method is null or s.payment_method_id = p_method)
       and (v_q is null or o.customer_name ilike '%' || v_q || '%' or o.code ilike '%' || v_q || '%')
       and (v_p is null or exists (
             select 1 from public.order_items i
              where i.order_id = s.order_id and i.product_name ilike '%' || v_p || '%'))
       and (v_adj is null
            or (v_adj = 'none'    and s.refunded_amount = 0 and s.retro_discount_amount = 0)
            or (v_adj = 'partial' and (s.refunded_amount > 0 or s.retro_discount_amount > 0) and s.net_total > 0)
            or (v_adj = 'full'    and s.total > 0 and s.net_total <= 0))
  )
  select jsonb_build_object(
    'count', (select count(*) from f),
    'total', coalesce((select sum(net_total) from f), 0),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.sold_at desc)
        from (
          select f.id, f.sold_at, f.total, f.subtotal, f.discount_amount,
                 f.refunded_amount as refunded, f.retro_discount_amount as retro, f.net_total as net,
                 f.status, f.payment_method_name as method, f.code, f.customer_name as customer, f.order_id,
                 (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'size', i.size, 'color', i.color, 'label', i.variant_label, 'qty', i.quantity)
                                            order by i.product_name), '[]'::jsonb)
                    from public.order_items i where i.order_id = f.order_id) as items
            from f
           order by f.sold_at desc
           limit least(greatest(p_limit, 1), 5000) offset greatest(p_offset, 0)
        ) x
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- ---------------------------------------------------------
-- Salvar produto + opções + variações + estoque em UMA transação.
--   options          : nomes das opções, em ordem (0 a 3). Vazio = produto simples (1 variação).
--   variants[]       : {id?, options:{Cor:"Preto",...}, color_hex, sku, price_override, stock,
--                       expected_stock?, low_stock_threshold, is_active}
--                      • sem id  -> variação nova (stock = estoque inicial)
--                      • com id  -> atualiza; se "stock" mudou, registra a movimentação. Se "expected_stock"
--                        não bate com o estoque atual (alguém vendeu/ajustou no meio tempo), NADA é salvo.
--   delete_variants[]: ids a excluir (bloqueado se a variação já aparece em algum pedido/venda)
--   reason           : motivo gravado nas movimentações de estoque desta edição
-- ---------------------------------------------------------
create or replace function public.admin_save_product(p_id uuid, p_data jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_store uuid;
  v_name text; v_desc text; v_cat uuid; v_price numeric; v_promo numeric; v_feat boolean;
  v_status text; v_badge text; v_slug text; v_base text; v_n int := 1;
  pid uuid; x record; cur record; vid uuid; v_hex text; v_reason text;
  v_names text[] := '{}'; n text; v_val text; v_opts jsonb; v_key text; v_keys text[]; v_seen text[] := '{}';
  v_count int; d uuid; v_old text;
begin
  v_store := public.current_store_id();
  if v_store is null then raise exception 'Acesso negado.'; end if;

  v_name := trim(coalesce(p_data->>'name', ''));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then raise exception 'O nome deve ter de 2 a 120 caracteres.'; end if;
  if exists (select 1 from public.products where store_id = v_store and lower(name) = lower(v_name) and (p_id is null or id <> p_id)) then
    raise exception 'Já existe um produto com este nome.';
  end if;

  v_desc := nullif(left(trim(coalesce(p_data->>'description', '')), 3000), '');
  v_cat  := nullif(p_data->>'category_id', '')::uuid;
  if v_cat is not null and not exists (select 1 from public.categories where id = v_cat and store_id = v_store) then raise exception 'Categoria inválida.'; end if;

  v_price := round((p_data->>'price')::numeric, 2);
  if v_price is null or v_price < 0 or v_price > 1000000 then raise exception 'Preço inválido.'; end if;
  v_promo := nullif(p_data->>'promo_price', '')::numeric;
  if v_promo is not null then
    v_promo := round(v_promo, 2);
    if v_promo < 0 or v_promo >= v_price then raise exception 'O preço promocional deve ser menor que o preço normal.'; end if;
  end if;

  v_feat   := coalesce((p_data->>'is_featured')::boolean, false);
  v_status := coalesce(p_data->>'status', 'active');
  if v_status not in ('active', 'unavailable', 'archived') then raise exception 'Situação inválida.'; end if;
  v_badge := nullif(p_data->>'badge_override', '');
  if v_badge is not null and v_badge not in ('new', 'bestseller', 'none') then raise exception 'Selo inválido.'; end if;
  v_reason := nullif(left(trim(coalesce(p_data->>'reason', '')), 200), '');

  -- Opções (nomes)
  if jsonb_typeof(p_data->'options') = 'array' then
    select coalesce(array_agg(trim(t.value) order by t.ord), '{}') into v_names
      from jsonb_array_elements_text(p_data->'options') with ordinality as t(value, ord);
  end if;
  if coalesce(array_length(v_names, 1), 0) > 3 then raise exception 'Use no máximo 3 opções por produto (ex.: Cor, Tamanho, Modelo).'; end if;
  foreach n in array v_names loop
    if char_length(n) not between 1 and 20 then raise exception 'O nome de cada opção deve ter de 1 a 20 caracteres.'; end if;
  end loop;
  if (select count(distinct lower(t)) from unnest(v_names) t) <> coalesce(array_length(v_names, 1), 0) then
    raise exception 'Há opções com o mesmo nome.';
  end if;

  if jsonb_typeof(p_data->'variants') <> 'array' or jsonb_array_length(p_data->'variants') not between 1 and 200 then
    raise exception 'Cadastre de 1 a 200 variações.';
  end if;
  if coalesce(array_length(v_names, 1), 0) = 0 and jsonb_array_length(p_data->'variants') <> 1 then
    raise exception 'Produto sem opções tem uma única variação.';
  end if;

  if p_id is null then
    v_base := lower(translate(v_name, 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn'));
    v_base := trim(both '-' from regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'));
    if v_base = '' then v_base := 'produto'; end if;
    v_slug := v_base;
    while exists (select 1 from public.products where store_id = v_store and slug = v_slug) loop
      v_n := v_n + 1; v_slug := v_base || '-' || v_n;
    end loop;

    insert into public.products (category_id, name, slug, description, price, promo_price, is_active, is_archived, is_featured, badge_override, option_names)
    values (v_cat, v_name, v_slug, v_desc, v_price, v_promo, v_status = 'active', v_status = 'archived', v_feat, v_badge, v_names)
    returning id into pid;
  else
    update public.products
       set category_id = v_cat, name = v_name, description = v_desc, price = v_price, promo_price = v_promo,
           is_active = (v_status = 'active'), is_archived = (v_status = 'archived'),
           is_featured = v_feat, badge_override = v_badge, option_names = v_names
     where id = p_id and store_id = v_store
    returning id, slug into pid, v_slug;
    if not found then raise exception 'Produto não encontrado.'; end if;
  end if;

  begin
    -- Exclusões primeiro (liberam a combinação para reutilização)
    if jsonb_typeof(p_data->'delete_variants') = 'array' then
      for d in select (t.value)::uuid from jsonb_array_elements_text(p_data->'delete_variants') as t(value) loop
        select label into v_old from public.product_variants where id = d and product_id = pid and store_id = v_store for update;
        if not found then raise exception 'Variação a excluir não encontrada neste produto.'; end if;
        if exists (select 1 from public.order_items where variant_id = d) then
          raise exception 'A variação "%" já aparece em pedidos ou vendas e não pode ser excluída. Desative-a para tirá-la da loja.', v_old;
        end if;
        delete from public.stock_movements where variant_id = d and store_id = v_store;
        delete from public.product_variants where id = d and product_id = pid;
      end loop;
    end if;

    for x in
      select * from jsonb_to_recordset(p_data->'variants')
        as t(id uuid, options jsonb, color_hex text, sku text, price_override numeric,
             stock int, expected_stock int, low_stock_threshold int, is_active boolean)
    loop
      -- Valores da combinação: um por opção, todos obrigatórios
      v_opts := '{}'::jsonb; v_keys := '{}';
      foreach n in array v_names loop
        v_val := trim(coalesce(x.options ->> n, ''));
        if char_length(v_val) not between 1 and 30 then raise exception 'Informe o valor de "%" (até 30 caracteres) em todas as variações.', n; end if;
        v_opts := v_opts || jsonb_build_object(n, v_val);
        v_keys := v_keys || lower(v_val);
      end loop;
      v_key := array_to_string(v_keys, '|');
      if v_key = any(v_seen) then raise exception 'Combinação repetida: %.', array_to_string(array(select jsonb_each_text.value from jsonb_each_text(v_opts)), ' / '); end if;
      v_seen := v_seen || v_key;

      v_hex := case when x.color_hex ~ '^#[0-9a-fA-F]{6}$' then x.color_hex else null end;
      if x.price_override is not null and (x.price_override < 0 or x.price_override > 1000000) then raise exception 'Preço da variação inválido.'; end if;
      if coalesce(x.low_stock_threshold, 3) not between 0 and 1000 then raise exception 'Alerta de estoque baixo inválido.'; end if;
      if x.stock is not null and x.stock not between 0 and 1000000 then raise exception 'Estoque inválido.'; end if;

      if x.id is not null then
        select stock, label into cur from public.product_variants where id = x.id and product_id = pid and store_id = v_store for update;
        if not found then raise exception 'Variação não encontrada neste produto.'; end if;

        if x.stock is not null and x.stock <> cur.stock then
          if x.expected_stock is not null and x.expected_stock <> cur.stock then
            raise exception 'O estoque de "%" mudou desde que você abriu a tela (era %, agora é %). Nada foi salvo: recarregue a página e refaça a alteração.',
              cur.label, x.expected_stock, cur.stock;
          end if;
          insert into public.stock_movements (variant_id, product_id, type, quantity_before, quantity_change, quantity_after, reason, created_by)
          values (x.id, pid, 'adjustment', cur.stock, x.stock - cur.stock, x.stock, coalesce(v_reason, 'Ajuste na planilha de estoque'), auth.uid());
        end if;

        update public.product_variants
           set options = v_opts, color_hex = v_hex, sku = nullif(trim(coalesce(x.sku, '')), ''),
               price_override = x.price_override, low_stock_threshold = coalesce(x.low_stock_threshold, 3),
               is_active = coalesce(x.is_active, true), stock = coalesce(x.stock, cur.stock)
         where id = x.id;
      else
        insert into public.product_variants (product_id, options, color_hex, sku, price_override, stock, low_stock_threshold, is_active)
        values (pid, v_opts, v_hex, nullif(trim(coalesce(x.sku, '')), ''), x.price_override,
                coalesce(x.stock, 0), coalesce(x.low_stock_threshold, 3), coalesce(x.is_active, true))
        returning id into vid;
        if coalesce(x.stock, 0) > 0 then
          insert into public.stock_movements (variant_id, product_id, type, quantity_before, quantity_change, quantity_after, reason, created_by)
          values (vid, pid, 'entry', 0, x.stock, x.stock, 'Estoque inicial', auth.uid());
        end if;
      end if;
    end loop;
  exception when unique_violation then
    raise exception 'Já existe uma variação com a mesma combinação (ou o SKU está repetido).';
  end;

  select count(*) into v_count from public.product_variants where product_id = pid;
  if v_count not between 1 and 200 then raise exception 'O produto precisa ter de 1 a 200 variações.'; end if;

  return jsonb_build_object('ok', true, 'id', pid, 'slug', v_slug);
end $$;
revoke all on function public.admin_save_product(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_product(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------
-- Devolver ao estoque os itens de uma venda TOTALMENTE estornada (ação opcional e explícita).
-- O estorno continua sendo só financeiro (como já era); esta função é o complemento para quando
-- a mercadoria realmente voltou. Cada variação recebe de volta exatamente a quantidade vendida
-- dela. Só roda uma vez por venda e exige o código de autorização.
-- ---------------------------------------------------------
create or replace function public.restock_sale(p_sale_id uuid, p_pin text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_store uuid; s public.sales%rowtype; o public.orders%rowtype; err text; r record; v record; n int := 0;
begin
  v_store := public.current_store_id();
  if v_store is null then raise exception 'Acesso negado.'; end if;

  select * into s from public.sales where id = p_sale_id and store_id = v_store for update;
  if not found then raise exception 'Venda não encontrada.'; end if;
  if s.status <> 'refunded' then
    raise exception 'Só é possível devolver ao estoque os itens de uma venda totalmente estornada.';
  end if;
  if exists (select 1 from public.stock_movements where order_id = s.order_id and type = 'refund' and store_id = v_store) then
    raise exception 'Os itens desta venda já foram devolvidos ao estoque.';
  end if;

  err := public.check_store_pin(p_pin);
  if err is not null then return jsonb_build_object('ok', false, 'error', err); end if;

  select * into o from public.orders where id = s.order_id;

  for r in
    select oi.variant_id, sum(oi.quantity)::int as qty
      from public.order_items oi where oi.order_id = s.order_id
     group by oi.variant_id order by oi.variant_id
  loop
    continue when r.variant_id is null;     -- variação já excluída do catálogo: nada a devolver
    select stock, product_id into v from public.product_variants where id = r.variant_id and store_id = v_store for update;
    continue when not found;

    update public.product_variants set stock = stock + r.qty where id = r.variant_id;
    insert into public.stock_movements
      (variant_id, product_id, type, quantity_before, quantity_change, quantity_after, reason, order_id, created_by)
    values (r.variant_id, v.product_id, 'refund', v.stock, r.qty, v.stock + r.qty, 'Devolução ao estoque — venda ' || o.code, o.id, auth.uid());
    n := n + 1;
  end loop;

  return jsonb_build_object('ok', true, 'variants', n);
end $$;
revoke all on function public.restock_sale(uuid, text) from public, anon;
grant execute on function public.restock_sale(uuid, text) to authenticated;
