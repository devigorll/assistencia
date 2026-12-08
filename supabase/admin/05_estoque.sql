-- =========================================================================================
-- 05 — ESTOQUE DA NOVATECH: produtos para venda × componentes de uso interno     (requer 0020 e 0021)
--
-- FINALIDADE: cadastrar e consultar itens pelo SQL Editor (útil para carga inicial em lote). No dia a dia, o painel
--             faz o mesmo (aba Estoque) depois da etapa 5.
-- ONDE: Supabase → SQL Editor. Rode CADA bloco separadamente (selecione o bloco → Run).
--
-- COMO OS BLOCOS DE CADASTRO FUNCIONAM ("agir como" um administrador)
--   Eles não gravam direto nas tabelas: chamam as MESMAS funções que o painel usa, identificando-se como um
--   administrador/gerente da NovaTech. Assim valem todas as regras (empresa certa, função, validações, histórico de
--   estoque e auditoria com o seu nome). As linhas "set_config"/"set local role" valem só até o "commit" do bloco.
--   Substitua em TODOS os blocos de cadastro:
--     'admin@exemplo.com'  → e-mail de um admin ou gerente ATIVO da NovaTech
--     'novatech'           → slug da empresa
--
-- REGRAS (garantidas no banco)
--   • Componente interno (stock_kind = 'internal'): sem preço de venda, nunca aparece no site nem pode ser vendido;
--     pode ser usado nas OS (baixa automática ao concluir o serviço). Campos: nome, categoria interna, quantidade,
--     estoque mínimo, SKU, compatibilidade, fornecedor, custo e observações.
--   • Produto para venda (stock_kind = 'sale'): preço de venda obrigatório; aparece no site quando "ativo".
--     Custo e fornecedor ficam em product_stock_details (nunca visíveis para o público nem para o técnico).
--   • A categoria precisa ser da mesma finalidade do item.
-- CUIDADOS: confira o e-mail do "agir como"; quantidades mudam o estoque real; tudo fica no histórico.
-- =========================================================================================


-- ======================= CONSULTAS (somente leitura) =======================

-- C1) Categorias por finalidade
select c.stock_kind as finalidade, c.name as categoria, c.is_active as ativa,
       (select count(*) from public.products p where p.category_id = c.id and not p.is_archived) as itens
  from public.categories c join public.stores s on s.id = c.store_id
 where s.slug = 'novatech'
 order by c.stock_kind, c.position, c.name;

-- C2) Componentes de uso interno (com estoque, mínimo, compatibilidade e fornecedor)
select c.name as categoria, p.name as componente, pv.sku, pv.stock as qtd, pv.low_stock_threshold as minimo,
       case when pv.stock <= pv.low_stock_threshold then 'REPOR' else '' end as alerta,
       d.compatibility as compatibilidade, d.supplier as fornecedor, d.cost_price as custo, p.is_archived as arquivado
  from public.products p
  join public.stores s on s.id = p.store_id
  join public.product_variants pv on pv.product_id = p.id
  left join public.categories c on c.id = p.category_id
  left join public.product_stock_details d on d.product_id = p.id
 where s.slug = 'novatech' and p.stock_kind = 'internal'
 order by c.name nulls last, p.name;

-- C3) Produtos para venda (preço, custo, margem, estoque, situação)
select c.name as categoria, p.name as produto, pv.label as variacao, pv.stock as qtd,
       coalesce(pv.price_override, p.promo_price, p.price) as preco_venda, d.cost_price as custo,
       case when d.cost_price > 0 then round((coalesce(pv.price_override, p.promo_price, p.price) / d.cost_price - 1) * 100, 1) end as margem_pct,
       d.supplier as fornecedor,
       case when p.is_archived then 'arquivado' when p.is_active then 'à venda' else 'indisponível' end as situacao
  from public.products p
  join public.stores s on s.id = p.store_id
  join public.product_variants pv on pv.product_id = p.id
  left join public.categories c on c.id = p.category_id
  left join public.product_stock_details d on d.product_id = p.id
 where s.slug = 'novatech' and p.stock_kind = 'sale'
 order by c.name nulls last, p.name, pv.label;

-- C4) Itens de UMA categoria (troque o nome)
select p.stock_kind, p.name, pv.label, pv.stock from public.products p
  join public.stores s on s.id = p.store_id join public.categories c on c.id = p.category_id
  join public.product_variants pv on pv.product_id = p.id
 where s.slug = 'novatech' and c.name = 'Telas' order by p.name;

-- C5) Histórico de movimentações de um item (troque o nome)
select m.created_at, m.type, m.quantity_before, m.quantity_change, m.quantity_after, m.reason
  from public.stock_movements m join public.products p on p.id = m.product_id join public.stores s on s.id = m.store_id
 where s.slug = 'novatech' and p.name = 'Tela iPhone 11 (incell)'
 order by m.created_at desc limit 50;


-- ======================= CADASTROS ("agir como" administrador) =======================

