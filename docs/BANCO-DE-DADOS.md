# Banco de dados — assistência no Supabase compartilhado

## Princípios
1. **Um projeto Supabase, várias empresas.** Toda linha tem `store_id`; o RLS só mostra a empresa do usuário logado
   (`current_store_id()`, herdado da loja). Uma assistência nunca vê dados da loja de roupas, e vice-versa.
2. **Segmento + módulos.** `stores.segment` (`apparel` | `phone_repair`) e `store_modules` (quais recursos a empresa usa).
   As políticas e funções da assistência exigem o módulo (`store_has_module`): mesmo um administrador da loja de roupas
   recebe "recurso não habilitado" se chamar uma função de OS.
3. **Migrations só aditivas** (0016–0022). Nenhuma tabela, coluna, função ou dado da loja é removido ou reescrito.
4. **Nomes por domínio**: `customers`, `devices`, `service_*`; políticas com prefixo `repair_`; funções `repair_*`.

## Migrations
| Arquivo | Conteúdo | Efeito na loja de roupas |
|---|---|---|
| 0016 | `business_segments`, `store_modules`, `store_sequences`; colunas `stores.segment` (padrão `apparel`) e `stores.is_demo`; funções `store_has_module`, `get_store_segment`, `current_staff_role`, `require_module`, `next_store_number`, `platform_create_repair_store`, `platform_set_store_segment` | Nenhum (a loja vira `apparel` e ganha os módulos que já usa) |
| 0017 | Enum `app_role` + `technician`; enum `stock_movement_type` + `service_use` | Nenhum |
| 0018 | Tabelas `customers`, `devices`, `service_orders`, `service_order_items`, `service_order_events`, `service_order_payments`, `service_catalog`; RLS; auditoria; realtime da OS; coluna opcional `stock_movements.service_order_id` | Nenhum funcional. A auditoria passa a ocultar valores de telefone/e-mail/documento (vale para as duas aplicações) |
| 0019 | Funções da OS (abrir, editar, orçamento, aprovação, status, pagamentos, estorno, solicitação pública, acompanhamento, dashboard) | Nenhum |
| 0020 | `store_members` (um login em várias empresas, papel por empresa); `current_store_id`/`is_admin`/`current_staff_role` passam a considerar a empresa pedida pelo aplicativo (cabeçalho `x-store-slug`, exige vínculo ativo); funções `platform_add_member`, `platform_remove_member`, `platform_set_primary_store`, `platform_list_members`; `platform_assign_user` deixa de tirar o usuário das outras empresas | Nenhum para quem não envia o cabeçalho: sem cabeçalho vale a empresa principal, exatamente como antes. Detalhes em `docs/MULTIEMPRESA.md` |
| 0021 | Finalidade do estoque: `products.stock_kind` / `categories.stock_kind` (`sale` \| `internal`); tabela `product_stock_details` (custo, fornecedor, compatibilidade, observações — só escritório lê); item interno nunca ativo/visível; funções `repair_save_category`, `repair_save_component`, `repair_set_product_details`, `repair_set_stock_kind`, `repair_list_components`, `repair_stock_alerts`, `repair_parts_consumption`; custo automático da peça na OS | Nenhum: tudo existente vira `sale`; as políticas novas para visitantes são restritivas e só escondem itens `internal`, que a loja não tem |
| 0022 | Funções de estoque/cadastro herdadas (`adjust_stock`, `admin_save_product`, `set_product_status`, `delete_product`, `reorder_product_images`) renomeadas para `*__core` (sem acesso pela API) e substituídas por "portas" com o mesmo nome que recusam o técnico; políticas restritivas impedem o técnico de mexer em fotos e imagens de categoria | Nenhum: a loja não tem técnicos e a porta chama exatamente a mesma função |

## Relacionamentos (todas as chaves são compostas `(id, store_id)`)
```
business_segments ──< stores ──< store_modules
                        ├──< store_members (login × empresa: admin · manager · staff · technician)
                        ├──< profiles (empresa PRINCIPAL do login)
                        ├──< customers ──< devices ──┐
                        │        └─────────────────────┴──< service_orders ──┬──< service_order_items ──> product_variants (peça)
                        │                                       │            ├──< service_order_events
                        │                                       │            └──< service_order_payments ──> payment_methods
                        │                                       └──> service_orders (retorno em garantia)
                        ├──< service_catalog
                        ├──< products ──< product_variants ──< stock_movements (+ service_order_id)
                        └──< orders ──< order_items ; orders ── sales ── financial_transactions   (vendas de produtos)
```

## Reaproveitado da loja (sem cópia de tabelas)
Empresas e equipe (`stores`, `profiles`, MFA, papéis), configurações (`store_settings`), segurança (`store_security`,
código de autorização), auditoria (`audit_log`), limites de abuso (`rate_limits`), catálogo (`categories`, `products`,
`product_variants` com variações, `product_images`), estoque (`stock_movements`), formas de pagamento, pedidos/vendas de
produtos (`orders`, `sales`, `financial_transactions`) e as funções da loja para eles.

## Decisões
- **Pagamentos de OS** ficam em `service_order_payments` (livro próprio). O livro-caixa das vendas da loja não muda; o
  dashboard soma os dois. Assim nenhuma função da loja precisou ser alterada.
- **Peças** são produtos do estoque; a baixa acontece ao **concluir** o serviço (movimento `service_use`) e volta ao
  estoque em caso de retrabalho.
- **Status da OS:** aguardando avaliação → em análise → aguardando aprovação → (aguardando peças) → em manutenção →
  concluído → entregue; também cancelado e orçamento reprovado. As transições válidas são decididas no banco
  (`repair_allowed_transitions`) e espelhadas no front (`src/lib/repair/status.ts`, conferido por teste automático).
- **Senha do aparelho não é armazenada** (o formulário avisa para não informar).
