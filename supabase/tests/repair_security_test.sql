-- =========================================================================================
-- TESTE COMPORTAMENTAL DA ASSISTÊNCIA (migrations 0016–0019)  —  NÃO DEIXA NENHUM DADO NO BANCO
--
-- Rode no SQL Editor DEPOIS das migrations e de criar a assistência (a demonstração serve).
-- Informe abaixo (Authentication > Users > "User UID"):
--   u_repair : um ADMINISTRADOR da assistência   (obrigatório)
--   u_loja   : um usuário da LOJA DE ROUPAS       (obrigatório — prova o isolamento entre as aplicações)
--   u_tech   : um TÉCNICO da assistência          (opcional)
-- O script age como cada um deles e como visitante, tenta o que NÃO deveria conseguir e confere o fluxo completo
-- da OS (orçamento → aprovação → reparo → baixa de peça → pagamento → entrega). Termina SEMPRE com uma "exceção"
-- proposital para desfazer tudo: leia a mensagem. "RESULTADO: TUDO OK" = passou.
-- =========================================================================================
do $$
declare
  u_repair uuid := '00000000-0000-0000-0000-000000000000';   -- <<< administrador da assistência
  u_loja   uuid := '00000000-0000-0000-0000-000000000000';   -- <<< usuário da loja de roupas
  u_tech   uuid := null;                                     -- <<< (opcional) técnico da assistência

  s_rep uuid; s_loja uuid; fails text := ''; n int; res jsonb; v_os uuid; v_tok uuid; v_pid uuid; v_vid uuid; v_pm uuid;
  v_stock int; v_loja_prod int; i int; v_blocked int := null;
