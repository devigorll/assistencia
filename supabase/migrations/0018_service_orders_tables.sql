-- =========================================================================================
-- 0018 — MÓDULO DE ORDENS DE SERVIÇO: TABELAS, RLS E PRIVILÉGIOS (aditivo)   Aplicar DEPOIS da 0017.
--
-- Tabelas NOVAS (nenhuma da loja de roupas é alterada, exceto 1 coluna opcional em stock_movements):
--   customers · devices · service_orders · service_order_items · service_order_events ·
--   service_order_payments · service_catalog
-- Isolamento:
--   • toda tabela tem store_id e FKs COMPOSTAS (id, store_id): nada aponta para dados de outra empresa;
--   • políticas RLS próprias da assistência ("repair_*"), exigindo o módulo habilitado (store_has_module);
--   • gravação só por funções do banco (0019), exceto o catálogo de serviços (admin/manager);
--   • visitantes (anon) só leem o catálogo de serviços ativo; nada mais.
-- Rollback: supabase/rollback/0016_0019_rollback.sql
-- =========================================================================================
begin;

-- ---------------------------------------------------------
-- 1) CLIENTES (módulo "customers")
-- ---------------------------------------------------------
create table if not exists public.customers (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references public.stores (id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 2 and 120),
  phone      text not null check (char_length(phone) between 8 and 30),
  phone_norm text not null check (phone_norm ~ '^[0-9]{10,11}$'),
  email      text check (email is null or char_length(email) <= 254),
  document   text check (document is null or char_length(document) <= 20),
  notes      text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_id_store_key unique (id, store_id),
  constraint customers_store_phone_key unique (store_id, phone_norm)
);
create index if not exists customers_store_name_idx on public.customers (store_id, name);

-- ---------------------------------------------------------
-- 2) APARELHOS
-- ---------------------------------------------------------
create table if not exists public.devices (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores (id) on delete cascade,
  customer_id uuid not null,
  brand       text not null check (char_length(trim(brand)) between 1 and 40),
  model       text not null check (char_length(trim(model)) between 1 and 60),
  color       text check (color is null or char_length(color) <= 30),
  imei        text check (imei is null or char_length(imei) <= 20),
  serial      text check (serial is null or char_length(serial) <= 40),
  accessories text check (accessories is null or char_length(accessories) <= 300),
  notes       text check (notes is null or char_length(notes) <= 500),
  created_at  timestamptz not null default now(),
  constraint devices_id_store_key unique (id, store_id),
  constraint devices_customer_fk foreign key (customer_id, store_id) references public.customers (id, store_id) on delete restrict
);
create index if not exists devices_store_customer_idx on public.devices (store_id, customer_id);

