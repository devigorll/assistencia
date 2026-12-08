-- =========================================================================================
-- 0019 — MÓDULO DE ORDENS DE SERVIÇO: FUNÇÕES (regras de negócio no banco)   Aplicar DEPOIS da 0018.
--
-- TODA gravação do módulo passa por estas funções (SECURITY DEFINER, search_path fixo, empresa e módulo
-- verificados, papel verificado, validação de entrada). O navegador nunca decide quem é administrador.
-- Papéis:  admin · manager · staff (atendimento) · technician (técnico: diagnóstico e andamento; sem financeiro).
-- Públicas (visitante): create_service_request, track_service_order, respond_service_budget — todas com limite de abuso.
-- Rollback: supabase/rollback/0016_0019_rollback.sql
-- =========================================================================================
begin;

-- ---------------------------------------------------------
-- Auxiliares (uso interno)
-- ---------------------------------------------------------
create or replace function public.repair_norm_phone(p text)
returns text language sql immutable set search_path = public as $$
  select case when length(d) >= 12 and left(d, 2) = '55' then substr(d, 3) else d end
    from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;
revoke all on function public.repair_norm_phone(text) from public, anon;

-- Transições válidas de status (espelhadas em src/lib/repair/status.ts; um teste automático confere a igualdade)
create or replace function public.repair_allowed_transitions(p_from text)
returns text[] language sql immutable set search_path = public as $$
  select case p_from
    when 'awaiting_evaluation' then array['in_analysis', 'cancelled']
    when 'in_analysis'         then array['awaiting_approval', 'cancelled']
    when 'awaiting_approval'   then array['awaiting_parts', 'in_repair', 'budget_rejected', 'cancelled']
    when 'awaiting_parts'      then array['in_repair', 'cancelled']
    when 'in_repair'           then array['awaiting_parts', 'completed', 'cancelled']
    when 'completed'           then array['delivered', 'in_repair']
    when 'budget_rejected'     then array['delivered', 'awaiting_approval']
    else array[]::text[]
  end
$$;
revoke all on function public.repair_allowed_transitions(text) from public, anon;

