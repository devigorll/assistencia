-- =========================================================================================
-- 06 — MANUTENÇÃO, CONFERÊNCIAS DE SEGURANÇA E RELATÓRIOS DA NOVATECH
--
-- ONDE: Supabase → SQL Editor. Rode um bloco por vez. TODOS são somente leitura, exceto M2 (limpeza de contadores
--       antigos de limite de abuso, que não contêm dados de negócio).
-- SUBSTITUA: 'novatech' pelo slug, se for diferente.
-- SUGESTÃO DE ROTINA: S1–S3 todo mês e depois de cada migration; R1–R4 toda semana.
-- =========================================================================================

-- ======================= SEGURANÇA =======================

-- S1) Tabelas do sistema SEM RLS (o esperado é NENHUMA linha)
select c.relname as tabela_sem_rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

-- S2) Funções que VISITANTES (anon) podem executar. Esperado, e nada além disso:
--     create_order, create_service_request, get_product_badges (se existir), get_store_segment, resolve_store,
--     respond_service_budget, store_has_module, store_is_active, track_service_order
select p.proname as funcao, p.prosecdef as security_definer
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
 order by 1;

-- S3) Tabelas em que visitantes podem GRAVAR (o esperado é NENHUMA linha)
select table_name, privilege_type from information_schema.role_table_grants
 where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE');

-- S4) Administradores sem MFA e vínculos da NovaTech → ver 04_usuarios.sql (bloco C)

-- ======================= OPERAÇÃO =======================

-- R1) OS atrasadas (previsão vencida e ainda não concluídas)
select so.code, so.status, so.estimated_completion_at as previsao, current_date - so.estimated_completion_at as dias_atraso,
       c.name as cliente, d.brand || ' ' || d.model as aparelho
  from public.service_orders so join public.stores s on s.id = so.store_id
  join public.customers c on c.id = so.customer_id left join public.devices d on d.id = so.device_id
 where s.slug = 'novatech' and so.status not in ('completed', 'delivered', 'cancelled', 'budget_rejected')
   and so.estimated_completion_at < current_date
 order by so.estimated_completion_at;

-- R2) Aparelhos prontos esperando retirada há mais de 15 dias (cobrar retirada / guarda)
select so.code, so.completed_at::date as pronto_em, current_date - so.completed_at::date as dias, c.name, c.phone,
       so.total - so.paid_amount as a_receber
  from public.service_orders so join public.stores s on s.id = so.store_id join public.customers c on c.id = so.customer_id
 where s.slug = 'novatech' and so.status = 'completed' and so.completed_at < now() - interval '15 days'
 order by so.completed_at;

-- R3) Componentes e produtos no estoque mínimo ou abaixo (lista de compras)
select p.stock_kind as finalidade, p.name, pv.label, pv.stock as qtd, pv.low_stock_threshold as minimo, d.supplier as fornecedor
  from public.products p join public.stores s on s.id = p.store_id
  join public.product_variants pv on pv.product_id = p.id
  left join public.product_stock_details d on d.product_id = p.id
 where s.slug = 'novatech' and not p.is_archived and pv.is_active and pv.stock <= pv.low_stock_threshold
 order by p.stock_kind, pv.stock, p.name;

-- R4) Consumo de peças nas OS no mês atual (líquido de devoluções por retrabalho) e custo estimado
select p.name, p.stock_kind, sum(-m.quantity_change) as qtd_usada, count(distinct m.service_order_id) as os,
       round(sum(-m.quantity_change) * coalesce(max(d.cost_price), 0), 2) as custo_estimado
  from public.stock_movements m join public.stores s on s.id = m.store_id
  join public.products p on p.id = m.product_id left join public.product_stock_details d on d.product_id = p.id
 where s.slug = 'novatech' and m.service_order_id is not null
   and m.created_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
 group by p.name, p.stock_kind having sum(-m.quantity_change) <> 0
 order by qtd_usada desc;