-- ---------------------------------------------------------
-- 3) ORDENS DE SERVIÇO
--    Status (texto com CHECK; as transições válidas ficam na função repair_allowed_transitions, na 0019):
--    awaiting_evaluation · in_analysis · awaiting_approval · awaiting_parts · in_repair ·
--    completed · delivered · cancelled · budget_rejected
-- ---------------------------------------------------------
create table if not exists public.service_orders (
  id                      uuid primary key default gen_random_uuid(),
  store_id                uuid not null references public.stores (id) on delete cascade,
  number                  int  not null check (number >= 1),
  code                    text not null,
  customer_id             uuid not null,
  device_id               uuid not null,
  status                  text not null default 'awaiting_evaluation'
    check (status in ('awaiting_evaluation', 'in_analysis', 'awaiting_approval', 'awaiting_parts', 'in_repair',
                      'completed', 'delivered', 'cancelled', 'budget_rejected')),
  source                  text not null default 'admin' check (source in ('admin', 'site')),
  reported_problem        text not null check (char_length(trim(reported_problem)) between 3 and 500),
  defect_description      text check (defect_description is null or char_length(defect_description) <= 2000),
  diagnosis               text check (diagnosis is null or char_length(diagnosis) <= 2000),
  service_description     text check (service_description is null or char_length(service_description) <= 2000),
  notes                   text check (notes is null or char_length(notes) <= 2000),
  technician_id           uuid references public.profiles (id) on delete set null,
  services_amount         numeric(12,2) not null default 0 check (services_amount >= 0),
  parts_amount            numeric(12,2) not null default 0 check (parts_amount >= 0),
  discount                numeric(12,2) not null default 0 check (discount >= 0),
  total                   numeric(12,2) not null default 0 check (total >= 0),
  paid_amount             numeric(12,2) not null default 0 check (paid_amount >= 0),
  approved_total          numeric(12,2) check (approved_total is null or approved_total >= 0),
  budget_approved_at      timestamptz,
  budget_approved_via     text check (budget_approved_via is null or budget_approved_via in ('balcao', 'whatsapp', 'telefone', 'site')),
  warranty_days           int  not null default 90 check (warranty_days between 0 and 3650),
  warranty_until          date,
  parent_service_order_id uuid,
  tracking_token          uuid not null default gen_random_uuid() unique,
  idempotency_key         uuid unique,
  opened_at               timestamptz not null default now(),
  estimated_completion_at date,
  completed_at            timestamptz,
  delivered_at            timestamptz,
  cancelled_at            timestamptz,
  cancel_reason           text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  created_by              uuid references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint service_orders_id_store_key unique (id, store_id),
  constraint service_orders_number_key unique (store_id, number),
  constraint service_orders_code_key unique (store_id, code),
  constraint service_orders_discount_ok check (discount <= services_amount + parts_amount),
  constraint service_orders_customer_fk foreign key (customer_id, store_id) references public.customers (id, store_id) on delete restrict,
  constraint service_orders_device_fk foreign key (device_id, store_id) references public.devices (id, store_id) on delete restrict,
  constraint service_orders_parent_fk foreign key (parent_service_order_id, store_id) references public.service_orders (id, store_id) on delete set null (parent_service_order_id)
);
create index if not exists service_orders_store_status_idx   on public.service_orders (store_id, status);
create index if not exists service_orders_store_opened_idx   on public.service_orders (store_id, opened_at desc);
create index if not exists service_orders_store_customer_idx on public.service_orders (store_id, customer_id);
create index if not exists service_orders_store_device_idx   on public.service_orders (store_id, device_id);

-- ---------------------------------------------------------
-- 4) ITENS DA OS (serviços, peças e outros). Peça com variant_id baixa o estoque ao CONCLUIR o serviço.
-- ---------------------------------------------------------
create table if not exists public.service_order_items (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references public.stores (id) on delete cascade,
  service_order_id uuid not null,
  position         int  not null default 0,
  kind             text not null check (kind in ('service', 'part', 'other')),
  variant_id       uuid,
  description      text not null check (char_length(trim(description)) between 1 and 200),
  quantity         int  not null check (quantity between 1 and 9999),
  unit_price       numeric(12,2) not null check (unit_price >= 0),
  unit_cost        numeric(12,2) check (unit_cost is null or unit_cost >= 0),
  stock_consumed   boolean not null default false,
  constraint service_order_items_os_fk foreign key (service_order_id, store_id) references public.service_orders (id, store_id) on delete cascade,
  constraint service_order_items_variant_fk foreign key (variant_id, store_id) references public.product_variants (id, store_id) on delete set null (variant_id)
);
create index if not exists service_order_items_os_idx on public.service_order_items (service_order_id);

-- ---------------------------------------------------------
-- 5) LINHA DO TEMPO
-- ---------------------------------------------------------
create table if not exists public.service_order_events (
  id                  uuid primary key default gen_random_uuid(),
  store_id            uuid not null references public.stores (id) on delete cascade,
  service_order_id    uuid not null,
  type                text not null check (type in ('created', 'status', 'note', 'budget', 'payment', 'item')),
  from_status         text,
  to_status           text,
  message             text check (message is null or char_length(message) <= 1000),
  visible_to_customer boolean not null default false,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  constraint service_order_events_os_fk foreign key (service_order_id, store_id) references public.service_orders (id, store_id) on delete cascade
);
create index if not exists service_order_events_os_idx on public.service_order_events (service_order_id, created_at);