begin
  select store_id into s_rep from public.profiles where id = u_repair and role = 'admin' and is_active;
  select store_id into s_loja from public.profiles where id = u_loja and is_active;
  if s_rep is null then raise exception 'Informe em u_repair o UUID de um ADMINISTRADOR ativo da assistência.'; end if;
  if s_loja is null then raise exception 'Informe em u_loja o UUID de um usuário ativo da loja de roupas.'; end if;
  if public.get_store_segment(s_rep) <> 'phone_repair' then raise exception 'u_repair não pertence a uma assistência (segmento phone_repair).'; end if;
  if public.get_store_segment(s_loja) <> 'apparel' then raise exception 'u_loja não pertence à loja de roupas (segmento apparel).'; end if;

  -- preparação (como dono do banco): uma peça com 5 unidades no estoque da assistência
  insert into public.products (store_id, name, slug, price, option_names) values (s_rep, 'ZZ Peça de teste', 'zz-peca-teste-' || substr(gen_random_uuid()::text, 1, 8), 100, '{}') returning id into v_pid;
  insert into public.product_variants (store_id, product_id, options, stock) values (s_rep, v_pid, '{}', 5) returning id into v_vid;
  select id into v_pm from public.payment_methods where store_id = s_rep and is_active order by position limit 1;
  select count(*) into v_loja_prod from public.products where store_id = s_loja;

  -- ===== A) VISITANTE
  set local role anon;
  begin perform 1 from public.customers limit 1;      fails := fails || E'\n - A1 visitante leu customers';       exception when insufficient_privilege then null; end;
  begin perform 1 from public.service_orders limit 1; fails := fails || E'\n - A2 visitante leu service_orders';  exception when insufficient_privilege then null; end;
  begin perform public.repair_create_service_order('{}'::jsonb); fails := fails || E'\n - A3 visitante abriu OS pelo painel'; exception when insufficient_privilege then null; end;
  begin
    perform public.create_service_request(s_loja, 'Teste', '11999990000', 'Apple', 'iPhone', 'Tela quebrada', gen_random_uuid());
    fails := fails || E'\n - A4 solicitação de serviço aceita em uma LOJA DE ROUPAS';
  exception when others then if sqlerrm not like '%indisponível%' then fails := fails || format(E'\n - A4 mensagem inesperada: %s', sqlerrm); end if; end;
  res := public.create_service_request(s_rep, 'Cliente Teste', '(11) 91234-0000', 'Samsung', 'Galaxy A54', 'Tela quebrada', gen_random_uuid());
  v_tok := (res ->> 'tracking_token')::uuid;
  if v_tok is null then fails := fails || E'\n - A5 solicitação válida não foi criada'; end if;
  res := public.track_service_order(v_tok);
  if res is null or res ->> 'status' <> 'awaiting_evaluation' then fails := fails || E'\n - A6 acompanhamento não encontrou a OS'; end if;
  if res::text ~* '(91234|phone|telefone|Cliente Teste)' then fails := fails || E'\n - A7 acompanhamento EXPÔS dados pessoais'; end if;
  if public.track_service_order(gen_random_uuid()) is not null then fails := fails || E'\n - A8 token aleatório devolveu dados'; end if;
  reset role;

  -- limite por origem: 5 solicitações por hora por IP (a 6ª é recusada)
  perform set_config('request.headers', '{"cf-connecting-ip":"198.51.100.91"}', true);
  set local role anon;
  for i in 1..7 loop
    begin
      perform public.create_service_request(s_rep, 'Cliente Limite', '(11) 95555-00' || lpad(i::text, 2, '0'), 'Apple', 'iPhone 11', 'Não liga', gen_random_uuid());
    exception when others then
      if sqlerrm like '%Muitas solicitações%' then v_blocked := i; exit; end if;
      fails := fails || format(E'\n - A9 erro inesperado: %s', sqlerrm); exit;
    end;
  end loop;
  if v_blocked is distinct from 6 then fails := fails || format(E'\n - A10 limite deveria bloquear a 6ª solicitação; bloqueou em: %s', coalesce(v_blocked::text, 'nunca')); end if;
  reset role;
  perform set_config('request.headers', '', true);

  -- ===== B) ADMINISTRADOR DA ASSISTÊNCIA: fluxo completo
  perform set_config('request.jwt.claims', json_build_object('sub', u_repair, 'role', 'authenticated')::text, true);
  set local role authenticated;
  res := public.repair_create_service_order(jsonb_build_object('customer', jsonb_build_object('name', 'ZZ Cliente', 'phone', '(11) 97777-6666'),
            'device', jsonb_build_object('brand', 'Samsung', 'model', 'Galaxy A54'), 'reported_problem', 'Tela quebrada'));
  v_os := (res ->> 'id')::uuid;
  begin update public.service_orders set total = 1 where id = v_os; fails := fails || E'\n - B1 OS alterada direto pela API'; exception when insufficient_privilege then null; end;
  begin update public.product_variants set stock = 999 where id = v_vid; fails := fails || E'\n - B2 estoque alterado direto pela API'; exception when insufficient_privilege then null; end;
  perform public.repair_transition_service_order(v_os, 'in_analysis', null, true);
  perform public.repair_save_service_items(v_os, jsonb_build_array(
    jsonb_build_object('kind', 'service', 'description', 'Troca de tela', 'quantity', 1, 'unit_price', 120),
    jsonb_build_object('kind', 'part', 'variant_id', v_vid, 'quantity', 1)));
  if (select total from public.service_orders where id = v_os) <> 220 then fails := fails || E'\n - B3 total deveria ser 220 (serviço 120 + peça 100)'; end if;
  perform public.repair_transition_service_order(v_os, 'awaiting_approval', null, true);
  begin perform public.repair_transition_service_order(v_os, 'in_repair', null, true); fails := fails || E'\n - B4 reparo iniciado SEM aprovação do orçamento';
  exception when others then if sqlerrm not like '%aprovação do orçamento%' then fails := fails || format(E'\n - B4 mensagem inesperada: %s', sqlerrm); end if; end;
  begin perform public.repair_transition_service_order(v_os, 'delivered', null, true); fails := fails || E'\n - B5 pulou etapas (aprovação → entregue)';
  exception when others then if sqlerrm not like '%Mudança de status inválida%' then fails := fails || format(E'\n - B5 mensagem inesperada: %s', sqlerrm); end if; end;
  perform public.repair_approve_budget(v_os, 'balcao');
  perform public.repair_transition_service_order(v_os, 'in_repair', null, true);
  begin
    perform public.repair_save_service_items(v_os, jsonb_build_array(jsonb_build_object('kind', 'service', 'description', 'Troca de tela', 'quantity', 1, 'unit_price', 500)));
    fails := fails || E'\n - B6 orçamento aumentado depois de aprovado, sem nova aprovação';
  exception when others then if sqlerrm not like '%passou do orçamento aprovado%' then fails := fails || format(E'\n - B6 mensagem inesperada: %s', sqlerrm); end if; end;
  perform public.repair_transition_service_order(v_os, 'completed', null, true);
  select stock into v_stock from public.product_variants where id = v_vid;
  if v_stock <> 4 then fails := fails || format(E'\n - B7 a peça deveria baixar o estoque de 5 para 4 (está %s)', v_stock); end if;
  if not exists (select 1 from public.stock_movements where service_order_id = v_os and type = 'service_use' and quantity_change = -1) then
    fails := fails || E'\n - B8 baixa da peça sem movimentação de estoque'; end if;
  begin perform public.repair_transition_service_order(v_os, 'delivered', null, true); fails := fails || E'\n - B9 entregue SEM pagamento';
  exception when others then if sqlerrm not like '%pagamento total%' then fails := fails || format(E'\n - B9 mensagem inesperada: %s', sqlerrm); end if; end;
  begin perform public.repair_register_payment(v_os, v_pm, 9999, null); fails := fails || E'\n - B10 pagamento maior que o saldo foi aceito';
  exception when others then if sqlerrm not like '%maior que o saldo%' then fails := fails || format(E'\n - B10 mensagem inesperada: %s', sqlerrm); end if; end;
  perform public.repair_register_payment(v_os, v_pm, 220, 'teste');
  perform public.repair_transition_service_order(v_os, 'delivered', null, true);
  if (select warranty_until from public.service_orders where id = v_os) is null then fails := fails || E'\n - B11 garantia não registrada na entrega'; end if;
  begin perform public.repair_update_service_order(v_os, '{"notes":"x"}'::jsonb); fails := fails || E'\n - B12 OS entregue foi alterada';
  exception when others then if sqlerrm not like '%encerrada%' then fails := fails || format(E'\n - B12 mensagem inesperada: %s', sqlerrm); end if; end;
  if not exists (select 1 from public.audit_log where table_name = 'service_orders' and row_id = v_os::text) then fails := fails || E'\n - B13 OS não registrada na auditoria'; end if;
  if exists (select 1 from public.audit_log where table_name = 'customers' and changes::text like '%97777%') then fails := fails || E'\n - B14 telefone do cliente apareceu na auditoria'; end if;

  -- ===== C) TÉCNICO (opcional)
  if u_tech is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
    select count(*) into n from public.service_order_payments where service_order_id = v_os;
    if n <> 0 then fails := fails || E'\n - C1 técnico enxerga pagamentos'; end if;
    begin perform public.repair_register_payment(v_os, v_pm, 1, null); fails := fails || E'\n - C2 técnico registrou pagamento';
    exception when others then if sqlerrm not like '%permissão%' then fails := fails || format(E'\n - C2 mensagem inesperada: %s', sqlerrm); end if; end;
    begin perform public.repair_dashboard(current_date - 7, current_date); fails := fails || E'\n - C3 técnico acessou o painel financeiro';
    exception when others then if sqlerrm not like '%painel financeiro%' then fails := fails || format(E'\n - C3 mensagem inesperada: %s', sqlerrm); end if; end;
  else
    raise notice 'Bloco C (técnico) PULADO: informe u_tech para testá-lo.';
  end if;

  -- ===== D) LOJA DE ROUPAS: não vê nada da assistência e não usa o módulo
  perform set_config('request.jwt.claims', json_build_object('sub', u_loja, 'role', 'authenticated')::text, true);
  select count(*) into n from public.service_orders;            if n <> 0 then fails := fails || E'\n - D1 loja de roupas enxerga OS da assistência'; end if;
  select count(*) into n from public.customers;                 if n <> 0 then fails := fails || E'\n - D2 loja de roupas enxerga clientes da assistência'; end if;
  select count(*) into n from public.products where store_id = s_rep; if n <> 0 then fails := fails || E'\n - D3 loja de roupas enxerga produtos da assistência'; end if;
  begin perform public.repair_create_service_order('{"reported_problem":"teste"}'::jsonb); fails := fails || E'\n - D4 loja de roupas abriu OS';
  exception when others then if sqlerrm not like '%não está habilitado%' then fails := fails || format(E'\n - D4 mensagem inesperada: %s', sqlerrm); end if; end;
  begin perform public.repair_transition_service_order(v_os, 'in_repair', null, true); fails := fails || E'\n - D5 loja de roupas mexeu na OS da assistência';
  exception when others then null; end;
  reset role;

  -- ===== E) A loja de roupas não foi alterada por nada disso
  if (select count(*) from public.products where store_id = s_loja) <> v_loja_prod then fails := fails || E'\n - E1 produtos da loja de roupas mudaram'; end if;
  if (select segment from public.stores where id = s_loja) <> 'apparel' then fails := fails || E'\n - E2 segmento da loja de roupas mudou'; end if;

  if fails <> '' then raise exception E'RESULTADO: FALHAS ENCONTRADAS (nada foi gravado):%', fails; end if;
  raise exception 'RESULTADO: TUDO OK — visitante isolado, fluxo da OS com regras no banco, baixa de peça, pagamentos, auditoria e isolamento total da loja de roupas. (O teste desfaz tudo; esta "exceção" é proposital.)';
end $$;
