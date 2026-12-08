-- =========================================================================================
-- DEMONSTRAÇÃO DA ASSISTÊNCIA "LIGADO"  —  cria uma empresa SEPARADA, marcada como demonstração
--
-- • Cria a empresa "Ligado Assistência Técnica" (slug ligado-demo, stores.is_demo = true, segmento phone_repair)
--   com categorias, produtos (peças e acessórios) com estoque, catálogo de serviços, clientes, aparelhos,
--   ~42 ordens de serviço em todos os status (com orçamento, peças, pagamentos e linha do tempo) e ~40 vendas
--   de produtos — tudo com datas dos últimos 100 dias em relação a HOJE, para o dashboard nunca ficar vazio.
-- • NADA é criado na loja de roupas nem em outra empresa: tudo fica na empresa de demonstração.
-- • Dados fictícios identificados: empresa is_demo = true, pedidos "DEMO-L…" com is_demo, observações "[DEMO]".
-- • Para apagar TUDO: supabase/demo/002_remove_repair_demo.sql.
-- • Valores reproduzíveis (semente fixa). Não roda duas vezes (se a empresa já existir, não faz nada).
--
-- ANTES DE RODAR — PASSO 0 (importante para a loja de roupas):
--   Enquanto existir UMA só empresa ativa, o site da loja de roupas a encontra sozinho. Com a assistência serão DUAS.
--   Garanta que o deploy da loja de roupas na Vercel tem a variável STORE_SLUG=<slug da loja> (ou um domínio próprio
--   cadastrado na loja) e faça "Redeploy". Depois marque v_loja_ja_tem_store_slug := true abaixo.
--
-- COMO USAR: SQL Editor do Supabase > cole este arquivo > ajuste as 2 variáveis marcadas com <<< > Run.
-- =========================================================================================
do $$
declare
  v_loja_ja_tem_store_slug boolean := false;   -- <<< leia o PASSO 0 acima
  v_admin_email text := '';                     -- <<< opcional: e-mail de um usuário EXCLUSIVO da demonstração (Authentication > Users)

  v_name constant text := 'Ligado Assistência Técnica';
  v_slug constant text := 'ligado-demo';
  v_tz   constant text := 'America/Sao_Paulo';
  v_now  timestamptz := now();
  v_store uuid; v_uid uuid; v_count int; v_loja text;

  -- clientes, aparelhos
  v_cnames text[] := array['Ana Beatriz Souza','Bruno Carvalho','Camila Rocha','Diego Martins','Eduarda Lima','Felipe Andrade','Gabriela Nunes',
    'Henrique Prado','Isabela Moreira','João Pedro Alves','Karina Duarte','Lucas Ferreira','Mariana Teixeira','Nicolas Ribeiro','Olívia Campos',
    'Paulo Henrique Dias','Rafaela Gomes','Thiago Barbosa'];
  v_brands text[] := array['Apple','Samsung','Motorola','Xiaomi','Apple','Samsung','Motorola','Samsung','Apple','Xiaomi','Samsung','Motorola','Apple','Samsung','Xiaomi','Motorola','Apple','Samsung'];
  v_models text[] := array['iPhone 11','Galaxy A54','Moto G52','Redmi Note 12','iPhone 12','Galaxy A34','Moto G8','Galaxy S21 FE','iPhone 13','Redmi Note 11',
    'Galaxy A14','Moto Edge 30','iPhone 11','Galaxy A54','Poco X5','Moto G8','iPhone 12','Galaxy A34'];
  v_colors text[] := array['Preto','Grafite','Azul','Branco','Verde','Roxo','Prata'];
  v_cust uuid[] := '{}'; v_dev uuid[] := '{}'; v_cbrand text[] := '{}'; v_cphone text[] := '{}';

  -- cenários de atendimento: problema, serviço, peça, defeito, diagnóstico
  v_sc_problem text[] := array['Tela quebrada, toque falhando','Bateria viciada, desliga com 30%','Não carrega','Molhou e ficou reiniciando',
    'Sem áudio nas ligações','Travando e muito lento','Não liga'];
  v_sc_service text[] := array['Troca de tela','Troca de bateria','Troca de conector de carga','Limpeza pós-contato com líquido',
    'Troca de alto-falante','Atualização e formatação de software','Reparo de placa'];
  v_sc_part text[] := array['tela','bateria','conector',null,'falante',null,null];
  v_sc_defect text[] := array['Display trincado no canto superior; toque sem resposta na metade direita.','Desliga sozinho e esquenta durante a carga.',
    'Carrega só com o cabo em uma certa posição.','Caiu na água; liga e desliga sozinho.','Não ouve a outra pessoa nas chamadas.',
    'Aplicativos fecham sozinhos e o armazenamento está cheio.','Não dá sinal de vida, nem no carregador.'];
  v_sc_diag text[] := array['Display danificado por queda. Placa e câmera frontal OK.','Saúde da bateria em 71%. Necessária substituição.',
    'Conector com pinos oxidados. Substituir conector.','Oxidação leve na placa. Indicada limpeza química.','Alto-falante auricular rompido.',
    'Sistema corrompido. Indicada reinstalação com backup.','Curto no circuito de alimentação. Indicado reparo de placa.'];
  v_cancel text[] := array['Cliente desistiu do conserto','Cliente comprou um aparelho novo','Peça indisponível no fornecedor'];
  v_vias text[] := array['whatsapp','balcao','telefone','site'];

  v_pm_ids uuid[]; v_pm_names text[];
  r record; i int; j int; n int; k int; v_id uuid; v_pid uuid; v_vid uuid; v_cat uuid;
  v_opens timestamptz[] := '{}'; v_sorted timestamptz[]; v_open timestamptz; v_age numeric; v_rand double precision;
  v_status text; v_path text[]; v_step text; v_ts timestamptz;
  t_an timestamptz; t_bud timestamptz; t_app timestamptz; t_comp timestamptz; t_del timestamptz;
  v_ci int; v_sc int; v_os uuid; v_num int; v_code text; v_source text; v_svc record; v_part record; v_part_key text;
  v_serv numeric(12,2); v_parts numeric(12,2); v_disc numeric(12,2); v_total numeric(12,2); v_paid numeric(12,2);
  v_approved boolean; v_via text; v_pidx int; v_sinal numeric(12,2); v_stock int; v_item uuid; v_warr int;
  v_items jsonb; v_it record; v_sub numeric(12,2); v_order uuid; v_sale uuid; v_sold timestamptz; v_os_count int := 0; v_sales int := 0;
