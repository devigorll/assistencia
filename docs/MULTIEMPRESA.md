# Um mesmo login em várias empresas (migration 0020)

Até a 0019, cada login pertencia a **uma** empresa (`profiles.store_id`). A 0020 permite que o mesmo e-mail seja
membro de várias empresas — por exemplo, você como **admin da loja de roupas e admin da assistência** — com um papel
independente em cada uma.

## Como funciona

| Peça | Papel |
|---|---|
| `store_members` (nova) | Um vínculo por (usuário, empresa): papel (`admin`, `manager`, `staff`, `technician`), nome e situação (ativo/inativo). |
| `profiles` (já existia) | Passa a significar a **empresa principal** do login. É sincronizada com o vínculo dessa empresa. |
| Cabeçalho `x-store-slug` | Cada aplicativo diz ao banco qual empresa está usando (vem do `STORE_SLUG` do deploy). |

Em cada requisição o banco decide a empresa assim:

1. **Com cabeçalho** (aplicativo da assistência): usa a empresa pedida **somente se** o usuário tiver vínculo **ativo**
   nela. Sem vínculo, não há acesso nenhum, e o banco não cai para outra empresa. O cabeçalho só **escolhe** entre
   as empresas do próprio usuário; ele não concede acesso.
2. **Sem cabeçalho** (aplicativo da loja de roupas como está hoje, Realtime, SQL Editor): usa a **empresa principal**,
   exatamente como antes. Por isso a loja de roupas continua funcionando sem nenhuma mudança no código dela.

Todas as políticas RLS já existentes usam `current_store_id()` / `is_admin()`. A 0020 muda só a forma de calcular o
retorno dessas funções, então o isolamento continua valendo em todas as tabelas, tanto da loja quanto da assistência.

## Gerenciar acessos (Supabase → SQL Editor)

Antes de tudo, o usuário precisa existir em **Authentication → Users** (com *Auto Confirm*).

```sql
-- Ver quem tem acesso a quê (todas as empresas, ou uma só)
select * from public.platform_list_members();
select * from public.platform_list_members('ligado-demo');

-- Dar acesso ou mudar o papel (não mexe nas outras empresas do usuário)
select public.platform_add_member('ligado-demo', 'voce@exemplo.com', 'admin');
select public.platform_add_member('ligado-demo', 'tecnico@exemplo.com', 'technician', 'Nome do Técnico');

-- Tirar o acesso a UMA empresa (desativa o vínculo; o histórico continua com o nome da pessoa)
select public.platform_remove_member('ligado-demo', 'tecnico@exemplo.com');

-- Escolher a empresa principal (a usada pelo aplicativo da loja de roupas e pelos avisos em tempo real)
select public.platform_set_primary_store('voce@exemplo.com', 'slug-da-loja');
```

- Papéis: `admin`, `manager`, `staff` e `technician` (o técnico só faz sentido na assistência).
- Para devolver o acesso, rode `platform_add_member` de novo.
- Nenhuma dessas funções pode ser chamada pelo site ou pela API: elas recusam qualquer usuário logado. A tabela
  `store_members` não aceita escrita pela API (sem permissão de INSERT/UPDATE/DELETE), e cada mudança fica
  registrada no histórico (Configurações → Auditoria) da empresa afetada.
- `platform_assign_user` (antiga) continua existindo: ela dá o acesso **e** torna aquela a empresa principal.
  Para só acrescentar uma empresa, use `platform_add_member`.

### O seu caso (dono da plataforma)
Mantenha a **loja de roupas** como empresa principal e adicione as outras:
```sql
select public.platform_add_member('ligado-demo', 'seu-email@exemplo.com', 'admin');
select public.platform_add_member('outra-assistencia', 'seu-email@exemplo.com', 'admin');
```
Depois entre no painel de cada aplicativo com o mesmo e-mail e senha (o MFA também é o mesmo).

## Limites conhecidos (leia)

1. **Aplicativo da loja de roupas: só a empresa principal.** Ele ainda não envia o cabeçalho, então mostra a
   empresa principal do login. Se você vender a **loja de roupas** para mais de um cliente (vários deploys da loja),
   aplique na loja o ajuste da seção "Ajuste opcional na loja" abaixo.
2. **Avisos em tempo real** (Realtime) usam a empresa principal. Nas outras empresas, o painel da assistência
   confere a cada 45 segundos se há novas solicitações e mostra o mesmo aviso.
3. **Upload de imagens** em uma empresa que não é a principal depende de o serviço de Storage do Supabase repassar o
   cabeçalho ao banco. Teste uma vez; se falhar, troque temporariamente a empresa principal
   (`platform_set_primary_store`) para fazer o upload.
4. Com `STORE_SLUG` vazio, o aplicativo envia o domínio acessado (`x-store-host`). Isso só identifica a empresa se o
   domínio estiver cadastrado em `stores.custom_domain`. Por isso, defina `STORE_SLUG` em todo deploy.

## Ajuste opcional na loja de roupas (para vários deploys da loja)

No projeto da loja, faça as mesmas três mudanças desta assistência:
1. Copie `src/lib/supabase/store-headers.ts`.
2. Em `src/lib/supabase/server.ts` e `client.ts`, acrescente `global: { headers: storeHeaders(...) }` (igual aos
   arquivos desta assistência).
3. Em `src/app/layout.tsx`, acrescente `data-store-slug={process.env.STORE_SLUG || undefined}` na tag `<html>`.

Sem esse ajuste a loja continua funcionando normalmente. O que muda é só que ela sempre usa a empresa principal.

## Testar e desfazer
- Teste no banco: `supabase/tests/multi_store_test.sql`. Informe um usuário da loja e um usuário só da assistência;
  o script não grava nada e deve terminar com `RESULTADO: TUDO OK`.
- Desfazer: `supabase/rollback/0020_rollback.sql` e depois rode a `0019` de novo. Cada login volta a ter só a empresa
  principal, e os acessos às outras empresas são perdidos. Nenhum dado de negócio é tocado.
