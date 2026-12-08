-- =========================================================================================
-- CONFERÊNCIA DO BANCO APÓS A ASSISTÊNCIA (somente leitura — não altera nada)
-- Cada bloco diz o resultado ESPERADO. Se algo vier diferente, copie o resultado e envie.
-- =========================================================================================

-- 1) Empresas por segmento.                ESPERADO: a(s) loja(s) de roupas em 'apparel'; a(s) assistência(s) em 'phone_repair'.
select slug, name, segment, is_demo, is_active from public.stores order by segment, slug;

-- 2) Módulos por empresa.                   ESPERADO: 'customers' e 'service_orders' SÓ nas assistências.
select s.slug, string_agg(m.module, ', ' order by m.module) as modulos
  from public.stores s left join public.store_modules m on m.store_id = s.id and m.enabled group by s.slug order by s.slug;

-- 3) Tabelas novas com RLS.                 ESPERADO: todas com rls = true.
select c.relname as tabela, c.relrowsecurity as rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relname in ('business_segments','store_modules','store_sequences','customers','devices','service_orders',
                                             'service_order_items','service_order_events','service_order_payments','service_catalog')
 order by 1;

-- 4) Políticas da assistência.              ESPERADO: só SELECT (exceto service_catalog, que tem uma política ALL para admin/gerente).
select tablename, policyname, cmd, roles from pg_policies
 where schemaname = 'public' and (policyname like 'repair_%' or tablename = 'store_modules') order by 1, 2;

-- 5) O que o visitante pode executar.       ESPERADO: create_order, create_service_request, get_product_badges, get_store_segment,
--                                           resolve_store, respond_service_budget, store_has_module, store_is_active, track_service_order.
select p.oid::regprocedure as executavel_por_anon
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1::text;

-- 6) Funções SECURITY DEFINER sem search_path.  ESPERADO: nenhuma linha.
select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prosecdef and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'));

-- 7) Nenhum dado da assistência "vazou" para a loja de roupas.  ESPERADO: zero em todas as colunas.
select s.slug,
       (select count(*) from public.service_orders o where o.store_id = s.id) as os,
       (select count(*) from public.customers c where c.store_id = s.id) as clientes,
       (select count(*) from public.service_catalog c where c.store_id = s.id) as servicos
  from public.stores s where s.segment = 'apparel';