-- Recalcula serviços, peças, desconto e total a partir dos itens (o total nunca é digitado)
create or replace function public.repair_recalc(p_os uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_serv numeric(12,2); v_parts numeric(12,2); v_disc numeric(12,2);
begin
  select coalesce(sum(quantity * unit_price) filter (where kind <> 'part'), 0),
         coalesce(sum(quantity * unit_price) filter (where kind = 'part'), 0)
    into v_serv, v_parts
    from public.service_order_items where service_order_id = p_os;
  select discount into v_disc from public.service_orders where id = p_os;
  v_disc := least(coalesce(v_disc, 0), v_serv + v_parts);
  update public.service_orders
     set services_amount = v_serv, parts_amount = v_parts, discount = v_disc,
         total = greatest(0, v_serv + v_parts - v_disc)
   where id = p_os;
end $$;
revoke all on function public.repair_recalc(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------
-- CLIENTES
-- ---------------------------------------------------------
create or replace function public.repair_upsert_customer(
  p_id uuid, p_name text, p_phone text, p_email text, p_document text, p_notes text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_store uuid := public.require_module('customers'); v_role text := public.current_staff_role(); v_norm text; v_id uuid;
        v_name text := trim(coalesce(p_name, '')); v_email text := nullif(trim(coalesce(p_email, '')), '');
begin
  if v_role is null or v_role not in ('admin', 'manager', 'staff') then raise exception 'Seu perfil não tem permissão para esta ação.'; end if;
  v_norm := public.repair_norm_phone(p_phone);
  if char_length(v_name) not between 2 and 120 then raise exception 'Informe o nome do cliente (2 a 120 caracteres).'; end if;
  if v_norm !~ '^[0-9]{10,11}$' then raise exception 'Informe um telefone válido, com DDD.'; end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then raise exception 'E-mail inválido.'; end if;
  if char_length(coalesce(p_document, '')) > 20 then raise exception 'Documento muito longo.'; end if;
  if char_length(coalesce(p_notes, '')) > 1000 then raise exception 'Observações muito longas (máximo 1000 caracteres).'; end if;

  begin
    if p_id is null then
      insert into public.customers (store_id, name, phone, phone_norm, email, document, notes)
      values (v_store, v_name, trim(p_phone), v_norm, v_email, nullif(trim(coalesce(p_document, '')), ''), nullif(trim(coalesce(p_notes, '')), ''))
      returning id into v_id;
    else
      update public.customers
         set name = v_name, phone = trim(p_phone), phone_norm = v_norm, email = v_email,
             document = nullif(trim(coalesce(p_document, '')), ''), notes = nullif(trim(coalesce(p_notes, '')), '')
       where id = p_id and store_id = v_store returning id into v_id;
      if v_id is null then raise exception 'Cliente não encontrado.'; end if;
    end if;
  exception when unique_violation then
    raise exception 'Já existe um cliente com este telefone.';
  end;
  return v_id;
end $$;
revoke all on function public.repair_upsert_customer(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.repair_upsert_customer(uuid, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------
-- ABRIR ORDEM DE SERVIÇO (pelo painel). Cliente e aparelho: existentes (ids) ou novos (objetos).
--   p_data: { customer_id | customer:{name,phone,email}, device_id | device:{brand,model,color,imei,serial,accessories},
--             reported_problem, defect_description, notes, estimated_completion_at, technician_id, warranty_days,
--             parent_service_order_id }
-- ---------------------------------------------------------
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
  if v_tech is not null and not exists (select 1 from public.profiles where id = v_tech and store_id = v_store and is_active) then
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

-- ---------------------------------------------------------
-- EDITAR CAMPOS DA OS. Técnico só mexe em diagnóstico, defeito, serviço e observações.
-- ---------------------------------------------------------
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
    if v_tech is not null and not exists (select 1 from public.profiles where id = v_tech and store_id = v_store and is_active) then raise exception 'Técnico inválido.'; end if;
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

-- ---------------------------------------------------------
-- ITENS DO ORÇAMENTO (substitui a lista inteira). Peça do estoque: variant_id (a baixa ocorre ao CONCLUIR).
-- ---------------------------------------------------------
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

-- ---------------------------------------------------------
-- APROVAÇÃO DO ORÇAMENTO (registrada pela equipe; o cliente também pode aprovar pelo site)
-- ---------------------------------------------------------
create or replace function public.repair_approve_budget(p_id uuid, p_via text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role(); so public.service_orders%rowtype; v_label text;
begin
  if v_role is null or v_role not in ('admin', 'manager', 'staff') then raise exception 'Seu perfil não tem permissão para esta ação.'; end if;
  if p_via is null or p_via not in ('balcao', 'whatsapp', 'telefone') then raise exception 'Informe como o cliente aprovou (balcão, WhatsApp ou telefone).'; end if;
  select * into so from public.service_orders where id = p_id and store_id = v_store for update;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if so.status <> 'awaiting_approval' then raise exception 'A OS precisa estar em "Aguardando aprovação do orçamento".'; end if;
  update public.service_orders set budget_approved_at = now(), budget_approved_via = p_via, approved_total = so.total where id = p_id;
  v_label := case p_via when 'balcao' then 'no balcão' when 'whatsapp' then 'por WhatsApp' else 'por telefone' end;
  insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by)
  values (v_store, p_id, 'budget', 'Orçamento aprovado ' || v_label || '.', true, auth.uid());
end $$;
revoke all on function public.repair_approve_budget(uuid, text) from public, anon;
grant execute on function public.repair_approve_budget(uuid, text) to authenticated;

-- ---------------------------------------------------------
-- MUDANÇA DE STATUS (máquina de estados única). Conclusão baixa as peças do estoque; entrega exige pagamento total.
-- ---------------------------------------------------------
create or replace function public.repair_transition_service_order(p_id uuid, p_to text, p_message text default null, p_visible boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role();
  so public.service_orders%rowtype; r record; v_stock int; v_prod uuid; v_msg text := nullif(trim(coalesce(p_message, '')), '');
begin
  if v_role is null then raise exception 'Acesso negado.'; end if;
  if char_length(coalesce(v_msg, '')) > 1000 then raise exception 'Mensagem muito longa.'; end if;
  select * into so from public.service_orders where id = p_id and store_id = v_store for update;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if p_to is null or not (p_to = any (public.repair_allowed_transitions(so.status))) then
    raise exception 'Mudança de status inválida: não é possível ir de "%" para "%".', so.status, p_to;
  end if;
  if v_role = 'technician' and not (p_to = any (array['in_analysis', 'awaiting_approval', 'awaiting_parts', 'in_repair', 'completed'])) then
    raise exception 'Seu perfil não pode executar esta mudança de status.';
  end if;

  if so.status = 'awaiting_approval' and p_to in ('awaiting_parts', 'in_repair') and so.budget_approved_at is null and so.total > 0 then
    raise exception 'Registre a aprovação do orçamento antes de iniciar o reparo.';
  end if;

  if p_to = 'cancelled' then
    if char_length(coalesce(v_msg, '')) < 3 then raise exception 'Informe o motivo do cancelamento.'; end if;
    if so.paid_amount > 0 then raise exception 'Esta OS tem pagamento registrado. Estorne o valor antes de cancelar.'; end if;
  end if;

  if p_to = 'delivered' and so.status = 'completed' and so.paid_amount < so.total then
    raise exception 'Registre o pagamento total antes de entregar (falta R$ %).', so.total - so.paid_amount;
  end if;

  -- Conclusão: baixa as peças do estoque (uma vez), com histórico
  if p_to = 'completed' then
    for r in
      select i.id, i.variant_id, i.quantity, i.description from public.service_order_items i
       where i.service_order_id = p_id and i.store_id = v_store and i.kind = 'part' and i.variant_id is not null and not i.stock_consumed
       order by i.variant_id, i.position
    loop
      select pv.stock, pv.product_id into v_stock, v_prod from public.product_variants pv where pv.id = r.variant_id and pv.store_id = v_store for update;
      if not found then continue; end if;
      if v_stock < r.quantity then
        raise exception 'Estoque insuficiente de "%" para concluir o serviço (disponível: %, necessário: %).', r.description, v_stock, r.quantity;
      end if;
      update public.product_variants set stock = stock - r.quantity where id = r.variant_id;
      insert into public.stock_movements (store_id, variant_id, product_id, type, quantity_before, quantity_change, quantity_after, reason, created_by, service_order_id)
      values (v_store, r.variant_id, v_prod, 'service_use', v_stock, -r.quantity, v_stock - r.quantity, 'Peça usada na ' || so.code, auth.uid(), p_id);
      update public.service_order_items set stock_consumed = true where id = r.id;
    end loop;
  end if;

  -- Retrabalho (concluída -> em manutenção): devolve as peças ao estoque
  if so.status = 'completed' and p_to = 'in_repair' then
    for r in
      select i.id, i.variant_id, i.quantity from public.service_order_items i
       where i.service_order_id = p_id and i.store_id = v_store and i.stock_consumed and i.variant_id is not null
       order by i.variant_id, i.position
    loop
      select pv.stock, pv.product_id into v_stock, v_prod from public.product_variants pv where pv.id = r.variant_id and pv.store_id = v_store for update;
      if found then
        update public.product_variants set stock = stock + r.quantity where id = r.variant_id;
        insert into public.stock_movements (store_id, variant_id, product_id, type, quantity_before, quantity_change, quantity_after, reason, created_by, service_order_id)
        values (v_store, r.variant_id, v_prod, 'refund', v_stock, r.quantity, v_stock + r.quantity, 'Peça devolvida ao estoque (retrabalho da ' || so.code || ')', auth.uid(), p_id);
      end if;
      update public.service_order_items set stock_consumed = false where id = r.id;
    end loop;
  end if;

  update public.service_orders
     set status = p_to,
         completed_at  = case when p_to = 'completed' then now() when so.status = 'completed' and p_to <> 'delivered' then null else completed_at end,
         delivered_at  = case when p_to = 'delivered' then now() else delivered_at end,
         warranty_until = case when p_to = 'delivered' and so.status = 'completed' then current_date + so.warranty_days else warranty_until end,
         cancelled_at  = case when p_to = 'cancelled' then now() else cancelled_at end,
         cancel_reason = case when p_to = 'cancelled' then left(v_msg, 300) else cancel_reason end
   where id = p_id;

  insert into public.service_order_events (store_id, service_order_id, type, from_status, to_status, message, visible_to_customer, created_by)
  values (v_store, p_id, 'status', so.status, p_to, v_msg, coalesce(p_visible, true), auth.uid());
  return jsonb_build_object('status', p_to);
end $$;
revoke all on function public.repair_transition_service_order(uuid, text, text, boolean) from public, anon;
grant execute on function public.repair_transition_service_order(uuid, text, text, boolean) to authenticated;

-- ---------------------------------------------------------
-- ANOTAÇÃO NA LINHA DO TEMPO (interna; ou visível ao cliente no acompanhamento)
-- ---------------------------------------------------------
create or replace function public.repair_add_note(p_id uuid, p_message text, p_visible boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
declare v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role(); v_msg text := trim(coalesce(p_message, ''));
begin
  if v_role is null then raise exception 'Acesso negado.'; end if;
  if char_length(v_msg) not between 1 and 1000 then raise exception 'Escreva a anotação (até 1000 caracteres).'; end if;
  if not exists (select 1 from public.service_orders where id = p_id and store_id = v_store) then raise exception 'Ordem de serviço não encontrada.'; end if;
  insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by)
  values (v_store, p_id, 'note', v_msg, coalesce(p_visible, false), auth.uid());
end $$;
revoke all on function public.repair_add_note(uuid, text, boolean) from public, anon;
grant execute on function public.repair_add_note(uuid, text, boolean) to authenticated;

-- ---------------------------------------------------------
-- PAGAMENTOS (sinal, parcial ou total) e ESTORNO (gerente/admin + código de autorização)
-- ---------------------------------------------------------
create or replace function public.repair_register_payment(p_id uuid, p_method uuid, p_amount numeric, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role();
  so public.service_orders%rowtype; v_mname text; v_amt numeric(12,2) := round(coalesce(p_amount, 0), 2);
begin
  if v_role is null or v_role not in ('admin', 'manager', 'staff') then raise exception 'Seu perfil não tem permissão para registrar pagamentos.'; end if;
  if v_amt <= 0 or v_amt > 1000000 then raise exception 'Informe um valor de pagamento válido.'; end if;
  if char_length(coalesce(p_note, '')) > 300 then raise exception 'Observação muito longa.'; end if;
  select * into so from public.service_orders where id = p_id and store_id = v_store for update;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if so.status = 'cancelled' then raise exception 'Esta OS foi cancelada.'; end if;
  select name into v_mname from public.payment_methods where id = p_method and store_id = v_store and is_active;
  if not found then raise exception 'Forma de pagamento inválida.'; end if;
  if v_amt > so.total - so.paid_amount then raise exception 'O valor é maior que o saldo da OS (R$ %).', so.total - so.paid_amount; end if;

  insert into public.service_order_payments (store_id, service_order_id, payment_method_id, payment_method_name, kind, amount, note, created_by)
  values (v_store, p_id, p_method, v_mname, 'payment', v_amt, nullif(trim(coalesce(p_note, '')), ''), auth.uid());
  update public.service_orders set paid_amount = paid_amount + v_amt where id = p_id;
  insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by)
  values (v_store, p_id, 'payment', 'Pagamento de R$ ' || to_char(v_amt, 'FM999G999G990D00') || ' (' || v_mname || ') registrado.', false, auth.uid());
  return jsonb_build_object('ok', true, 'paid', so.paid_amount + v_amt, 'remaining', so.total - so.paid_amount - v_amt);
end $$;
revoke all on function public.repair_register_payment(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.repair_register_payment(uuid, uuid, numeric, text) to authenticated;

create or replace function public.repair_refund_payment(p_id uuid, p_method uuid, p_amount numeric, p_note text, p_pin text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role();
  so public.service_orders%rowtype; v_mname text; v_amt numeric(12,2) := round(coalesce(p_amount, 0), 2); v_err text;
begin
  if v_role is null or v_role not in ('admin', 'manager') then raise exception 'Somente gerente ou administrador pode estornar pagamentos.'; end if;
  v_err := public.check_store_pin(p_pin);
  if v_err is not null then return jsonb_build_object('ok', false, 'error', v_err); end if;
  if v_amt <= 0 then raise exception 'Informe um valor de estorno válido.'; end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Informe o motivo do estorno.'; end if;
  select * into so from public.service_orders where id = p_id and store_id = v_store for update;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if v_amt > so.paid_amount then raise exception 'O estorno não pode ser maior que o valor já pago (R$ %).', so.paid_amount; end if;
  select name into v_mname from public.payment_methods where id = p_method and store_id = v_store;
  if not found then raise exception 'Forma de pagamento inválida.'; end if;

  insert into public.service_order_payments (store_id, service_order_id, payment_method_id, payment_method_name, kind, amount, note, created_by)
  values (v_store, p_id, p_method, v_mname, 'refund', v_amt, left(trim(p_note), 300), auth.uid());
  update public.service_orders set paid_amount = paid_amount - v_amt where id = p_id;
  insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by)
  values (v_store, p_id, 'payment', 'Estorno de R$ ' || to_char(v_amt, 'FM999G999G990D00') || ' (' || v_mname || ') registrado.', false, auth.uid());
  return jsonb_build_object('ok', true, 'paid', so.paid_amount - v_amt);
end $$;
revoke all on function public.repair_refund_payment(uuid, uuid, numeric, text, text) from public, anon;
grant execute on function public.repair_refund_payment(uuid, uuid, numeric, text, text) to authenticated;

-- ---------------------------------------------------------
-- PÚBLICO 1: solicitação de serviço feita pelo cliente no site
-- ---------------------------------------------------------
create or replace function public.create_service_request(
  p_store_id uuid, p_name text, p_phone text, p_brand text, p_model text, p_problem text, p_idempotency_key uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ip text; v_norm text; v_cust uuid; v_dev uuid; v_num int; v_code text; v_os uuid; v_token uuid; ex record;
  v_name text := trim(coalesce(p_name, '')); v_brand text := trim(coalesce(p_brand, '')); v_model text := trim(coalesce(p_model, '')); v_problem text := trim(coalesce(p_problem, ''));
begin
  if p_idempotency_key is null or p_store_id is null then raise exception 'Requisição inválida.'; end if;

  -- repetição do mesmo envio (duplo clique, rede lenta): devolve a mesma solicitação
  select code, tracking_token into ex from public.service_orders where idempotency_key = p_idempotency_key and store_id = p_store_id;
  if found then return jsonb_build_object('code', ex.code, 'tracking_token', ex.tracking_token); end if;

  if not public.store_has_module(p_store_id, 'service_orders') or public.get_store_segment(p_store_id) is distinct from 'phone_repair' then
    raise exception 'Solicitação indisponível no momento.';
  end if;

  -- Anti-abuso: por loja (teto) e por origem (quando a Cloudflare informa o IP)
  if not public.rl_allow('svc:store:' || p_store_id::text, interval '1 hour', 60) then
    raise exception 'Estamos recebendo muitas solicitações agora. Tente novamente em alguns minutos.';
  end if;
  v_ip := public.request_ip();
  if v_ip is not null and not public.rl_allow('svc:ip:' || v_ip, interval '1 hour', 5) then
    raise exception 'Muitas solicitações deste dispositivo. Tente novamente mais tarde ou fale conosco pelo WhatsApp.';
  end if;

  v_norm := public.repair_norm_phone(p_phone);
  if char_length(v_name) not between 2 and 120 then raise exception 'Informe seu nome.'; end if;
  if v_norm !~ '^[0-9]{10,11}$' then raise exception 'Informe um telefone válido, com DDD.'; end if;
  if char_length(v_brand) not between 1 and 40 then raise exception 'Informe a marca do aparelho.'; end if;
  if char_length(v_model) not between 1 and 60 then raise exception 'Informe o modelo do aparelho.'; end if;
  if char_length(v_problem) not between 3 and 500 then raise exception 'Descreva o problema (3 a 500 caracteres).'; end if;

  -- Cliente: reaproveita pelo telefone SEM alterar os dados já cadastrados (o visitante não edita cadastro existente)
  select id into v_cust from public.customers where store_id = p_store_id and phone_norm = v_norm;
  if v_cust is null then
    insert into public.customers (store_id, name, phone, phone_norm) values (p_store_id, v_name, trim(p_phone), v_norm) returning id into v_cust;
  end if;
  insert into public.devices (store_id, customer_id, brand, model) values (p_store_id, v_cust, v_brand, v_model) returning id into v_dev;

  v_num := public.next_store_number(p_store_id, 'service_order');
  v_code := 'OS-' || lpad(v_num::text, 4, '0');
  insert into public.service_orders (store_id, number, code, customer_id, device_id, source, reported_problem, idempotency_key)
  values (p_store_id, v_num, v_code, v_cust, v_dev, 'site', v_problem, p_idempotency_key)
  returning id, tracking_token into v_os, v_token;
  insert into public.service_order_events (store_id, service_order_id, type, to_status, message, visible_to_customer)
  values (p_store_id, v_os, 'created', 'awaiting_evaluation', 'Solicitação recebida pelo site. Em breve entraremos em contato.', true);
  return jsonb_build_object('code', v_code, 'tracking_token', v_token);
end $$;
revoke all on function public.create_service_request(uuid, text, text, text, text, text, uuid) from public;
grant execute on function public.create_service_request(uuid, text, text, text, text, text, uuid) to anon, authenticated;

-- ---------------------------------------------------------
-- PÚBLICO 2: acompanhamento por token (mostra o mínimo: nada de telefone, documento ou custos)
--   (não é "stable": grava o contador de limite de abuso)
-- ---------------------------------------------------------
create or replace function public.track_service_order(p_token uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare so record; v_ip text; v_events jsonb; v_items jsonb; v_show boolean;
begin
  if p_token is null then return null; end if;
  v_ip := public.request_ip();
  if v_ip is not null and not public.rl_allow('trk:ip:' || v_ip, interval '10 minutes', 60) then
    raise exception 'Muitas consultas. Aguarde alguns minutos e tente novamente.';
  end if;
  select o.id, o.code, o.status, o.opened_at, o.estimated_completion_at, o.completed_at, o.delivered_at, o.warranty_until,
         o.total, o.budget_approved_at, d.brand, d.model
    into so
    from public.service_orders o
    join public.devices d on d.id = o.device_id and d.store_id = o.store_id
    join public.stores s on s.id = o.store_id and s.is_active
   where o.tracking_token = p_token;
  if not found then return null; end if;

  v_show := so.status in ('awaiting_approval', 'awaiting_parts', 'in_repair', 'completed', 'delivered', 'budget_rejected') or so.budget_approved_at is not null;
  select coalesce(jsonb_agg(jsonb_build_object('description', description, 'quantity', quantity, 'subtotal', round(quantity * unit_price, 2)) order by position), '[]'::jsonb)
    into v_items from public.service_order_items where service_order_id = so.id;
  select coalesce(jsonb_agg(jsonb_build_object('at', created_at, 'status', to_status, 'message', message) order by created_at), '[]'::jsonb)
    into v_events from public.service_order_events where service_order_id = so.id and visible_to_customer;

  return jsonb_build_object(
    'code', so.code, 'status', so.status,
    'device', jsonb_build_object('brand', so.brand, 'model', so.model),
    'opened_at', so.opened_at, 'estimated_completion_at', so.estimated_completion_at,
    'completed_at', so.completed_at, 'delivered_at', so.delivered_at, 'warranty_until', so.warranty_until,
    'can_respond', so.status = 'awaiting_approval' and so.budget_approved_at is null,
    'budget', case when v_show then jsonb_build_object('total', so.total, 'approved', so.budget_approved_at is not null, 'items', v_items) else null end,
    'events', v_events);
end $$;
revoke all on function public.track_service_order(uuid) from public;
grant execute on function public.track_service_order(uuid) to anon, authenticated;

-- ---------------------------------------------------------
-- PÚBLICO 3: cliente aprova ou recusa o orçamento pelo link de acompanhamento
-- ---------------------------------------------------------
create or replace function public.respond_service_budget(p_token uuid, p_approve boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare so public.service_orders%rowtype; v_ip text;
begin
  if p_token is null or p_approve is null then raise exception 'Requisição inválida.'; end if;
  v_ip := public.request_ip();
  if v_ip is not null and not public.rl_allow('bud:ip:' || v_ip, interval '10 minutes', 20) then
    raise exception 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  end if;
  select o.* into so from public.service_orders o join public.stores s on s.id = o.store_id and s.is_active
   where o.tracking_token = p_token for update of o;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if so.status <> 'awaiting_approval' or so.budget_approved_at is not null then raise exception 'Este orçamento não está aguardando a sua resposta.'; end if;

  if p_approve then
    update public.service_orders set budget_approved_at = now(), budget_approved_via = 'site', approved_total = so.total where id = so.id;
    insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer)
    values (so.store_id, so.id, 'budget', 'Orçamento aprovado pelo cliente no site.', true);
    return jsonb_build_object('status', 'awaiting_approval', 'approved', true);
  end if;
  update public.service_orders set status = 'budget_rejected' where id = so.id;
  insert into public.service_order_events (store_id, service_order_id, type, from_status, to_status, message, visible_to_customer)
  values (so.store_id, so.id, 'status', 'awaiting_approval', 'budget_rejected', 'Orçamento recusado pelo cliente no site.', true);
  return jsonb_build_object('status', 'budget_rejected', 'approved', false);
end $$;
revoke all on function public.respond_service_budget(uuid, boolean) from public;
grant execute on function public.respond_service_budget(uuid, boolean) to anon, authenticated;

-- ---------------------------------------------------------
-- DASHBOARD da assistência (financeiro: sem técnico). Vendas de produtos usam dashboard_summary, que já existe.
-- ---------------------------------------------------------
create or replace function public.repair_dashboard(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_store uuid := public.require_module('service_orders'); v_role text := public.current_staff_role(); r jsonb; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if v_role is null or v_role not in ('admin', 'manager', 'staff') then raise exception 'Seu perfil não tem acesso ao painel financeiro.'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Período inválido.'; end if;
  if p_to - p_from > 366 then raise exception 'Período máximo: 366 dias.'; end if;

  with
  so as (select * from public.service_orders where store_id = v_store),
  pay as (
    select (p.created_at at time zone 'America/Sao_Paulo')::date as d, p.payment_method_name as method,
           case p.kind when 'payment' then p.amount else -p.amount end as amt, p.kind
      from public.service_order_payments p
     where p.store_id = v_store and (p.created_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
  days as (select gs::date as d from generate_series(p_from, p_to, interval '1 day') gs),
  done as (
    select * from so where status in ('completed', 'delivered') and (completed_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
  svc as (
    select i.description, sum(i.quantity)::int as qty, sum(i.quantity * i.unit_price) as revenue
      from public.service_order_items i join done on done.id = i.service_order_id
     where i.kind = 'service' group by i.description)
  select jsonb_build_object(
    'open_count',        (select count(*) from so where status not in ('delivered', 'cancelled')),
    'late_count',        (select count(*) from so where estimated_completion_at < v_today and status in ('awaiting_evaluation', 'in_analysis', 'awaiting_approval', 'awaiting_parts', 'in_repair')),
    'by_status',         (select coalesce(jsonb_agg(jsonb_build_object('status', status, 'count', c) order by status), '[]'::jsonb) from (select status, count(*) as c from so group by status) x),
    'opened_in_period',  (select count(*) from so where (opened_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
    'completed_in_period', (select count(*) from done),
    'delivered_in_period', (select count(*) from so where status = 'delivered' and (delivered_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
    'services_revenue',  coalesce((select sum(amt) from pay), 0),
    'services_refunds',  coalesce((select sum(-amt) from pay where kind = 'refund'), 0),
    'avg_ticket',        coalesce((select round(avg(total), 2) from so where status = 'delivered' and (delivered_at at time zone 'America/Sao_Paulo')::date between p_from and p_to), 0),
    'avg_days_to_complete', coalesce((select round(avg(extract(epoch from (completed_at - opened_at)) / 86400)::numeric, 1) from done), 0),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object(
                'day', days.d, 'revenue', coalesce(a.rev, 0),
                'opened', coalesce(b.cnt, 0), 'completed', coalesce(c.cnt, 0)) order by days.d), '[]'::jsonb)
                from days
                left join (select d, sum(amt) as rev from pay group by d) a on a.d = days.d
                left join (select (opened_at at time zone 'America/Sao_Paulo')::date as d, count(*) as cnt from so group by 1) b on b.d = days.d
                left join (select (completed_at at time zone 'America/Sao_Paulo')::date as d, count(*) as cnt from so where completed_at is not null group by 1) c on c.d = days.d),
    'payments', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
                   from (select method as name, sum(amt) as total, (count(*) filter (where kind = 'payment'))::int as count
                           from pay group by method having sum(amt) > 0 order by sum(amt) desc) t),
    'top_services', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from (select description as name, qty, revenue from svc order by revenue desc, qty desc limit 5) t),
    'late_orders', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
                      from (select o.id, o.code, o.status, o.estimated_completion_at, c.name as customer, d.brand || ' ' || d.model as device
                              from so o join public.customers c on c.id = o.customer_id and c.store_id = o.store_id
                              join public.devices d on d.id = o.device_id and d.store_id = o.store_id
                             where o.estimated_completion_at < v_today and o.status in ('awaiting_evaluation', 'in_analysis', 'awaiting_approval', 'awaiting_parts', 'in_repair')
                             order by o.estimated_completion_at limit 5) t),
    'low_stock', (select count(*) from public.product_variants pv join public.products p on p.id = pv.product_id
                   where pv.store_id = v_store and pv.is_active and p.is_active and pv.stock > 0 and pv.stock <= pv.low_stock_threshold),
    'out_of_stock', (select count(*) from public.products p
                      where p.store_id = v_store and p.is_active
                        and coalesce((select sum(pv.stock) from public.product_variants pv where pv.product_id = p.id and pv.is_active), 0) = 0)
  ) into r;
  return r;
end $$;
revoke all on function public.repair_dashboard(date, date) from public, anon;
grant execute on function public.repair_dashboard(date, date) to authenticated;

commit;