-- ---------------------------------------------------------
-- 6) PAGAMENTOS DA OS (livro próprio dos serviços; o livro-caixa das vendas de produtos não é tocado)
-- ---------------------------------------------------------
create table if not exists public.service_order_payments (
  id                  uuid primary key default gen_random_uuid(),
  store_id            uuid not null references public.stores (id) on delete cascade,
  service_order_id    uuid not null,
  payment_method_id   uuid,
  payment_method_name text not null,
  kind                text not null check (kind in ('payment', 'refund')),
  amount              numeric(12,2) not null check (amount > 0),
  note                text check (note is null or char_length(note) <= 300),
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  constraint service_order_payments_os_fk foreign key (service_order_id, store_id) references public.service_orders (id, store_id) on delete restrict,
  constraint service_order_payments_pm_fk foreign key (payment_method_id, store_id) references public.payment_methods (id, store_id) on delete set null (payment_method_id)
);
create index if not exists service_order_payments_os_idx on public.service_order_payments (service_order_id);
create index if not exists service_order_payments_store_time_idx on public.service_order_payments (store_id, created_at);

-- ---------------------------------------------------------
-- 7) CATÁLOGO DE SERVIÇOS (vitrine pública e atalho ao montar o orçamento)
-- ---------------------------------------------------------
create table if not exists public.service_catalog (
  id                uuid primary key default gen_random_uuid(),
  store_id          uuid not null references public.stores (id) on delete cascade,
  name              text not null check (char_length(trim(name)) between 2 and 80),
  description       text check (description is null or char_length(description) <= 300),
  price             numeric(12,2) not null check (price >= 0),
  estimated_minutes int check (estimated_minutes is null or estimated_minutes between 1 and 20160),
  warranty_days     int not null default 90 check (warranty_days between 0 and 3650),
  is_active         boolean not null default true,
  position          int not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint service_catalog_id_store_key unique (id, store_id),
  constraint service_catalog_name_key unique (store_id, name)
);

-- ---------------------------------------------------------
-- 8) Histórico de estoque ligado à OS (única alteração em tabela existente: coluna opcional, nula nas linhas atuais)
-- ---------------------------------------------------------
alter table public.stock_movements add column if not exists service_order_id uuid;
do $$ begin
  alter table public.stock_movements add constraint stock_movements_service_order_fk
    foreign key (service_order_id, store_id) references public.service_orders (id, store_id) on delete restrict;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------
-- 9) Gatilhos: atualização de data e "a empresa de um registro nunca muda"
-- ---------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['customers', 'devices', 'service_orders', 'service_order_items', 'service_order_events', 'service_order_payments', 'service_catalog'] loop
    execute format('drop trigger if exists trg_%s_keep_store on public.%I', t, t);
    execute format('create trigger trg_%s_keep_store before update on public.%I for each row execute function public.prevent_store_change()', t, t);
  end loop;
  foreach t in array array['customers', 'service_orders', 'service_catalog'] loop
    execute format('drop trigger if exists trg_%s_updated on public.%I', t, t);
    execute format('create trigger trg_%s_updated before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------
-- 10) RLS — políticas próprias da assistência (prefixo repair_)
-- ---------------------------------------------------------
alter table public.customers              enable row level security;
alter table public.devices                enable row level security;
alter table public.service_orders         enable row level security;
alter table public.service_order_items    enable row level security;
alter table public.service_order_events   enable row level security;
alter table public.service_order_payments enable row level security;
alter table public.service_catalog        enable row level security;

-- Privilégios mínimos: leitura para a equipe; escrita só por funções (exceto catálogo).
revoke all on public.customers, public.devices, public.service_orders, public.service_order_items,
              public.service_order_events, public.service_order_payments, public.service_catalog from anon, authenticated;
grant select on public.customers, public.devices, public.service_orders, public.service_order_items,
                public.service_order_events, public.service_order_payments, public.service_catalog to authenticated;
grant insert, update, delete on public.service_catalog to authenticated;
grant select on public.service_catalog to anon;

do $$
declare t text;
begin
  foreach t in array array['devices', 'service_orders', 'service_order_items', 'service_order_events'] loop
    execute format('drop policy if exists repair_staff_read_%s on public.%I', t, t);
    execute format($p$create policy repair_staff_read_%s on public.%I for select to authenticated
      using (store_id = (select public.current_store_id())
             and (select public.store_has_module((select public.current_store_id()), 'service_orders')))$p$, t, t);
  end loop;
end $$;

drop policy if exists repair_staff_read_customers on public.customers;
create policy repair_staff_read_customers on public.customers for select to authenticated
  using (store_id = (select public.current_store_id())
         and (select public.store_has_module((select public.current_store_id()), 'customers')));

