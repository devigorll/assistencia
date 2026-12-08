# NovaTech Assistência Técnica

Aplicação de **assistência técnica de celulares** (site público + painel administrativo), construída sobre a base
da loja de roupas e usando **o mesmo projeto Supabase** dela, com isolamento por empresa e por segmento.

- **Site do cliente:** serviços e preços, solicitação de orçamento, acompanhamento da OS por link (com aprovação ou
  recusa do orçamento), loja de acessórios e peças com sacola e pedido por WhatsApp.
- **Painel:** dashboard da oficina, ordens de serviço (do orçamento à entrega), clientes, produtos e estoque,
  pedidos e vendas de produtos, catálogo de serviços, personalização do site, segurança (MFA e código de autorização)
  e auditoria.

Stack: Next.js 15 (App Router) · React 19 · Tailwind 4 · Supabase (Postgres, Auth, Storage, Realtime) · Vercel.

---

## 1. Antes de tudo (o que depende de você)

| # | Onde | O quê |
|---|---|---|
| 1 | Supabase | **Backup** do banco (Database → Backups) |
| 2 | Vercel (projeto da **loja de roupas**) | Variável `STORE_SLUG=<slug da loja>` + **Redeploy** (ver seção 3, passo 0) |
| 3 | Supabase → SQL Editor | Rodar as migrations **0016 → 0022** (nesta ordem, uma por vez) |
| 4 | Supabase → Authentication | Criar o(s) usuário(s) da assistência (o mesmo e-mail pode estar em várias empresas: ver `docs/MULTIEMPRESA.md`) |
| 5 | Supabase → SQL Editor | Criar a assistência: demonstração **ou** empresa real (seção 3, passo 3) |
| 6 | GitHub + Vercel | Novo repositório e **novo projeto Vercel** com as variáveis da seção 2 |
| 7 | Supabase → SQL Editor | Rodar `supabase/tests/repair_security_test.sql` → `RESULTADO: TUDO OK` |

## 2. Variáveis de ambiente (Vercel → Project → Settings → Environment Variables)

| Variável | Valor | Obrigatória |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | A **mesma** URL da loja (Supabase → Project Settings → API) | Sim |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | A **mesma** chave pública (anon/publishable) da loja | Sim |
| `STORE_SLUG` | Slug da assistência: `novatech` | Recomendada (com 2+ empresas no banco é ela que escolhe a empresa) |
| `CSP_REPORT_ONLY` | `true` só se a política de segurança bloquear algo legítimo | Não |

**Nunca** cadastre a `service_role`/secret key: o app não usa. Modelo: `.env.local.example`.

## 3. Banco de dados (Supabase compartilhado)

> As migrations são **incrementais e aditivas**: não apagam, não renomeiam e não alteram dados da loja de roupas.
> Pré-requisito: o banco já tem as migrations **0001–0015 da loja** (elas estão em `supabase/_referencia_loja_NAO_EXECUTAR/`
> só para consulta — **não rode** esses arquivos de novo).

**Passo 0 — proteger a loja de roupas.** Hoje a loja é a única empresa do banco, e o site dela a encontra sozinho.
Com a assistência serão duas. No projeto Vercel **da loja**, crie `STORE_SLUG=<slug da loja>` (descubra o slug com
`select slug from public.stores;`) e faça **Redeploy**. Se a loja usa domínio próprio cadastrado em `stores.custom_domain`,
ela continua funcionando de qualquer jeito, mas a variável não faz mal.

**Passo 1 — migrations** (SQL Editor → New query → cole o arquivo inteiro → Run; uma por vez):
1. `supabase/migrations/0016_platform_segments.sql` — segmentos, módulos por empresa, numeração por empresa.
2. `supabase/migrations/0017_roles_and_stock_types.sql` — papel `technician` e movimentação `service_use` (rode **sozinha**).
3. `supabase/migrations/0018_service_orders_tables.sql` — tabelas, RLS e auditoria da assistência.
4. `supabase/migrations/0019_service_orders_functions.sql` — regras de negócio (funções do banco).
5. `supabase/migrations/0020_multi_store_members.sql` — um mesmo login em várias empresas, com papel por empresa (`docs/MULTIEMPRESA.md`).
6. `supabase/migrations/0021_stock_kinds.sql` — estoque em duas finalidades: uso interno (peças de reparo) × venda.
7. `supabase/migrations/0022_technician_stock_guard.sql` — o técnico não altera estoque/cadastro diretamente (só pela OS).