begin
  -- ---------------- verificações ----------------
  if exists (select 1 from public.stores where slug = v_slug) then
    raise notice 'A demonstração "%" já existe. Nada foi feito. Para refazer, rode antes 002_remove_repair_demo.sql.', v_slug;
    return;
  end if;
  if not exists (select 1 from public.business_segments where key = 'phone_repair') then
    raise exception 'Aplique antes as migrations 0016 a 0019.';
  end if;
  select count(*), min(slug) into v_count, v_loja from public.stores where is_active;
  if v_count = 1 and not v_loja_ja_tem_store_slug then
    raise exception 'PASSO 0 pendente: hoje existe uma única empresa ativa (slug "%"), que o site encontra sozinho. Com a demonstração serão duas. Defina STORE_SLUG=% no deploy dela na Vercel, faça Redeploy e rode de novo com v_loja_ja_tem_store_slug := true.', v_loja, v_loja;
  end if;
  if nullif(trim(v_admin_email), '') is not null then
    select id into v_uid from auth.users where lower(email) = lower(trim(v_admin_email));
    if v_uid is null then raise exception 'Usuário "%" não encontrado. Crie-o antes em Authentication > Users (Auto Confirm).', v_admin_email; end if;
    if exists (select 1 from public.profiles where id = v_uid) then
      raise exception 'O usuário "%" já tem uma empresa principal. Deixe v_admin_email vazio e, depois deste script, dê acesso à demonstração sem mexer na empresa principal: select public.platform_add_member(''ligado-demo'', ''%'', ''admin'');', v_admin_email, v_admin_email;
    end if;
  end if;

  perform setseed(0.4242);

  -- ---------------- 1) empresa (reutiliza as funções de plataforma) ----------------
  v_store := public.platform_create_repair_store(v_name, v_slug, nullif(trim(v_admin_email), ''), 'Administrador (demonstração)', null, '11987654321', true);
  update public.store_settings
     set description = 'Conserto de celulares com orçamento antes do serviço, acompanhamento online e garantia. (Ambiente de demonstração)',
         phone = '(11) 98765-4321',
         address = 'Rua das Oficinas, 120 — Centro, São Paulo/SP (endereço fictício)',
         opening_hours = '{"Seg a Sex": "9h às 18h", "Sábado": "9h às 13h"}'::jsonb,
         pickup_info = 'Retirada do aparelho no balcão, com o comprovante da OS.'
   where store_id = v_store;

  select array_agg(id order by position, name), array_agg(name order by position, name)
    into v_pm_ids, v_pm_names from public.payment_methods where store_id = v_store and is_active;

  -- ---------------- 2) categorias e produtos (peças e acessórios) ----------------
  insert into public.categories (store_id, name, slug, position) values
    (v_store, 'Películas', 'ligado-peliculas', 1), (v_store, 'Capas', 'ligado-capas', 2),
    (v_store, 'Carregadores e cabos', 'ligado-carregadores', 3), (v_store, 'Fones e áudio', 'ligado-fones', 4),
    (v_store, 'Peças de reposição', 'ligado-pecas', 5);

  create temporary table demo_parts (key text primary key, variant_id uuid, product_id uuid, name text, price numeric) on commit drop;

  for r in
    select * from (values
      ('ligado-peliculas','Película de vidro 3D — linha iPhone','pelicula-3d-iphone','Vidro temperado 9H, borda preta e aplicador.',39.90,null::numeric,true,35,8,'/demo/pelicula.svg',null::text),
      ('ligado-peliculas','Película de vidro — linha Galaxy A','pelicula-galaxy-a','Vidro temperado 9H com cobertura total.',34.90,null,false,28,8,'/demo/pelicula.svg',null),
      ('ligado-peliculas','Película de privacidade','pelicula-privacidade','Escurece a tela para quem olha de lado.',59.90,49.90,false,12,4,'/demo/pelicula.svg',null),
      ('ligado-capas','Capa anti-impacto transparente','capa-anti-impacto','Bordas reforçadas e botões com bom clique.',49.90,null,true,30,6,'/demo/capa.svg',null),
      ('ligado-capas','Capa de silicone aveludada','capa-silicone','Interior em microfibra, várias cores.',59.90,null,false,18,5,'/demo/capa.svg',null),
      ('ligado-capas','Capa carteira em couro sintético','capa-carteira','Porta-cartões e fechamento magnético.',79.90,null,false,0,3,'/demo/capa.svg',null),
      ('ligado-carregadores','Carregador turbo USB-C 25W','carregador-turbo-25w','Carga rápida com proteção contra superaquecimento.',89.90,79.90,true,15,4,'/demo/carregador.svg',null),
      ('ligado-carregadores','Cabo USB-C para USB-C 1 m','cabo-usbc-usbc','Trançado em nylon, até 60 W.',39.90,null,false,40,8,'/demo/cabo.svg',null),
      ('ligado-carregadores','Cabo USB-C para Lightning 1 m','cabo-usbc-lightning','Para carga rápida em iPhone.',49.90,null,false,22,6,'/demo/cabo.svg',null),
      ('ligado-fones','Fone sem fio com estojo de carga','fone-sem-fio','Bluetooth 5.3 e até 20 h com o estojo.',149.90,129.90,true,9,3,'/demo/fone.svg',null),
      ('ligado-fones','Fone com fio USB-C','fone-usbc','Microfone embutido e controle de volume.',59.90,null,false,2,3,'/demo/fone.svg',null),
      ('ligado-pecas','Tela compatível — linha Galaxy A','tela-galaxy-a','Display completo com touch. Uso em ordens de serviço.',289.90,null,false,10,2,'/demo/tela.svg','tela_samsung'),
      ('ligado-pecas','Tela compatível — linha iPhone 11/12','tela-iphone','Display incell com touch. Uso em ordens de serviço.',349.90,null,false,8,2,'/demo/tela.svg','tela_iphone'),
      ('ligado-pecas','Bateria compatível — linha iPhone','bateria-iphone','Bateria com capacidade original.',159.90,null,false,10,3,'/demo/bateria.svg','bateria_iphone'),
      ('ligado-pecas','Bateria compatível — linha Moto G','bateria-moto-g','Bateria com capacidade original.',119.90,null,false,6,3,'/demo/bateria.svg','bateria_moto'),
      ('ligado-pecas','Conector de carga USB-C (placa)','conector-usbc','Placa de carga com microfone.',69.90,null,false,14,3,'/demo/conector.svg','conector'),
      ('ligado-pecas','Alto-falante auricular — linha iPhone','alto-falante-iphone','Alto-falante das ligações.',79.90,null,false,6,2,'/demo/altofalante.svg','falante_iphone')
    ) as t(cat, name, slug, descr, price, promo, featured, stock, low, img, part_key)
  loop
    select id into v_cat from public.categories where store_id = v_store and slug = r.cat;
    insert into public.products (store_id, category_id, name, slug, description, price, promo_price, is_featured, option_names)
    values (v_store, v_cat, r.name, 'ligado-' || r.slug, r.descr, r.price, r.promo, r.featured, '{}') returning id into v_pid;
    insert into public.product_variants (store_id, product_id, options, stock, low_stock_threshold)
    values (v_store, v_pid, '{}'::jsonb, r.stock, r.low) returning id into v_vid;
    insert into public.product_images (store_id, product_id, url, alt, position) values (v_store, v_pid, r.img, r.name, 0);
    if r.stock > 0 then
      insert into public.stock_movements (store_id, variant_id, product_id, type, quantity_before, quantity_change, quantity_after, reason, created_by, created_at)
      values (v_store, v_vid, v_pid, 'entry', 0, r.stock, r.stock, '[DEMO] Estoque inicial', v_uid, v_now - interval '101 days');
    end if;
    if r.part_key is not null then insert into demo_parts values (r.part_key, v_vid, v_pid, r.name, coalesce(r.promo, r.price)); end if;
  end loop;

  -- ---------------- 3) catálogo de serviços ----------------
  insert into public.service_catalog (store_id, name, description, price, estimated_minutes, warranty_days, position) values
    (v_store, 'Troca de tela', 'Substituição do display/touch com teste de toque, brilho e câmera frontal.', 120.00, 90, 90, 1),
    (v_store, 'Troca de bateria', 'Bateria nova com calibração e teste de autonomia.', 80.00, 60, 90, 2),
    (v_store, 'Troca de conector de carga', 'O celular volta a carregar e a transferir dados.', 90.00, 90, 90, 3),
    (v_store, 'Limpeza pós-contato com líquido', 'Desmontagem, banho químico da placa e secagem controlada. Sem garantia de recuperação.', 150.00, 1440, 30, 4),
    (v_store, 'Troca de alto-falante', 'Som de chamadas e mídia de volta ao normal.', 80.00, 60, 90, 5),
    (v_store, 'Atualização e formatação de software', 'Sistema reinstalado e atualizado, com backup quando possível.', 70.00, 120, 30, 6),
    (v_store, 'Reparo de placa', 'Diagnóstico avançado e reparo em microeletrônica. Valor a partir de.', 250.00, 2880, 90, 7),
    (v_store, 'Avaliação técnica', 'Diagnóstico completo. Abatido do valor se você aprovar o serviço.', 30.00, 30, 0, 8);

  -- ---------------- 4) clientes e aparelhos ----------------
  for i in 1..array_length(v_cnames, 1) loop
    insert into public.customers (store_id, name, phone, phone_norm, notes, created_at)
    values (v_store, v_cnames[i], '(11) 9' || lpad((8100 + i * 37)::text, 4, '0') || '-' || lpad((1000 + i * 211)::text, 4, '0'),
            '119' || lpad((8100 + i * 37)::text, 4, '0') || lpad((1000 + i * 211)::text, 4, '0'), '[DEMO] Cliente fictício', v_now - interval '100 days')
    returning id into v_id;
    v_cust := v_cust || v_id; v_cbrand := v_cbrand || v_brands[i];
    insert into public.devices (store_id, customer_id, brand, model, color, accessories, created_at)
    values (v_store, v_id, v_brands[i], v_models[i], v_colors[1 + (i % array_length(v_colors, 1))],
            case when i % 3 = 0 then 'Capa e chip' when i % 3 = 1 then 'Sem acessórios' else 'Carregador' end, v_now - interval '100 days')
    returning id into v_id;
    v_dev := v_dev || v_id;
  end loop;

  -- ---------------- 5) ordens de serviço ----------------
  for i in 1..42 loop
    if i <= 32 then j := 10 + floor(random() * 90)::int; else j := floor(random() * 10)::int; end if;
    v_ts := (((v_now at time zone v_tz)::date - j)::timestamp + make_interval(hours => 9 + floor(random() * 8)::int, mins => floor(random() * 60)::int)) at time zone v_tz;
    v_opens := v_opens || least(v_ts, v_now - interval '20 minutes');
  end loop;
  select array_agg(x order by x) into v_sorted from unnest(v_opens) x;

  for n in 1..array_length(v_sorted, 1) loop
    v_open := v_sorted[n];
    v_age := extract(epoch from (v_now - v_open)) / 86400;
    v_rand := random();
    v_status := case
      when v_age >= 10 then case when v_rand < 0.80 then 'delivered' when v_rand < 0.86 then 'completed' when v_rand < 0.93 then 'cancelled' else 'budget_rejected' end
      when v_age >= 3  then case when v_rand < 0.30 then 'in_repair' when v_rand < 0.50 then 'awaiting_parts' when v_rand < 0.70 then 'completed' when v_rand < 0.85 then 'awaiting_approval' else 'delivered' end
      else case when v_rand < 0.40 then 'awaiting_evaluation' when v_rand < 0.70 then 'in_analysis' else 'awaiting_approval' end
    end;
    v_path := case v_status
      when 'awaiting_evaluation' then array[]::text[]
      when 'in_analysis'       then array['in_analysis']
      when 'awaiting_approval' then array['in_analysis','awaiting_approval']
      when 'awaiting_parts'    then array['in_analysis','awaiting_approval','awaiting_parts']
      when 'in_repair'         then array['in_analysis','awaiting_approval','in_repair']
      when 'completed'         then array['in_analysis','awaiting_approval','in_repair','completed']
      when 'delivered'         then array['in_analysis','awaiting_approval','in_repair','completed','delivered']
      when 'cancelled'         then array['in_analysis','cancelled']
      else array['in_analysis','awaiting_approval','budget_rejected'] end;

    -- horários de cada etapa (sempre no passado e em ordem)
    t_an   := least(v_open + make_interval(hours => 2 + floor(random() * 20)::int), v_now - interval '15 minutes');
    t_bud  := least(t_an + make_interval(hours => 3 + floor(random() * 20)::int), v_now - interval '10 minutes');
    t_app  := least(t_bud + make_interval(hours => 1 + floor(random() * 20)::int), v_now - interval '8 minutes');
    t_comp := least(t_app + make_interval(days => 1 + floor(random() * 3)::int, hours => floor(random() * 6)::int), v_now - interval '6 minutes');
    t_del  := least(t_comp + make_interval(hours => 3 + floor(random() * 40)::int), v_now - interval '4 minutes');

    v_ci := 1 + floor(random() * array_length(v_cust, 1))::int;
    v_sc := 1 + floor(random() * array_length(v_sc_problem, 1))::int;
    v_source := case when random() < 0.25 then 'site' else 'admin' end;
    select * into v_svc from public.service_catalog where store_id = v_store and name = v_sc_service[v_sc];
    v_warr := v_svc.warranty_days;

    -- peça conforme o cenário e a marca do aparelho
    v_part_key := case v_sc_part[v_sc]
      when 'tela' then case when v_cbrand[v_ci] = 'Apple' then 'tela_iphone' when v_cbrand[v_ci] = 'Samsung' then 'tela_samsung' else null end
      when 'bateria' then case when v_cbrand[v_ci] = 'Apple' then 'bateria_iphone' when v_cbrand[v_ci] = 'Motorola' then 'bateria_moto' else null end
      when 'conector' then 'conector'
      when 'falante' then case when v_cbrand[v_ci] = 'Apple' then 'falante_iphone' else null end
      else null end;
    if v_part_key is not null then select * into v_part from demo_parts where key = v_part_key; end if;

    v_serv := 0; v_parts := 0; v_disc := 0;
    if 'awaiting_approval' = any (v_path) then
      v_serv := v_svc.price;
      if v_part_key is not null then v_parts := v_part.price;
      elsif v_sc_part[v_sc] is not null then v_parts := case v_sc_part[v_sc] when 'tela' then 259.90 when 'bateria' then 139.90 else 59.90 end;
      end if;
      if random() < 0.15 then v_disc := least(case when random() < 0.5 then 10 else 20 end, v_serv + v_parts); end if;
    end if;
    v_total := v_serv + v_parts - v_disc;
    v_approved := 'awaiting_parts' = any (v_path) or 'in_repair' = any (v_path);
    v_via := v_vias[1 + floor(random() * 4)::int];

    v_num := public.next_store_number(v_store, 'service_order');
    v_code := 'OS-' || lpad(v_num::text, 4, '0');
    insert into public.service_orders (store_id, number, code, customer_id, device_id, status, source, reported_problem, defect_description,
        diagnosis, service_description, notes, technician_id, services_amount, parts_amount, discount, total, paid_amount,
        approved_total, budget_approved_at, budget_approved_via, warranty_days, warranty_until, opened_at, estimated_completion_at,
        completed_at, delivered_at, cancelled_at, cancel_reason, created_by, created_at)
    values (v_store, v_num, v_code, v_cust[v_ci], v_dev[v_ci], v_status, v_source, v_sc_problem[v_sc],
        case when 'in_analysis' = any (v_path) then v_sc_defect[v_sc] end,
        case when 'awaiting_approval' = any (v_path) then v_sc_diag[v_sc] end,
        case when 'awaiting_approval' = any (v_path) then v_sc_service[v_sc] end,
        '[DEMO] Ordem de serviço fictícia',
        case when array_length(v_path, 1) > 0 then v_uid end,
        v_serv, v_parts, v_disc, v_total, 0,
        case when v_approved then v_total end, case when v_approved then t_app end, case when v_approved then v_via end,
        v_warr, case when v_status = 'delivered' then (t_del at time zone v_tz)::date + v_warr end,
        v_open, (v_open at time zone v_tz)::date + 2 + floor(random() * 4)::int,
        case when v_status in ('completed', 'delivered') then t_comp end, case when v_status = 'delivered' then t_del end,
        case when v_status = 'cancelled' then t_bud end, case when v_status = 'cancelled' then v_cancel[1 + floor(random() * 3)::int] end,
        case when v_source = 'admin' then v_uid end, v_open)
    returning id into v_os;

    -- itens do orçamento
    if v_serv > 0 then
      insert into public.service_order_items (store_id, service_order_id, position, kind, description, quantity, unit_price)
      values (v_store, v_os, 1, 'service', v_svc.name, 1, v_svc.price);
      if v_part_key is not null then
        insert into public.service_order_items (store_id, service_order_id, position, kind, variant_id, description, quantity, unit_price, unit_cost)
        values (v_store, v_os, 2, 'part', v_part.variant_id, v_part.name, 1, v_part.price, round(v_part.price * 0.55, 2)) returning id into v_item;
        -- peça baixada do estoque ao concluir (como faz o sistema)
        if v_status in ('completed', 'delivered') then
          select stock into v_stock from public.product_variants where id = v_part.variant_id for update;
          if v_stock >= 1 then
            update public.product_variants set stock = stock - 1 where id = v_part.variant_id;
            insert into public.stock_movements (store_id, variant_id, product_id, type, quantity_before, quantity_change, quantity_after, reason, created_by, service_order_id, created_at)
            values (v_store, v_part.variant_id, v_part.product_id, 'service_use', v_stock, -1, v_stock - 1, 'Peça usada na ' || v_code, v_uid, v_os, t_comp);
            update public.service_order_items set stock_consumed = true where id = v_item;
          end if;
        end if;
      elsif v_parts > 0 then
        insert into public.service_order_items (store_id, service_order_id, position, kind, description, quantity, unit_price)
        values (v_store, v_os, 2, 'other', 'Peça compatível (encomendada)', 1, v_parts);
      end if;
    end if;

    -- linha do tempo
    insert into public.service_order_events (store_id, service_order_id, type, to_status, message, visible_to_customer, created_by, created_at)
    values (v_store, v_os, 'created', 'awaiting_evaluation',
            case when v_source = 'site' then 'Solicitação recebida pelo site. Em breve entraremos em contato.' else 'Ordem de serviço aberta.' end,
            true, case when v_source = 'admin' then v_uid end, v_open);
    for k in 1..coalesce(array_length(v_path, 1), 0) loop
      v_step := v_path[k];
      v_ts := case v_step when 'in_analysis' then t_an when 'awaiting_approval' then t_bud when 'awaiting_parts' then t_app + interval '30 minutes'
                when 'in_repair' then t_app + interval '1 hour' when 'completed' then t_comp when 'delivered' then t_del
                when 'cancelled' then t_bud else t_app end;
      if v_step = 'awaiting_approval' then
        insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by, created_at)
        values (v_store, v_os, 'item', 'Itens do orçamento atualizados.', false, v_uid, v_ts - interval '5 minutes');
      end if;
      if v_step in ('awaiting_parts', 'in_repair') and k = array_position(v_path, v_step) and v_approved
         and not exists (select 1 from public.service_order_events where service_order_id = v_os and type = 'budget') then
        insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by, created_at)
        values (v_store, v_os, 'budget', case v_via when 'site' then 'Orçamento aprovado pelo cliente no site.' when 'balcao' then 'Orçamento aprovado no balcão.'
                when 'telefone' then 'Orçamento aprovado por telefone.' else 'Orçamento aprovado por WhatsApp.' end,
                true, case when v_via = 'site' then null else v_uid end, t_app);
      end if;
      insert into public.service_order_events (store_id, service_order_id, type, from_status, to_status, message, visible_to_customer, created_by, created_at)
      values (v_store, v_os, 'status', case when k = 1 then 'awaiting_evaluation' else v_path[k - 1] end, v_step,
              case v_step when 'awaiting_approval' then 'Orçamento enviado para a sua aprovação.'
                          when 'completed' then 'Pronto para retirada!'
                          when 'cancelled' then (select cancel_reason from public.service_orders where id = v_os)
                          when 'budget_rejected' then 'Orçamento recusado pelo cliente.' else null end,
              true, case when v_step = 'budget_rejected' and v_via = 'site' then null else v_uid end, v_ts);
    end loop;

    -- pagamentos (sinal na aprovação e/ou saldo na entrega)
    v_paid := 0;
    if v_total > 0 and v_status in ('awaiting_parts', 'in_repair', 'completed', 'delivered') and array_length(v_pm_ids, 1) > 0 then
      v_pidx := case when random() < 0.5 then 1 when random() < 0.6 then least(2, array_length(v_pm_ids, 1)) else least(3, array_length(v_pm_ids, 1)) end;
      if random() < 0.35 then
        v_sinal := round(v_total * 0.5, 2);
        insert into public.service_order_payments (store_id, service_order_id, payment_method_id, payment_method_name, kind, amount, note, created_by, created_at)
        values (v_store, v_os, v_pm_ids[v_pidx], v_pm_names[v_pidx], 'payment', v_sinal, 'Sinal', v_uid, t_app + interval '10 minutes');
        insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by, created_at)
        values (v_store, v_os, 'payment', 'Pagamento de R$ ' || to_char(v_sinal, 'FM999G999G990D00') || ' (' || v_pm_names[v_pidx] || ') registrado.', false, v_uid, t_app + interval '10 minutes');
        v_paid := v_sinal;
      end if;
      if v_status = 'delivered' then
        insert into public.service_order_payments (store_id, service_order_id, payment_method_id, payment_method_name, kind, amount, note, created_by, created_at)
        values (v_store, v_os, v_pm_ids[v_pidx], v_pm_names[v_pidx], 'payment', v_total - v_paid, case when v_paid > 0 then 'Saldo na retirada' end, v_uid, t_del - interval '5 minutes');
        insert into public.service_order_events (store_id, service_order_id, type, message, visible_to_customer, created_by, created_at)
        values (v_store, v_os, 'payment', 'Pagamento de R$ ' || to_char(v_total - v_paid, 'FM999G999G990D00') || ' (' || v_pm_names[v_pidx] || ') registrado.', false, v_uid, t_del - interval '5 minutes');
        v_paid := v_total;
      end if;
      update public.service_orders set paid_amount = v_paid where id = v_os;
    end if;
    v_os_count := v_os_count + 1;
  end loop;

  -- ---------------- 6) vendas de produtos (pedidos confirmados, marcados como demonstração) ----------------
  for n in 1..40 loop
    v_sold := least((((v_now at time zone v_tz)::date - floor(random() * 90)::int)::timestamp
                     + make_interval(hours => 9 + floor(random() * 9)::int, mins => floor(random() * 60)::int)) at time zone v_tz, v_now - interval '3 minutes');
    v_ci := 1 + floor(random() * array_length(v_cust, 1))::int;
    select jsonb_agg(x) into v_items from (
      select jsonb_build_object('id', pv.id, 'name', p.name, 'price', coalesce(pv.price_override, p.promo_price, p.price), 'qty', 1 + (random() < 0.2)::int) as x
        from public.product_variants pv join public.products p on p.id = pv.product_id
        join public.categories c on c.id = p.category_id
       where pv.store_id = v_store and c.slug <> 'ligado-pecas'
       order by random() limit 1 + (random() < 0.35)::int) s;
    select sum((e ->> 'price')::numeric * (e ->> 'qty')::int) into v_sub from jsonb_array_elements(v_items) e;
    v_pidx := 1 + floor(random() * array_length(v_pm_ids, 1))::int;
    v_order := gen_random_uuid();
    insert into public.orders (id, store_id, code, customer_name, customer_phone, notes, status, total, created_at, updated_at, confirmed_at, source, is_demo)
    values (v_order, v_store, 'DEMO-L' || lpad(n::text, 4, '0'), v_cnames[v_ci], '(00) 00000-' || lpad(n::text, 4, '0'),
            '[DEMO] Dados de demonstração', 'completed', v_sub, v_sold - interval '15 minutes', v_sold, v_sold,
            case when random() < 0.6 then 'admin' else 'site' end, true);
    for v_it in select value from jsonb_array_elements(v_items) loop
      insert into public.order_items (store_id, order_id, variant_id, product_name, size, color, variant_label, unit_price, quantity, subtotal)
      values (v_store, v_order, (v_it.value ->> 'id')::uuid, v_it.value ->> 'name', '', '', '', (v_it.value ->> 'price')::numeric,
              (v_it.value ->> 'qty')::int, (v_it.value ->> 'price')::numeric * (v_it.value ->> 'qty')::int);
    end loop;
    insert into public.sales (store_id, order_id, payment_method_id, payment_method_name, subtotal, discount_type, discount_percent,
                              discount_amount, total, status, sold_at, refunded_amount, retro_discount_amount)
    values (v_store, v_order, v_pm_ids[v_pidx], v_pm_names[v_pidx], v_sub, null, null, 0, v_sub, 'completed'::sale_status, v_sold, 0, 0)
    returning id into v_sale;
    insert into public.financial_transactions (store_id, sale_id, type, amount, payment_method_id, description, created_at)
    values (v_store, v_sale, 'income', v_sub, v_pm_ids[v_pidx], 'Venda DEMO-L' || lpad(n::text, 4, '0'), v_sold);
    v_sales := v_sales + 1;
  end loop;

  raise notice 'Demonstração criada: empresa "%" (slug %), % ordens de serviço e % vendas de produtos.', v_name, v_slug, v_os_count, v_sales;
end $$;

-- Conferência (opcional)
select s.name, s.slug, s.segment, s.is_demo,
       (select count(*) from public.service_orders o where o.store_id = s.id) as ordens_de_servico,
       (select count(*) from public.customers c where c.store_id = s.id) as clientes,
       (select count(*) from public.products p where p.store_id = s.id) as produtos,
       (select count(*) from public.orders o where o.store_id = s.id and o.is_demo) as vendas_demo
  from public.stores s where s.slug = 'ligado-demo';