-- K1) Criar uma categoria  (stock_kind: 'sale' = venda | 'internal' = uso interno)
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where lower(email) = lower('admin@exemplo.com')), 'role', 'authenticated')::text, true);
select set_config('request.headers', json_build_object('x-store-slug', 'novatech')::text, true);
set local role authenticated;
select public.repair_save_category(null, '{"name": "Flex e botões", "stock_kind": "internal"}'::jsonb) as categoria_id;
commit;

-- K2) Cadastrar um COMPONENTE de uso interno (sem preço de venda)
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where lower(email) = lower('admin@exemplo.com')), 'role', 'authenticated')::text, true);
select set_config('request.headers', json_build_object('x-store-slug', 'novatech')::text, true);
set local role authenticated;
select public.repair_save_component(null, jsonb_build_object(
  'name',                'Tela iPhone 11 (incell)',
  'category_id',         (select id from public.categories where store_id = public.current_store_id() and name = 'Telas'),
  'initial_stock',       5,
  'low_stock_threshold', 2,
  'sku',                 'TEL-IP11-INC',
  'compatibility',       'iPhone 11',
  'supplier',            'Fornecedor X',
  'cost_price',          180.00,
  'notes',               'Testar touch e True Tone antes de fechar o aparelho.'
)) as resultado;
commit;

-- K3) Cadastrar VÁRIOS componentes de uma vez (carga inicial)
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where lower(email) = lower('admin@exemplo.com')), 'role', 'authenticated')::text, true);
select set_config('request.headers', json_build_object('x-store-slug', 'novatech')::text, true);
set local role authenticated;
select t.nome, public.repair_save_component(null, jsonb_build_object(
         'name', t.nome,
         'category_id', (select id from public.categories where store_id = public.current_store_id() and name = t.categoria),
         'initial_stock', t.qtd, 'low_stock_threshold', t.minimo, 'compatibility', t.compat, 'cost_price', t.custo)) as resultado
  from (values
    ('Bateria iPhone 11',             'Baterias',            4, 2, 'iPhone 11',            95.00),
    ('Conector de carga Moto G8',     'Conectores de carga', 6, 2, 'Moto G8 / G8 Play',    22.00),
    ('Alto-falante auricular A52',    'Alto-falantes',       3, 1, 'Galaxy A52 / A52s',    18.50)
  ) as t(nome, categoria, qtd, minimo, compat, custo);
commit;

-- K4) Cadastrar um PRODUTO PARA VENDA (preço obrigatório) + custo e fornecedor
--     status: 'active' (à venda no site) | 'unavailable' (cadastrado, fora do site) | 'archived'
--     Fotos: envie pelo painel (Estoque → produto → Fotos).
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where lower(email) = lower('admin@exemplo.com')), 'role', 'authenticated')::text, true);
select set_config('request.headers', json_build_object('x-store-slug', 'novatech')::text, true);
set local role authenticated;
with novo as (
  select public.admin_save_product(null, jsonb_build_object(
    'name',        'Capinha anti-impacto iPhone 13',
    'description', 'Bordas reforçadas e botões com bom clique.',
    'category_id', (select id from public.categories where store_id = public.current_store_id() and name = 'Capinhas'),
    'price',       59.90,
    'status',      'active',
    'options',     '[]'::jsonb,
    'variants',    jsonb_build_array(jsonb_build_object('options', '{}'::jsonb, 'stock', 10, 'low_stock_threshold', 3))
  )) as r
)
select (r ->> 'id') as produto_id,
       public.repair_set_product_details((r ->> 'id')::uuid, '{"cost_price": 18.00, "supplier": "Distribuidora Y"}'::jsonb)
  from novo;
commit;

-- K5) Atualizar QUANTIDADE (entrada de compra, saída manual ou contagem)
--     modo: 'add' (entrada) | 'remove' (saída) | 'set' (contagem: define o valor exato)
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where lower(email) = lower('admin@exemplo.com')), 'role', 'authenticated')::text, true);
select set_config('request.headers', json_build_object('x-store-slug', 'novatech')::text, true);
set local role authenticated;
select public.adjust_stock(
  (select pv.id from public.product_variants pv join public.products p on p.id = pv.product_id
    where p.store_id = public.current_store_id() and p.name = 'Tela iPhone 11 (incell)' limit 1),
  'add', 3, 'Compra NF 1234 - Fornecedor X') as resultado;
commit;

-- K6) Alterar dados de um componente existente (mesmo formato do K2, informando o id)
--     O "initial_stock" é ignorado na edição: quantidade muda só pelo K5.
-- select public.repair_save_component('<id do componente>', jsonb_build_object('name', '...', 'low_stock_threshold', 3, ...));

-- K7) Reclassificar um item cadastrado na aba errada (somente admin/gerente)
--     Para 'sale' o item fica indisponível até receber preço e ser ativado no painel.
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where lower(email) = lower('admin@exemplo.com')), 'role', 'authenticated')::text, true);
select set_config('request.headers', json_build_object('x-store-slug', 'novatech')::text, true);
set local role authenticated;
select public.repair_set_stock_kind(
  (select id from public.products where store_id = public.current_store_id() and name = 'Nome do item'),
  'internal',
  (select id from public.categories where store_id = public.current_store_id() and name = 'Outros componentes'));
commit;
