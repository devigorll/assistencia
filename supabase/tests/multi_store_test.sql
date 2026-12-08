-- =========================================================================================
-- TESTE: UM USUÁRIO EM VÁRIAS EMPRESAS (migration 0020)  —  NÃO DEIXA NENHUM DADO NO BANCO
--
-- Rode no SQL Editor depois da 0020. Informe (Authentication > Users > "User UID"):
--   u_loja   : um usuário da LOJA DE ROUPAS      (vira, só durante o teste, admin também na assistência)
--   u_repair : um usuário SÓ da assistência      (prova que ele não entra na loja escolhendo o cabeçalho)
-- O script simula os cabeçalhos que os aplicativos enviam (x-store-slug) e termina SEMPRE com uma "exceção"
-- proposital que desfaz tudo. "RESULTADO: TUDO OK" = passou.
-- =========================================================================================
do $$
declare
  u_loja   uuid := '00000000-0000-0000-0000-000000000000';   -- <<< usuário da loja de roupas
  u_repair uuid := '00000000-0000-0000-0000-000000000000';   -- <<< usuário só da assistência

  s_loja uuid; s_rep uuid; slug_loja text; slug_rep text; e_loja text; fails text := ''; n int; ctx jsonb; v_role text;
  v_loja_prod int; v_rep_prod int;
