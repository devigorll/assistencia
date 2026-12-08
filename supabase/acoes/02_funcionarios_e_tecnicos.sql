-- =========================================================================================
-- 02 — CADASTRAR FUNCIONÁRIO OU TÉCNICO NA NOVATECH                        (requer migration 0020)
--
-- FINALIDADE: dar a uma pessoa acesso ao painel da NovaTech com uma função (papel).
-- QUANDO USAR: contratação, ou para dar acesso à NovaTech a alguém que já usa outra empresa da plataforma.
-- ONDE: Supabase → SQL Editor → New query → cole o BLOCO desejado → ajuste → Run.
--
-- PASSO 1 — CRIAR O LOGIN (não é feito por SQL)
--   Supabase → Authentication → Users → "Add user":
--     • "Send invitation": a pessoa recebe um e-mail e define a própria senha (RECOMENDADO); ou
--     • "Create new user": você define uma senha provisória e marca "Auto Confirm User". Entregue a senha
--       pessoalmente e peça para a pessoa trocar.
--   Por que não por SQL: o Supabase guarda a senha com hash e cria registros auxiliares de identidade. Inserir direto
--   em auth.users pode gerar contas quebradas e expor senhas no histórico de consultas.
--
-- PASSO 2 — ASSOCIAR À NOVATECH E DEFINIR A FUNÇÃO (este script)
--   Funções disponíveis (o que cada uma vê no painel):
--     admin       tudo: dashboard, OS, clientes, estoque, vendas, pedidos, todas as configurações e auditoria
--     manager     gerente: tudo da operação, catálogo de serviços e estorno (com o código); sem Auditoria
--     staff       atendimento: dashboard, OS, clientes, estoque, vendas, pedidos, personalização;
--                 sem catálogo de serviços, sem estorno, sem Auditoria
--     technician  técnico: só Ordens de Serviço (diagnóstico, peças, andamento) e a própria Segurança (MFA).
--                 NÃO vê pagamentos, vendas, financeiro, clientes à parte nem as demais configurações.
--
-- INFORMAÇÕES A SUBSTITUIR: slug da empresa, e-mail (igual ao criado no passo 1), função e nome de exibição.
-- CUIDADOS: confira o e-mail; dê a menor função que resolve (técnico ≠ atendimento). A mudança vale na próxima
--           página que a pessoa abrir. Tudo fica registrado em Configurações → Auditoria.
-- =========================================================================================

-- Descobrir o slug da NovaTech (se tiver dúvida)
select slug, name, segment, is_demo from public.stores order by name;

-- ---------------- BLOCO A: cadastrar um funcionário/técnico ----------------
select public.platform_add_member(
  'novatech',                 -- <<< slug da empresa
  'pessoa@exemplo.com',       -- <<< e-mail do login criado no passo 1
  'technician',               -- <<< admin | manager | staff | technician
  'Nome da Pessoa'            -- <<< nome que aparece nas OS e no histórico
);

-- ---------------- BLOCO B: cadastrar vários de uma vez ----------------
-- (cada linha: e-mail, função, nome). Os logins precisam existir antes.
select t.email, public.platform_add_member('novatech', t.email, t.papel::app_role, t.nome) as resultado
  from (values
    ('tecnico1@exemplo.com', 'technician', 'Técnico 1'),
    ('atendimento@exemplo.com', 'staff', 'Atendimento')
  ) as t(email, papel, nome);

-- ---------------- BLOCO C: mudar a função de quem já é da equipe ----------------
-- (mesma função do bloco A: rodar de novo com outra função substitui a anterior)
select public.platform_add_member('novatech', 'pessoa@exemplo.com', 'staff');

-- ---------------- Conferir ----------------
select * from public.platform_list_members('novatech');
