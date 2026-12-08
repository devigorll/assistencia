-- =========================================================================================
-- ROLLBACK da 0022: tira as "portas" e devolve às funções originais o nome e a permissão de antes.
-- Nenhum dado é tocado.
-- =========================================================================================
begin;
drop policy if exists repair_no_technician_insert_product_images on public.product_images;
drop policy if exists repair_no_technician_update_product_images on public.product_images;
drop policy if exists repair_no_technician_delete_product_images on public.product_images;
drop policy if exists repair_no_technician_update_categories on public.categories;

do $$
declare f text;
begin
  foreach f in array array['adjust_stock(uuid, text, integer, text)', 'admin_save_product(uuid, jsonb)', 'set_product_status(uuid, text)',
                           'delete_product(uuid)', 'reorder_product_images(uuid, uuid[])'] loop
    if to_regprocedure('public.' || replace(f, '(', '__core(')) is not null then
      execute format('drop function if exists public.%s', f);
      execute format('alter function public.%s rename to %s', replace(f, '(', '__core('), split_part(f, '(', 1));
      execute format('revoke all on function public.%s from public, anon', f);
      execute format('grant execute on function public.%s to authenticated', f);
    end if;
  end loop;
end $$;

drop function if exists public.repair_deny_technician();
commit;
