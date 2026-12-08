-- =========================================================================================
-- ROLLBACK da 0021 (estoque interno × venda).  Faça BACKUP antes.
--
-- Efeito: some a diferença entre "uso interno" e "venda". Os componentes internos CONTINUAM cadastrados (com estoque e
-- histórico), mas passam a ser itens comuns INDISPONÍVEIS (não aparecem no site enquanto ninguém os ativar).
-- Custo, fornecedor, compatibilidade e observações (product_stock_details) são APAGADOS.
-- Nenhuma OS, venda, pedido ou movimentação de estoque é tocada.
-- =========================================================================================
begin;

drop function if exists public.repair_parts_consumption(date, date);
drop function if exists public.repair_stock_alerts(text);
drop function if exists public.repair_list_components(boolean);
drop function if exists public.repair_set_stock_kind(uuid, text, uuid);
drop function if exists public.repair_set_product_details(uuid, jsonb);
drop function if exists public.repair_save_component(uuid, jsonb);
drop function if exists public.repair_save_category(uuid, jsonb);
drop function if exists public.repair_upsert_stock_details(uuid, uuid, jsonb);
drop function if exists public.repair_require_stock_office();

drop table if exists public.product_stock_details;

drop policy if exists repair_public_only_sale_products on public.products;
drop policy if exists repair_public_only_sale_categories on public.categories;
drop trigger if exists trg_products_internal_guard on public.products;
drop function if exists public.repair_internal_product_guard();
drop index if exists public.products_store_stock_kind_idx;
alter table public.products   drop constraint if exists products_stock_kind_check;
alter table public.categories drop constraint if exists categories_stock_kind_check;
alter table public.products   drop column if exists stock_kind;
alter table public.categories drop column if exists stock_kind;

-- Itens da OS: volta a versão da 0019 (sem custo automático)
create or replace function public.repair_save_service_items(p_id uuid, p_items jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role();
  so public.service_orders%rowtype; it record; v_var record; v_desc text; v_price numeric; v_pos int := 0; n_after public.service_orders%rowtype;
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
    v_price := it.unit_price;
    if it.variant_id is not null then
      if it.kind <> 'part' then raise exception 'Somente peças podem vir do estoque.'; end if;
      select p.name || case when pv.label <> '' then ' — ' || pv.label else '' end as nm, coalesce(pv.price_override, p.promo_price, p.price) as pr
        into v_var
        from public.product_variants pv join public.products p on p.id = pv.product_id
       where pv.id = it.variant_id and pv.store_id = v_store;
      if not found then raise exception 'Peça não encontrada no estoque.'; end if;
      v_desc := coalesce(v_desc, v_var.nm); v_price := coalesce(v_price, v_var.pr);
    end if;
    if v_desc is null or char_length(v_desc) > 200 then raise exception 'Descreva cada item (até 200 caracteres).'; end if;
    if v_price is null or v_price < 0 or v_price > 1000000 then raise exception 'Informe o valor de cada item.'; end if;
    if it.unit_cost is not null and (it.unit_cost < 0 or it.unit_cost > 1000000) then raise exception 'Custo inválido.'; end if;
    v_pos := v_pos + 1;
    insert into public.service_order_items (store_id, service_order_id, position, kind, variant_id, description, quantity, unit_price, unit_cost)
    values (v_store, p_id, v_pos, it.kind, it.variant_id, v_desc, it.quantity, round(v_price, 2), round(it.unit_cost, 2));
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
