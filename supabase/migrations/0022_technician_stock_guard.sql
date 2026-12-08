-- =========================================================================================
-- 0022 — TÉCNICO NÃO ALTERA O ESTOQUE DIRETAMENTE                    Aplicar DEPOIS da 0021.
--
-- Problema (encontrado na análise): as funções de estoque herdadas da loja (adjust_stock, admin_save_product, ...)
-- conferem a EMPRESA, mas não a FUNÇÃO do usuário. O painel já esconde o estoque do técnico, porém um técnico
-- poderia chamar essas funções direto pela API.
--
-- Solução sem reescrever as funções da loja: cada uma é renomeada para <nome>__core (corpo intacto, sem acesso pela
-- API) e ganha, com o NOME ORIGINAL e a mesma assinatura, uma "porta" que recusa o técnico e repassa o resto.
-- Para a loja de roupas nada muda: ela não tem técnicos, e a porta chama exatamente a mesma função de antes.
-- As peças continuam sendo baixadas normalmente pela OS (repair_transition_service_order não usa estas funções).
-- Também bloqueia o técnico de trocar fotos de produtos e imagens de categorias (políticas RESTRITIVAS).
-- Idempotente (pode rodar de novo). Rollback: supabase/rollback/0022_rollback.sql
-- =========================================================================================
begin;

create or replace function public.repair_deny_technician()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if public.current_staff_role() = 'technician' then
    raise exception 'Técnicos não alteram o cadastro nem o estoque diretamente. As peças usadas são baixadas pela ordem de serviço.';
  end if;
end $$;
revoke all on function public.repair_deny_technician() from public, anon, authenticated;

-- 1) Renomeia as originais (só na primeira execução) ----------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['adjust_stock(uuid, text, integer, text)', 'admin_save_product(uuid, jsonb)', 'set_product_status(uuid, text)',
                           'delete_product(uuid)', 'reorder_product_images(uuid, uuid[])'] loop
    if to_regprocedure('public.' || replace(f, '(', '__core(')) is null then
      execute format('alter function public.%s rename to %s', f, split_part(f, '(', 1) || '__core');
    end if;
    execute format('revoke all on function public.%s from public, anon, authenticated', replace(f, '(', '__core('));
  end loop;
end $$;

-- 2) Portas com o nome original ------------------------------------------------------------------
create or replace function public.adjust_stock(p_variant_id uuid, p_mode text, p_quantity int, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.repair_deny_technician();
  return public.adjust_stock__core(p_variant_id, p_mode, p_quantity, p_reason);
end $$;
revoke all on function public.adjust_stock(uuid, text, int, text) from public, anon;
grant execute on function public.adjust_stock(uuid, text, int, text) to authenticated;

create or replace function public.admin_save_product(p_id uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.repair_deny_technician();
  return public.admin_save_product__core(p_id, p_data);
end $$;
revoke all on function public.admin_save_product(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_product(uuid, jsonb) to authenticated;

create or replace function public.set_product_status(p_product_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.repair_deny_technician();
  return public.set_product_status__core(p_product_id, p_status);
end $$;
revoke all on function public.set_product_status(uuid, text) from public, anon;
grant execute on function public.set_product_status(uuid, text) to authenticated;

create or replace function public.delete_product(p_product_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.repair_deny_technician();
  return public.delete_product__core(p_product_id);
end $$;
revoke all on function public.delete_product(uuid) from public, anon;
grant execute on function public.delete_product(uuid) to authenticated;

create or replace function public.reorder_product_images(p_product_id uuid, p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.repair_deny_technician();
  return public.reorder_product_images__core(p_product_id, p_ids);
end $$;
revoke all on function public.reorder_product_images(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_product_images(uuid, uuid[]) to authenticated;

-- 3) Fotos de produto e imagem de categoria: técnico não altera (políticas restritivas; leitura segue igual) --------
drop policy if exists repair_no_technician_insert_product_images on public.product_images;
create policy repair_no_technician_insert_product_images on public.product_images as restrictive for insert to authenticated
  with check (coalesce(public.current_staff_role(), '') <> 'technician');
drop policy if exists repair_no_technician_update_product_images on public.product_images;
create policy repair_no_technician_update_product_images on public.product_images as restrictive for update to authenticated
  using (coalesce(public.current_staff_role(), '') <> 'technician');
drop policy if exists repair_no_technician_delete_product_images on public.product_images;
create policy repair_no_technician_delete_product_images on public.product_images as restrictive for delete to authenticated
  using (coalesce(public.current_staff_role(), '') <> 'technician');
drop policy if exists repair_no_technician_update_categories on public.categories;
create policy repair_no_technician_update_categories on public.categories as restrictive for update to authenticated
  using (coalesce(public.current_staff_role(), '') <> 'technician');

commit;
