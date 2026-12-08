# Segurança da assistência

Esta aplicação herda **todas** as medidas da auditoria da loja (v0.12: cabeçalhos/CSP, MFA opcional, erros sem detalhes
técnicos, guarda de autorização em todas as páginas, privilégios mínimos da migration 0015, auditoria, limites de abuso)
e acrescenta as do módulo de assistência. Nada aqui garante invulnerabilidade; é uma redução de risco verificável.

## Medidas implementadas
| Área | Medida |
|---|---|
| Isolamento entre aplicações | RLS por empresa (`store_id`) + exigência de módulo (`store_has_module`) em todas as tabelas/funções novas; o app só aceita empresa do segmento `phone_repair` (site e painel) |
| Escrita | Tabelas da OS **sem** INSERT/UPDATE/DELETE pela API: tudo por funções `SECURITY DEFINER` com `search_path` fixo, `revoke` explícito e validação de cada campo. Exceção: catálogo de serviços (só admin/gerente, via RLS) |
| Papéis | `technician`: diagnóstico e andamento, **sem** financeiro (pagamentos, dashboard, clientes); desconto só gerente/admin; estorno só gerente/admin **+ código de autorização** |
| Regras no banco | Máquina de estados única; aprovação obrigatória antes do reparo; aumento de orçamento aprovado exige nova aprovação; entrega exige pagamento total; cancelamento exige motivo e estorno prévio; baixa de peça bloqueada sem estoque |
| Público | Só 3 funções de escrita/leitura liberadas ao visitante: solicitação (limite 5/h por IP e 60/h por empresa, idempotente, não altera cadastro existente), acompanhamento por **token aleatório** (limite 60/10 min; não devolve telefone, documento, custos nem anotações internas) e resposta ao orçamento (limite 20/10 min) |
| Dados pessoais | Auditoria registra *que* telefone/e-mail/documento/IMEI mudaram, sem guardar o valor; páginas de acompanhamento com `noindex`; senha do aparelho não é armazenada |
| Formulários | Campo-isca contra robôs na solicitação; filtros da URL validados (`parseOsFilters`, UUIDs) e buscas escapadas (`escapeLike`) |
| Build | `prebuild` falha se aparecer tabela sem RLS, função `SECURITY DEFINER` sem `search_path`/`revoke`, segredo no código, escrita direta em tabela protegida ou página do painel sem guarda (`security-check` + `sql-lint`) |

## Checklist
- [ ] Migrations 0016–0020 aplicadas; `repair_audit.sql` conforme o esperado; `repair_security_test.sql` e `multi_store_test.sql` → TUDO OK
- [ ] Revisar periodicamente `select * from public.platform_list_members();` (quem é admin de cada empresa)
- [ ] Loja de roupas com `STORE_SLUG` na Vercel (antes de criar a assistência)
- [ ] Vercel da assistência só com as variáveis públicas (sem `service_role`)
- [ ] Contas da assistência com e-mails próprios; MFA ativado para administradores (Configurações → Segurança)
- [ ] Código de autorização definido (Configurações → Segurança) — exigido para estornos
- [ ] `npm audit --omit=dev` sem alto/crítico e `package-lock.json` commitado
- [ ] (Recomendado) aplicar `docs/PATCH-LOJA-SEGMENTO.md` no painel da loja de roupas