-- R5) Faturamento do mês: serviços (recebimentos das OS) + produtos (vendas líquidas de estorno)
with s as (select id from public.stores where slug = 'novatech'),
     ini as (select date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' as t)
select 'Serviços (OS)' as origem,
       coalesce(sum(case when pay.kind = 'payment' then pay.amount else -pay.amount end), 0) as valor
  from public.service_order_payments pay, s, ini where pay.store_id = s.id and pay.created_at >= ini.t
union all
select 'Produtos (vendas)', coalesce(sum(sa.net_total), 0)
  from public.sales sa, s, ini where sa.store_id = s.id and sa.sold_at >= ini.t;

-- R6) Garantias em vigor (para atender retorno de cliente)
select so.code, c.name, c.phone, d.brand || ' ' || d.model as aparelho, so.delivered_at::date as entregue, so.warranty_until as garantia_ate
  from public.service_orders so join public.stores s on s.id = so.store_id
  join public.customers c on c.id = so.customer_id left join public.devices d on d.id = so.device_id
 where s.slug = 'novatech' and so.status = 'delivered' and so.warranty_until >= current_date
 order by so.warranty_until;

-- R7) Últimas 100 alterações registradas na auditoria (quem fez o quê)
select a.created_at, coalesce(m.full_name, '(SQL Editor / sistema)') as autor, a.action, a.table_name, a.label, a.changes
  from public.audit_log a join public.stores s on s.id = a.store_id
  left join public.store_members m on m.user_id = a.actor and m.store_id = a.store_id
 where s.slug = 'novatech'
 order by a.created_at desc limit 100;

-- R8) Localizar todos os dados de um cliente (pedido de acesso/correção pela LGPD). Troque o telefone (só dígitos).
select 'cliente' as tipo, c.id::text, c.name as descricao, c.created_at from public.customers c join public.stores s on s.id = c.store_id
 where s.slug = 'novatech' and c.phone_norm = '11999999999'
union all
select 'OS', so.id::text, so.code || ' — ' || so.status, so.created_at from public.service_orders so
  join public.customers c on c.id = so.customer_id join public.stores s on s.id = so.store_id
 where s.slug = 'novatech' and c.phone_norm = '11999999999'
order by 4;

-- R9) Contagem por tabela da NovaTech (tire antes e depois de qualquer manutenção grande)
select 'service_orders' as tabela, count(*) from public.service_orders where store_id = (select id from public.stores where slug = 'novatech')
union all select 'customers', count(*) from public.customers where store_id = (select id from public.stores where slug = 'novatech')
union all select 'products (venda)', count(*) from public.products where stock_kind = 'sale' and store_id = (select id from public.stores where slug = 'novatech')
union all select 'products (interno)', count(*) from public.products where stock_kind = 'internal' and store_id = (select id from public.stores where slug = 'novatech')
union all select 'orders', count(*) from public.orders where store_id = (select id from public.stores where slug = 'novatech')
union all select 'sales', count(*) from public.sales where store_id = (select id from public.stores where slug = 'novatech')
union all select 'store_members', count(*) from public.store_members where store_id = (select id from public.stores where slug = 'novatech');

-- ======================= MANUTENÇÃO =======================

-- M1) Conferir a identidade publicada (nome, endereço, WhatsApp)
select s.slug, s.name, s.is_demo, s.is_active, ss.name as nome_exibido, ss.address, ss.whatsapp, ss.phone
  from public.stores s join public.store_settings ss on ss.store_id = s.id where s.slug = 'novatech';

-- M2) Limpar contadores antigos de limite de abuso (anti-spam). Não toca em dados de negócio. Pode rodar sempre.
delete from public.rate_limits where window_start < now() - interval '2 days';

-- M3) Suspender / reativar a empresa inteira (site fora do ar e painel bloqueado; dados preservados)
-- select public.platform_set_store_active('novatech', false);
-- select public.platform_set_store_active('novatech', true);
