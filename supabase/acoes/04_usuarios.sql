-- =========================================================================================
-- 04 — CONSULTAR USUÁRIOS, NÍVEIS DE ACESSO E DESATIVAR / REATIVAR           (requer migration 0020)
--
-- FINALIDADE: auditoria de acessos (quem entra em quê, com qual função, se usa MFA, último login) e
--             desativar/reativar funcionários sem apagar histórico.
-- ONDE: Supabase → SQL Editor. Os blocos A, B e C só leem. Os blocos D e E alteram.
-- CUIDADOS: o resultado contém e-mails da equipe. Não exporte nem compartilhe sem necessidade.
-- =========================================================================================

-- ---------------- BLOCO A: equipe da NovaTech, com MFA e último acesso ----------------
select m.full_name                              as nome,
       u.email,
       m.role                                   as funcao,
       case when m.is_active then 'ativo' else 'DESATIVADO' end as situacao,
       (p.store_id = m.store_id)                as empresa_principal,
       exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified') as usa_mfa,
       u.last_sign_in_at                        as ultimo_login,
       u.email_confirmed_at is not null         as email_confirmado,
       m.created_at                             as na_equipe_desde
  from public.store_members m
  join public.stores s     on s.id = m.store_id
  join auth.users u        on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
 where s.slug = 'novatech'                       -- <<< slug
 order by m.is_active desc, m.role, m.full_name;

-- ---------------- BLOCO B: todos os vínculos da plataforma (todas as empresas) ----------------
select * from public.platform_list_members();

-- ---------------- BLOCO C: pontos de atenção ----------------
-- C1) administradores SEM verificação em duas etapas
select u.email, s.slug from public.store_members m join auth.users u on u.id = m.user_id join public.stores s on s.id = m.store_id
 where m.role = 'admin' and m.is_active
   and not exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified');
-- C2) logins criados que não pertencem a nenhuma empresa (convites esquecidos?)
select u.email, u.created_at, u.last_sign_in_at from auth.users u
 where not exists (select 1 from public.store_members m where m.user_id = u.id and m.is_active);
-- C3) membros ativos sem login há mais de 60 dias
select u.email, m.role, u.last_sign_in_at from public.store_members m join auth.users u on u.id = m.user_id
  join public.stores s on s.id = m.store_id
 where s.slug = 'novatech' and m.is_active and (u.last_sign_in_at is null or u.last_sign_in_at < now() - interval '60 days');

-- ---------------- BLOCO D: desativar um funcionário ----------------
-- Efeito imediato no banco: a próxima consulta dele já é recusada. Histórico preservado.
-- (Para administrador, use o bloco D de 03_administradores.sql, que protege o último admin.)
select public.platform_remove_member('novatech', 'pessoa@exemplo.com');

-- ---------------- BLOCO E: reativar (informe a função de novo) ----------------
select public.platform_add_member('novatech', 'pessoa@exemplo.com', 'technician');
