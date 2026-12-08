-- =========================================================================================
-- 01 — TRANSFORMAR A LOJA DE DEMONSTRAÇÃO NA NOVATECH (empresa oficial)
--
-- FINALIDADE
--   1. Apaga SOMENTE os dados fictícios criados por supabase/demo/001_repair_demo.sql (marcados com [DEMO],
--      pedidos is_demo, produtos de exemplo com imagem /demo/). Tudo que você cadastrou de verdade é mantido.
--   2. Aplica a identidade: nome NovaTech, endereço, WhatsApp/telefone, descrição; limpa horário fictício.
--   3. Tira a marca de demonstração (is_demo = false): a partir daí o script de remoção da demo RECUSA esta empresa.
--   4. (Opcional) troca o endereço interno (slug) de "ligado-demo" para "novatech".
--   5. (Opcional) cria categorias iniciais: de venda e de uso interno.
--   6. Reinicia a numeração de OS/pedidos para continuar depois do maior número que sobrar.
--
-- QUANDO USAR: uma única vez, antes de começar a operar de verdade.
-- ONDE: Supabase → SQL Editor → New query → cole o arquivo inteiro → Run.
-- PRÉ-REQUISITOS: migrations 0016–0021 aplicadas (a 0021 é necessária para as categorias por finalidade).
--
-- COMO RODAR (2 passos):
--   1) Deixe v_executar := false e rode: é uma SIMULAÇÃO. Termina com uma mensagem "SIMULAÇÃO" listando o que
--      seria apagado e o que seria mantido. Nada é gravado.
--   2) Confira os números. Faça BACKUP (Database → Backups). Troque para v_executar := true e rode de novo.
--
-- SE TROCAR O SLUG (v_novo_slug):
--   antes do passo 2, na Vercel (projeto da assistência) mude STORE_SLUG para o novo valor SEM fazer redeploy;
--   rode o passo 2; em seguida faça Redeploy. Entre o Run e o fim do redeploy (1–3 min) o site mostra
--   "Assistência não encontrada". Se preferir zero interrupção, deixe v_novo_slug := null (o slug é interno; o
--   cliente não o vê, exceto se você usar o domínio padrão da Vercel com o nome antigo).
--
-- CUIDADOS
--   • Backup antes do passo 2. A remoção dos dados fictícios não tem "desfazer" além do backup.
--   • Não altera a loja de roupas: todas as operações filtram pelo id desta empresa.
--   • Serviços (Configurações → Serviços) são MANTIDOS, mas os preços vieram da demonstração: revise-os no painel.
--   • Usuários e acessos não mudam (veja 03_administradores.sql para renomear o admin da demonstração).
-- =========================================================================================
do $$
declare
  -- <<< AJUSTE AQUI ----------------------------------------------------------------------------------------
  v_slug_atual      text    := 'ligado-demo';
  v_novo_slug       text    := 'novatech';        -- null = manter o slug atual
  v_executar        boolean := false;             -- false = simulação | true = aplicar
  v_criar_categorias boolean := true;             -- cria as categorias iniciais que ainda não existirem
  v_limpar_auditoria boolean := false;            -- true = apaga o histórico de auditoria gerado pela demonstração
  -- Identidade
  v_nome      text := 'NovaTech';
  v_endereco  text := 'Rua Eritreia, 30';
  v_whatsapp  text := '5511984079841';            -- 55 (Brasil) + 11 (DDD) + número. Só dígitos.
  v_telefone  text := '(11) 98407-9841';
  v_descricao text := 'Assistência técnica de celulares com orçamento antes do serviço, acompanhamento online e garantia.';
  -- ---------------------------------------------------------------------------------------------------------

  v_store uuid; v_is_demo boolean; v_seg text; v_report text;
  n_os int; n_os_real int; n_cli int; n_cli_real int; n_ord int; n_ord_real int; n_prod int; n_prod_keep int; n_cat int;
  r record; v_del int := 0; v_arch int := 0;