**Administração do dia a dia (SQL Editor):** `supabase/admin/` — 01 oficializar a NovaTech (limpa a demonstração e aplica
nome, endereço e WhatsApp; rode primeiro em simulação), 02 funcionários e técnicos, 03 administradores, 04 usuários
(consultar, desativar, reativar), 05 estoque, 06 manutenção e relatórios. Cada arquivo explica o que fazer.

**Passo 2 — usuários.** Authentication → Users → *Add user* → *Create new user* (marque *Auto Confirm*).
Com a 0020, o mesmo e-mail pode ser membro de várias empresas (ex.: você como admin da loja e da assistência):
`select public.platform_add_member('novatech', 'voce@exemplo.com', 'admin');` — detalhes em `docs/MULTIEMPRESA.md`.

**Passo 3 — criar a assistência.**
- *Demonstração* (recomendado para conhecer): abra `supabase/demo/001_repair_demo.sql`, marque
  `v_loja_ja_tem_store_slug := true` (depois do passo 0) e, se quiser, informe `v_admin_email`. Run.
  Cria a empresa **"Ligado Assistência Técnica" (`ligado-demo`)**, marcada como demonstração (depois, `supabase/admin/01_novatech_preparar_loja.sql` a transforma na NovaTech), com produtos, serviços,
  clientes, ~42 OS e ~40 vendas dos últimos 100 dias. Para apagar: `supabase/demo/002_remove_repair_demo.sql`.
- *Empresa real*:
  ```sql
  select public.platform_create_repair_store('Nome da Assistência', 'slug-da-assistencia', 'dono@email.com', 'Nome do Dono');
  -- outros membros: 'admin' | 'manager' | 'staff' | 'technician' (não altera as outras empresas do usuário)
  select public.platform_add_member('slug-da-assistencia', 'tecnico@email.com', 'technician', 'Nome do Técnico');
  ```
  Depois cadastre serviços, produtos e o código de autorização pelo painel.

**Passo 4 — conferir.** `supabase/tests/repair_audit.sql` (somente leitura) e
`supabase/tests/repair_security_test.sql` e `supabase/tests/multi_store_test.sql` (informe os UUIDs; terminam com `RESULTADO: TUDO OK` e não gravam nada).

**Desfazer:** `supabase/rollback/0020_rollback.sql` (só os vínculos multiempresa) · `supabase/rollback/0016_0019_rollback.sql` (⚠ apaga os dados da assistência; não toca na loja).

## 4. GitHub e Vercel

1. Crie um repositório **novo** no GitHub (ex.: `assistencia-novatech`) e envie esta pasta:
   ```bash
   git init && git add . && git commit -m "NovaTech Assistência Técnica v2.0"
   git branch -M main && git remote add origin https://github.com/SEU-USUARIO/assistencia-novatech.git && git push -u origin main
   ```
2. Vercel → **Add New… → Project** → importe o repositório (Framework: Next.js, detectado sozinho).
3. Antes do primeiro deploy, cadastre as variáveis da seção 2 → **Deploy**.
4. Domínio: Project → Settings → **Domains**. Para descobrir a empresa pelo domínio (em vez de `STORE_SLUG`), grave-o:
   `update public.stores set custom_domain = 'assistencia.seudominio.com.br' where slug = 'novatech';`
5. Supabase → Authentication → **URL Configuration**: inclua o domínio novo em *Redirect URLs*.

## 5. Desenvolvimento e verificação

```bash
npm install            # gera o package-lock.json (commite-o)
npm test               # 50+ testes automatizados (lógica, segurança estática, máquina de estados x SQL)
npm run sql:lint       # verificação estrutural das migrations
npm run build          # roda antes: estrutura + segurança + SQL lint
npm run dev            # http://localhost:3000 (precisa de .env.local com as variáveis acima)
npm audit --omit=dev
```

## 6. Documentação

- `docs/IDENTIDADE-VISUAL.md` — marca, paleta, tipografia e componentes.
- `docs/BANCO-DE-DADOS.md` — tabelas, relacionamentos, RLS, funções e o que foi reaproveitado da loja.
- `docs/SEGURANCA.md` — medidas de segurança e checklist.
- `docs/MULTIEMPRESA.md` — mesmo login em várias empresas: como dar, mudar e tirar acesso.
- `docs/ESTOQUE.md` — estoque interno × venda, integração com as OS e reposição.
- `docs/TESTES-MANUAIS.md` — roteiro de conferência no celular, tablet e computador.
- `docs/PATCH-LOJA-SEGMENTO.md` — ajuste opcional (3 linhas) recomendado no painel da loja de roupas.