begin
  select p.store_id, s.slug into s_loja, slug_loja from public.profiles p join public.stores s on s.id = p.store_id where p.id = u_loja and p.is_active;
  select p.store_id, s.slug into s_rep,  slug_rep  from public.profiles p join public.stores s on s.id = p.store_id where p.id = u_repair and p.is_active;
  if s_loja is null or public.get_store_segment(s_loja) <> 'apparel' then raise exception 'Informe em u_loja um usuário ativo da loja de roupas.'; end if;
  if s_rep is null or public.get_store_segment(s_rep) <> 'phone_repair' then raise exception 'Informe em u_repair um usuário ativo da assistência.'; end if;
  if exists (select 1 from public.store_members where user_id = u_repair and store_id = s_loja and is_active) then
    raise exception 'u_repair já é membro da loja de roupas; escolha um usuário só da assistência.';
  end if;
  select email into e_loja from auth.users where id = u_loja;
  select role::text into v_role from public.profiles where id = u_loja;
  select count(*) into v_loja_prod from public.products where store_id = s_loja;
  select count(*) into v_rep_prod  from public.products where store_id = s_rep;

  -- 0) todo usuário existente virou membro da própria empresa
  if (select count(*) from public.profiles p where p.store_id is not null and not exists
        (select 1 from public.store_members m where m.user_id = p.id and m.store_id = p.store_id)) > 0 then
    fails := fails || E'\n - 0 há perfis sem vínculo correspondente em store_members';
  end if;

  -- preparação (SQL Editor): o usuário da loja passa a ser admin também da assistência
  perform public.platform_add_member(slug_rep, e_loja, 'admin');
  if (select store_id from public.profiles where id = u_loja) <> s_loja then fails := fails || E'\n - P1 adicionar à assistência mudou a empresa principal'; end if;
  if (select role::text from public.profiles where id = u_loja) <> v_role then fails := fails || E'\n - P2 adicionar à assistência mudou o papel na loja'; end if;

  -- ===== A) mesmo login, SEM cabeçalho (aplicativo da loja hoje): continua na loja de roupas, como antes
  perform set_config('request.headers', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_loja, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.current_store_id() is distinct from s_loja then fails := fails || E'\n - A1 sem cabeçalho não ficou na empresa principal'; end if;
  select count(*) into n from public.products where store_id = s_rep; if n <> 0 then fails := fails || E'\n - A2 sem cabeçalho enxergou produtos da assistência'; end if;
  reset role;

  -- ===== B) mesmo login, cabeçalho da ASSISTÊNCIA: entra como admin da assistência e só vê a assistência
  perform set_config('request.headers', json_build_object('x-store-slug', slug_rep)::text, true);
  set local role authenticated;
  if public.current_store_id() is distinct from s_rep then fails := fails || E'\n - B1 cabeçalho da assistência não selecionou a assistência'; end if;
  if not public.is_admin() then fails := fails || E'\n - B2 deveria ser admin na assistência'; end if;
  ctx := public.my_staff_context();
  if ctx ->> 'state' <> 'ok' or ctx ->> 'segment' <> 'phone_repair' then fails := fails || format(E'\n - B3 contexto inesperado: %s', ctx); end if;
  select count(*) into n from public.products where store_id = s_loja; if n <> 0 then fails := fails || E'\n - B4 dentro da assistência enxergou produtos da loja'; end if;
  select count(*) into n from public.products; if n <> v_rep_prod then fails := fails || E'\n - B5 contagem de produtos da assistência diferente'; end if;
  begin insert into public.store_members (user_id, store_id, role) values (u_loja, s_loja, 'admin'); fails := fails || E'\n - B6 vínculo gravado direto pela API';
  exception when insufficient_privilege then null; end;
  begin perform public.platform_add_member(slug_loja, e_loja, 'admin'); fails := fails || E'\n - B7 função de plataforma aceita por usuário logado';
  exception when others then if sqlerrm not like '%SQL Editor%' then fails := fails || format(E'\n - B7 mensagem inesperada: %s', sqlerrm); end if; end;
  reset role;

  -- ===== C) papel diferente por empresa: vira "staff" na assistência e continua com o papel antigo na loja
  perform set_config('request.jwt.claims', '', true);   -- funções de plataforma: só sem usuário logado (SQL Editor)
  perform public.platform_add_member(slug_rep, e_loja, 'staff');
  perform set_config('request.jwt.claims', json_build_object('sub', u_loja, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.current_staff_role() is distinct from 'staff' then fails := fails || E'\n - C1 papel na assistência não mudou para staff'; end if;
  reset role;
  perform set_config('request.headers', json_build_object('x-store-slug', slug_loja)::text, true);
  set local role authenticated;
  if public.current_staff_role() is distinct from v_role then fails := fails || E'\n - C2 papel na loja foi afetado'; end if;
  reset role;

  -- ===== D) acesso removido: com o cabeçalho da assistência, não entra mais (e não cai para a loja)
  perform set_config('request.jwt.claims', '', true);
  perform public.platform_remove_member(slug_rep, e_loja);
  perform set_config('request.jwt.claims', json_build_object('sub', u_loja, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-store-slug', slug_rep)::text, true);
  set local role authenticated;
  if public.current_store_id() is not null then fails := fails || E'\n - D1 após remover o acesso, ainda entra na assistência'; end if;
  if public.my_staff_context() ->> 'state' <> 'inactive' then fails := fails || E'\n - D2 contexto deveria ser "inactive"'; end if;
  select count(*) into n from public.products; if n <> 0 then fails := fails || E'\n - D3 sem acesso, ainda lê produtos'; end if;
  reset role;

  -- ===== E) usuário SÓ da assistência escolhendo o cabeçalho da loja: nada (o cabeçalho não concede acesso)
  perform set_config('request.headers', json_build_object('x-store-slug', slug_loja)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_repair, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.current_store_id() is not null then fails := fails || E'\n - E1 usuário da assistência entrou na loja pelo cabeçalho'; end if;
  if public.my_staff_context() ->> 'state' <> 'no-profile' then fails := fails || E'\n - E2 contexto deveria ser "no-profile"'; end if;
  select count(*) into n from public.products; if n <> 0 then fails := fails || E'\n - E3 usuário da assistência leu produtos da loja'; end if;
  select count(*) into n from public.store_members where store_id = s_loja; if n <> 0 then fails := fails || E'\n - E4 usuário da assistência leu a equipe da loja'; end if;
  reset role;

  -- ===== F) nada da loja mudou
  perform set_config('request.headers', '', true);
  if (select count(*) from public.products where store_id = s_loja) <> v_loja_prod then fails := fails || E'\n - F1 produtos da loja mudaram'; end if;

  if fails <> '' then raise exception E'RESULTADO: FALHAS ENCONTRADAS (nada foi gravado):%', fails; end if;
  raise exception 'RESULTADO: TUDO OK — mesmo login em duas empresas com papéis independentes, cabeçalho só escolhe entre as empresas do próprio usuário, remoção de acesso efetiva e loja de roupas intacta. (O teste desfaz tudo; esta "exceção" é proposital.)';
end $$;