begin
  select id, is_demo, segment into v_store, v_is_demo, v_seg from public.stores where slug = lower(trim(v_slug_atual));
  if v_store is null then raise exception 'Empresa "%" não encontrada. Veja: select slug, name, is_demo from public.stores;', v_slug_atual; end if;
  if v_seg <> 'phone_repair' then raise exception 'A empresa "%" não é uma assistência técnica (segmento %). Nada foi feito.', v_slug_atual, v_seg; end if;
  if not v_is_demo then raise exception 'A empresa "%" já NÃO está marcada como demonstração (já foi oficializada?). Nada foi feito.', v_slug_atual; end if;
  if v_novo_slug is not null then
    v_novo_slug := lower(trim(v_novo_slug));
    if v_novo_slug !~ '^[a-z0-9][a-z0-9-]{1,40}$' then raise exception 'Novo slug inválido: use letras minúsculas, números e hífen.'; end if;
    if exists (select 1 from public.stores where slug = v_novo_slug and id <> v_store) then raise exception 'O slug "%" já está em uso.', v_novo_slug; end if;
  end if;
  if v_whatsapp !~ '^55[1-9][0-9]{9,10}$' then raise exception 'WhatsApp inválido: use 55 + DDD + número, só dígitos (ex.: 5511984079841).'; end if;
  if v_criar_categorias and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'categories' and column_name = 'stock_kind') then
    raise exception 'Aplique antes a migration 0021_stock_kinds.sql (ou rode com v_criar_categorias := false).';
  end if;

  -- ---------- levantamento ----------
  create temporary table nt_os on commit drop as
    select id from public.service_orders where store_id = v_store and notes like '[DEMO]%';
  create temporary table nt_ord on commit drop as
    select id from public.orders where store_id = v_store and is_demo;
  create temporary table nt_cli on commit drop as
    select c.id from public.customers c where c.store_id = v_store and c.notes like '[DEMO]%'
       and not exists (select 1 from public.service_orders so where so.customer_id = c.id and so.id not in (select id from nt_os));
  create temporary table nt_prod on commit drop as
    select p.id,
           exists (select 1 from public.stock_movements m where m.product_id = p.id
                    and coalesce(m.reason, '') not like '[DEMO]%' and (m.service_order_id is null or m.service_order_id not in (select id from nt_os))) as has_real_moves,
           exists (select 1 from public.service_order_items i join public.product_variants pv on pv.id = i.variant_id
                    where pv.product_id = p.id and i.service_order_id not in (select id from nt_os)) as used_in_real_os,
           exists (select 1 from public.order_items oi join public.product_variants pv on pv.id = oi.variant_id
                    where pv.product_id = p.id and oi.order_id not in (select id from nt_ord)) as used_in_real_order
      from public.products p
     where p.store_id = v_store and p.slug like 'ligado-%'
       and exists (select 1 from public.product_images im where im.product_id = p.id and im.url like '/demo/%');

  select count(*) into n_os from nt_os;
  select count(*) into n_os_real from public.service_orders where store_id = v_store and id not in (select id from nt_os);
  select count(*) into n_cli from nt_cli;
  select count(*) into n_cli_real from public.customers where store_id = v_store and id not in (select id from nt_cli);
  select count(*) into n_ord from nt_ord;
  select count(*) into n_ord_real from public.orders where store_id = v_store and not is_demo;
  select count(*) into n_prod from nt_prod;
  select count(*) into n_prod_keep from nt_prod where has_real_moves or used_in_real_os or used_in_real_order;

  v_report := format(E'\n  Empresa: %s (%s)\n  APAGAR (fictício): %s OS, %s clientes (e aparelhos), %s vendas/pedidos, %s produtos de exemplo (%s serão só ARQUIVADOS por terem uso real)\n  MANTER (real): %s OS, %s clientes, %s pedidos, serviços, usuários e configurações\n  Identidade: "%s" · %s · WhatsApp %s%s',
    v_slug_atual, v_store, n_os, n_cli, n_ord, n_prod, n_prod_keep, n_os_real, n_cli_real, n_ord_real,
    v_nome, v_endereco, v_whatsapp, case when v_novo_slug is not null then format(E'\n  Slug: %s -> %s (atualize STORE_SLUG na Vercel)', v_slug_atual, v_novo_slug) else '' end);

  if not v_executar then
    raise exception E'SIMULAÇÃO — nada foi gravado.%\n  Para aplicar: faça backup e rode de novo com v_executar := true.', v_report;
  end if;

  -- ---------- 1) vendas/pedidos fictícios ----------
  delete from public.financial_transactions where store_id = v_store
     and (sale_id in (select s.id from public.sales s where s.order_id in (select id from nt_ord))
          or adjustment_id in (select a.id from public.sale_adjustments a join public.sales s on s.id = a.sale_id where s.order_id in (select id from nt_ord)));
  delete from public.sale_adjustments where store_id = v_store and sale_id in (select s.id from public.sales s where s.order_id in (select id from nt_ord));
  delete from public.sales  where store_id = v_store and order_id in (select id from nt_ord);
  delete from public.orders where store_id = v_store and id in (select id from nt_ord);        -- itens e eventos saem junto (cascade)

  -- ---------- 2) ordens de serviço fictícias ----------
  delete from public.stock_movements        where store_id = v_store and service_order_id in (select id from nt_os);
  delete from public.service_order_payments where store_id = v_store and service_order_id in (select id from nt_os);
  delete from public.service_orders         where store_id = v_store and id in (select id from nt_os);   -- itens e histórico: cascade

  -- ---------- 3) clientes fictícios (e seus aparelhos) ----------
  delete from public.devices d where d.store_id = v_store and d.customer_id in (select id from nt_cli)
     and not exists (select 1 from public.service_orders so where so.device_id = d.id);
  delete from public.customers c where c.store_id = v_store and c.id in (select id from nt_cli)
     and not exists (select 1 from public.devices d where d.customer_id = c.id);

  -- ---------- 4) produtos de exemplo ----------
  for r in select * from nt_prod loop
    if r.has_real_moves or r.used_in_real_os or r.used_in_real_order then
      update public.products set is_active = false, is_archived = true where id = r.id;   -- preserva o histórico real
      v_arch := v_arch + 1;
    else
      delete from public.stock_movements where store_id = v_store and product_id = r.id;
      delete from public.products where id = r.id and store_id = v_store;                 -- variações, imagens e detalhes: cascade
      v_del := v_del + 1;
    end if;
  end loop;
  delete from public.categories c where c.store_id = v_store and c.slug like 'ligado-%'
     and not exists (select 1 from public.products p where p.category_id = c.id);
  get diagnostics n_cat = row_count;

  -- ---------- 5) numeração: continua depois do maior número que sobrou ----------
  insert into public.store_sequences (store_id, key, next_value)
  values (v_store, 'service_order', coalesce((select max(number) from public.service_orders where store_id = v_store), 0) + 1)
  on conflict (store_id, key) do update set next_value = excluded.next_value;
  update public.store_counters
     set next_order_number = greatest(1001, coalesce((select max(substring(o.code from '^PED-(\d+)$')::int) + 1 from public.orders o where o.store_id = v_store), 1001))
   where store_id = v_store;

  -- ---------- 6) identidade ----------
  update public.store_settings
     set name = v_nome, address = v_endereco, whatsapp = v_whatsapp, phone = v_telefone, description = v_descricao,
         opening_hours = '{}'::jsonb      -- o horário da demonstração era fictício: preencha em Configurações
   where store_id = v_store;
  update public.stores
     set name = v_nome, is_demo = false, slug = coalesce(v_novo_slug, slug)
   where id = v_store;

  -- ---------- 7) categorias iniciais ----------
  if v_criar_categorias then
    insert into public.categories (store_id, name, slug, position, is_active, stock_kind)
    select v_store, t.name, t.slug, t.pos, true, t.kind
      from (values ('Capinhas', 'capinhas', 1, 'sale'), ('Películas', 'peliculas', 2, 'sale'),
                   ('Fones de ouvido', 'fones-de-ouvido', 3, 'sale'), ('Carregadores e cabos', 'carregadores-e-cabos', 4, 'sale'),
                   ('Acessórios', 'acessorios', 5, 'sale'),
                   ('Telas', 'telas', 101, 'internal'), ('Baterias', 'baterias', 102, 'internal'),
                   ('Conectores de carga', 'conectores-de-carga', 103, 'internal'), ('Alto-falantes', 'alto-falantes', 104, 'internal'),
                   ('Câmeras', 'cameras', 105, 'internal'), ('Outros componentes', 'outros-componentes', 106, 'internal')
           ) as t(name, slug, pos, kind)
     where not exists (select 1 from public.categories c where c.store_id = v_store and (c.slug = t.slug or lower(c.name) = lower(t.name)));
  end if;

  if v_limpar_auditoria then
    delete from public.audit_log where store_id = v_store;
  end if;

  raise notice E'NovaTech pronta.%\n  Produtos apagados: % · arquivados: % · categorias de exemplo removidas: %\n  PRÓXIMO: % revise os serviços e o horário em Configurações.',
    v_report, v_del, v_arch, n_cat,
    case when v_novo_slug is not null then 'faça REDEPLOY na Vercel com STORE_SLUG=' || v_novo_slug || ';' else '' end;
end $$;

-- Conferência (somente leitura): rode depois do passo 2
-- select s.slug, s.name, s.is_demo, ss.whatsapp, ss.address from public.stores s join public.store_settings ss on ss.store_id = s.id where s.segment = 'phone_repair';