-- Técnico não vê pagamentos (financeiro)
drop policy if exists repair_staff_read_service_order_payments on public.service_order_payments;
create policy repair_staff_read_service_order_payments on public.service_order_payments for select to authenticated
  using (store_id = (select public.current_store_id())
         and (select public.store_has_module((select public.current_store_id()), 'service_orders'))
         and coalesce((select public.current_staff_role()), 'technician') in ('admin', 'manager', 'staff'));

-- Catálogo de serviços: visitante lê só os ativos; equipe lê tudo da própria empresa; admin/manager escrevem
drop policy if exists repair_public_read_service_catalog on public.service_catalog;
create policy repair_public_read_service_catalog on public.service_catalog for select to anon
  using (is_active and public.store_has_module(store_id, 'service_orders'));
drop policy if exists repair_staff_read_service_catalog on public.service_catalog;
create policy repair_staff_read_service_catalog on public.service_catalog for select to authenticated
  using (store_id = (select public.current_store_id())
         and (select public.store_has_module((select public.current_store_id()), 'service_orders')));
drop policy if exists repair_manager_write_service_catalog on public.service_catalog;
create policy repair_manager_write_service_catalog on public.service_catalog for all to authenticated
  using (store_id = (select public.current_store_id()) and (select public.store_has_module((select public.current_store_id()), 'service_orders'))
         and coalesce((select public.current_staff_role()), '') in ('admin', 'manager'))
  with check (store_id = (select public.current_store_id()) and (select public.store_has_module((select public.current_store_id()), 'service_orders'))
         and coalesce((select public.current_staff_role()), '') in ('admin', 'manager'));

-- ---------------------------------------------------------
-- 11) Auditoria: mesmos gatilhos da loja, com dados pessoais ocultos (função estendida de forma compatível)
-- ---------------------------------------------------------
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb; v_new jsonb; v_row jsonb; v_changes jsonb := '{}'::jsonb; k text;
  v_store uuid;
  -- ruído e segredos: nunca vão para o log (o hash do código de autorização, por exemplo)
  v_skip text[] := array['updated_at', 'created_at', 'stock', 'pin_hash', 'failed_attempts', 'locked_until', 'option_key', 'size', 'color', 'tracking_token', 'phone_norm'];
  -- dados pessoais: o log mostra que o campo mudou, sem guardar o conteúdo
  v_redact text[] := array['phone', 'email', 'document', 'imei', 'serial'];
begin
  if tg_op = 'DELETE' then v_old := to_jsonb(old); v_row := v_old;
  elsif tg_op = 'INSERT' then v_new := to_jsonb(new); v_row := v_new;
  else v_old := to_jsonb(old); v_new := to_jsonb(new); v_row := v_new; end if;

  v_store := nullif(v_row ->> 'store_id', '')::uuid;
  if v_store is null then return null; end if;

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k <> all (v_skip) and (v_old -> k) is distinct from (v_new -> k) then
        if k = any (v_redact) then
          v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('de', '(oculto)', 'para', '(oculto)'));
        else
          v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('de', left(coalesce(v_old ->> k, '∅'), 200), 'para', left(coalesce(v_new ->> k, '∅'), 200)));
        end if;
      end if;
    end loop;
    if v_changes = '{}'::jsonb then return null; end if;   -- só mudou estoque/ruído (já há movimentação própria)
  end if;

  insert into public.audit_log (store_id, actor, action, table_name, row_id, label, changes)
  values (v_store, auth.uid(), tg_op, tg_table_name, coalesce(v_row ->> 'id', v_row ->> 'store_id'),
          coalesce(v_row ->> 'name', v_row ->> 'full_name', v_row ->> 'label', v_row ->> 'code'), v_changes);
  return null;
end $$;

revoke all on function public.audit_row_change() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['customers', 'service_orders', 'service_catalog'] loop
    execute format('drop trigger if exists trg_audit_%s on public.%I', t, t);
    execute format('create trigger trg_audit_%s after insert or update or delete on public.%I for each row execute function public.audit_row_change()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------
-- 12) Tempo real para o painel (avisa a equipe de novas solicitações). Protegido pelo RLS acima.
-- ---------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.service_orders;
exception when others then null; end $$;

commit;
