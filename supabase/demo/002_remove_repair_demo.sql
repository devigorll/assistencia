-- =========================================================================================
-- REMOVE A DEMONSTRAÇÃO DA ASSISTÊNCIA (empresa "ligado-demo")
--
-- Apaga a empresa de demonstração e TUDO dela (OS, clientes, produtos, vendas, histórico...).
-- Só funciona se a empresa estiver marcada como demonstração (stores.is_demo = true): empresas reais e a loja
-- de roupas NUNCA são tocadas. O usuário de login da demonstração (se você criou um) continua em
-- Authentication > Users: apague-o lá, se quiser.
-- =========================================================================================
do $$
declare
  v_slug constant text := 'ligado-demo';
  v_store uuid; t record; v_left int; v_pass int := 0; v_n int;
begin
  select id into v_store from public.stores where slug = v_slug and is_demo;
  if v_store is null then
    if exists (select 1 from public.stores where slug = v_slug) then
      raise exception 'A empresa "%" existe, mas NÃO está marcada como demonstração. Nada foi apagado.', v_slug;
    end if;
    raise notice 'Não há demonstração "%" para remover.', v_slug;
    return;
  end if;

  -- Apaga as linhas da empresa em todas as tabelas com store_id, repetindo até não sobrar nada
  -- (a ordem certa é descoberta sozinha: uma tabela que ainda tem dependentes é tentada de novo na próxima volta).
  loop
    v_pass := v_pass + 1;
    v_left := 0;
    for t in
      select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
        join pg_attribute a on a.attrelid = c.oid and a.attname = 'store_id' and not a.attisdropped
       where s.nspname = 'public' and c.relkind = 'r' and c.relname not in ('stores', 'audit_log')
       order by c.relname
    loop
      begin
        execute format('delete from public.%I where store_id = $1', t.relname) using v_store;
      exception when foreign_key_violation then
        v_left := v_left + 1;
      end;
    end loop;
    exit when v_left = 0;
    if v_pass >= 12 then raise exception 'Não foi possível apagar tudo (dependências restantes em % tabelas). Nada foi apagado.', v_left; end if;
  end loop;

  delete from public.stores where id = v_store;
  delete from public.audit_log where store_id = v_store;
  get diagnostics v_n = row_count;
  raise notice 'Demonstração "%" removida (% voltas de limpeza).', v_slug, v_pass;
end $$;
