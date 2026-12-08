-- =========================================================================================
-- ROLLBACK da 0020 (um usuário em várias empresas).  Faça BACKUP antes.
--
-- Efeito: cada usuário volta a ter UMA empresa — a principal (profiles.store_id). Os vínculos com OUTRAS empresas
-- (store_members) são apagados; quem dependia deles perde o acesso a essas empresas. Nenhum dado de loja, pedido,
-- venda, OS ou cliente é tocado.
-- Depois deste script, rode de novo a 0019 inteira (só funções: restaura repair_create/update_service_order).
-- =========================================================================================
begin;

drop trigger if exists trg_profiles_sync_member on public.profiles;
drop function if exists public.sync_member_from_profile();
drop policy if exists member_read_stores on public.stores;

-- funções de acesso: definição anterior (empresa = profiles.store_id)
create or replace function public.current_store_id()
returns uuid language sql stable security definer set search_path = public as $$
  select p.store_id from public.profiles p join public.stores s on s.id = p.store_id
   where p.id = auth.uid() and p.is_active and s.is_active
$$;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p join public.stores s on s.id = p.store_id
                  where p.id = auth.uid() and p.is_active and p.role = 'admin' and s.is_active)
$$;
create or replace function public.current_staff_role()
returns text language sql stable security definer set search_path = public as $$
  select p.role::text from public.profiles p join public.stores s on s.id = p.store_id
   where p.id = auth.uid() and p.is_active and s.is_active
$$;
revoke all on function public.current_store_id() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.current_staff_role() from public, anon;
grant execute on function public.current_store_id() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.current_staff_role() to authenticated;

-- platform_assign_user: definição anterior (associa ou MOVE o usuário)
create or replace function public.platform_assign_user(
  p_store_slug text, p_email text, p_full_name text default 'Administrador', p_role app_role default 'admin'
) returns void language plpgsql security definer set search_path = public as $$
declare v_store uuid; v_user uuid;
begin
  if auth.uid() is not null then raise exception 'Função de plataforma: execute pelo SQL Editor do Supabase.'; end if;
  select id into v_store from public.stores where slug = lower(trim(p_store_slug));
  if v_store is null then raise exception 'Loja "%" não encontrada.', p_store_slug; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'Usuário "%" não encontrado. Crie-o antes em Authentication > Users (marque Auto Confirm).', p_email; end if;
  insert into public.profiles (id, full_name, role, is_active, store_id)
  values (v_user, coalesce(nullif(trim(p_full_name), ''), 'Administrador'), p_role, true, v_store)
  on conflict (id) do update
    set store_id = excluded.store_id, role = excluded.role, is_active = true,
        full_name = coalesce(nullif(trim(p_full_name), ''), public.profiles.full_name);
end $$;
revoke all on function public.platform_assign_user(text, text, text, app_role) from public, anon, authenticated;

drop function if exists public.platform_list_members(text);
drop function if exists public.platform_set_primary_store(text, text);
drop function if exists public.platform_remove_member(text, text);
drop function if exists public.platform_add_member(text, text, app_role, text);
drop function if exists public.my_staff_context();
drop function if exists public.current_membership();
drop function if exists public.request_store_hint();

-- is_store_member é usada pelas funções da OS da 0020: a 0019 (rodada em seguida) volta a versão anterior
drop table if exists public.store_members;          -- remove também os gatilhos e a política da tabela
drop function if exists public.sync_profile_from_member();

commit;
-- AGORA: rode supabase/migrations/0019_service_orders_functions.sql de novo; depois, opcionalmente:
--   drop function if exists public.is_store_member(uuid, uuid);
