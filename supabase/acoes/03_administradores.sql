-- =========================================================================================
-- 03 — ADMINISTRADORES DA NOVATECH: conceder e revogar                     (requer migration 0020)
--
-- FINALIDADE: tornar um usuário já cadastrado administrador, ou tirar essa permissão.
-- ONDE: Supabase → SQL Editor. Somente quem tem acesso ao projeto Supabase consegue rodar. Nenhuma tela do
--       site/painel concede administrador, e as funções platform_* recusam chamadas feitas por usuários logados.
-- COMO FUNCIONA: o papel fica em store_members (um por empresa). O sistema NÃO usa user_metadata nem nada que o
--       próprio usuário consiga editar. A permissão vale na próxima página aberta, e o banco recusa o resto na hora.
--
-- CUIDADOS
--   • Mantenha pelo menos DOIS administradores ativos (um reserva), ambos com verificação em duas etapas (MFA):
--     painel → Configurações → Segurança.
--   • Os blocos B e C se recusam a deixar a empresa sem nenhum administrador ativo.
--   • Administrador vê dados de clientes e financeiro: conceda só a quem precisa.
-- =========================================================================================

-- ---------------- BLOCO A: quem é administrador hoje ----------------
select email, role, is_active, is_primary from public.platform_list_members('novatech') where role = 'admin';

-- ---------------- BLOCO B: conceder administrador ----------------
-- O login precisa existir (Authentication → Users). Se a pessoa ainda não era da equipe, passa a ser.
select public.platform_add_member('novatech', 'pessoa@exemplo.com', 'admin', 'Nome da Pessoa');

-- ---------------- BLOCO C: revogar administrador (mantém na equipe com outra função) ----------------
do $$
declare
  v_slug  text := 'novatech';
  v_email text := 'pessoa@exemplo.com';     -- <<<
  v_novo  app_role := 'staff';             -- <<< função que a pessoa passa a ter: manager | staff | technician
  v_store uuid; v_user uuid; n int;
begin
  select id into v_store from public.stores where slug = v_slug;
  select id into v_user from auth.users where lower(email) = lower(v_email);
  select count(*) into n from public.store_members
   where store_id = v_store and role = 'admin' and is_active and user_id is distinct from v_user;
  if n = 0 then raise exception 'Recusado: % é o ÚNICO administrador ativo. Conceda administrador a outra pessoa antes.', v_email; end if;
  raise notice '%', public.platform_add_member(v_slug, v_email, v_novo);
end $$;

-- ---------------- BLOCO D: tirar TODO o acesso à NovaTech (ex.: desligamento) ----------------
-- Desativa o vínculo (não apaga: o histórico de OS e auditoria continua mostrando o nome).
do $$
declare
  v_slug  text := 'novatech';
  v_email text := 'pessoa@exemplo.com';     -- <<<
  v_store uuid; v_user uuid; n int;
begin
  select id into v_store from public.stores where slug = v_slug;
  select id into v_user from auth.users where lower(email) = lower(v_email);
  select count(*) into n from public.store_members
   where store_id = v_store and role = 'admin' and is_active and user_id is distinct from v_user;
  if n = 0 then raise exception 'Recusado: a empresa ficaria sem administrador ativo.'; end if;
  raise notice '%', public.platform_remove_member(v_slug, v_email);
end $$;
-- Se a pessoa não deve mais entrar em NENHUMA empresa: Authentication → Users → (usuário) → "Ban user" ou "Delete user".

-- ---------------- BLOCO E: renomear o administrador criado pela demonstração ----------------
-- (a demonstração cria o nome "Administrador (demonstração)")
select public.platform_add_member('novatech', 'seu-email@exemplo.com', 'admin', 'Seu Nome');
