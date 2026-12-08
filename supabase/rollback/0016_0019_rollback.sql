-- =========================================================================================
-- ROLLBACK da assistência (0016–0019).  ⚠ DESTRUTIVO PARA OS DADOS DA ASSISTÊNCIA ⚠
--
-- Apaga as tabelas e funções do módulo de ordens de serviço e OS DADOS DELAS (clientes, aparelhos, OS,
-- pagamentos de OS, catálogo de serviços). NÃO toca em nenhuma tabela, função ou dado da loja de roupas
-- (exceto remover a coluna opcional stock_movements.service_order_id).
-- Antes: rode supabase/demo/002_remove_repair_demo.sql (se usou a demonstração) e faça BACKUP.
-- Valores de enum (technician, service_use) não podem ser removidos do Postgres e ficam (inofensivos).
-- =========================================================================================
begin;

drop function if exists public.repair_dashboard(date, date);
drop function if exists public.respond_service_budget(uuid, boolean);
drop function if exists public.track_service_order(uuid);
drop function if exists public.create_service_request(uuid, text, text, text, text, text, uuid);
drop function if exists public.repair_refund_payment(uuid, uuid, numeric, text, text);
drop function if exists public.repair_register_payment(uuid, uuid, numeric, text);
drop function if exists public.repair_add_note(uuid, text, boolean);
drop function if exists public.repair_transition_service_order(uuid, text, text, boolean);
drop function if exists public.repair_approve_budget(uuid, text);
drop function if exists public.repair_save_service_items(uuid, jsonb);
drop function if exists public.repair_update_service_order(uuid, jsonb);
drop function if exists public.repair_create_service_order(jsonb);
drop function if exists public.repair_upsert_customer(uuid, text, text, text, text, text);
drop function if exists public.repair_recalc(uuid);
drop function if exists public.repair_allowed_transitions(text);
drop function if exists public.repair_norm_phone(text);

alter table public.stock_movements drop constraint if exists stock_movements_service_order_fk;
alter table public.stock_movements drop column if exists service_order_id;

drop table if exists public.service_order_payments, public.service_order_events, public.service_order_items,
                     public.service_orders, public.devices, public.customers, public.service_catalog cascade;

-- O audit_row_change estendido (0018) é compatível com a versão da loja: pode permanecer.

drop function if exists public.platform_create_repair_store(text, text, text, text, text, text, boolean);
drop function if exists public.platform_set_store_segment(text, text);
drop function if exists public.next_store_number(uuid, text);
drop function if exists public.require_module(text);
drop function if exists public.current_staff_role();
drop function if exists public.get_store_segment(uuid);
drop function if exists public.store_has_module(uuid, text);
drop table if exists public.store_sequences, public.store_modules cascade;
alter table public.stores drop constraint if exists stores_segment_fk;
alter table public.stores drop column if exists segment;
alter table public.stores drop column if exists is_demo;
drop table if exists public.business_segments;
commit;
