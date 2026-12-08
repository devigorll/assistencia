# Estoque — uso interno × produtos para venda

Um único módulo (**Estoque**, no painel) com duas abas independentes:

| | **Produtos para venda** | **Uso interno (peças)** |
|---|---|---|
| Para quê | Acessórios e eletrônicos vendidos ao cliente | Componentes usados pelos técnicos nos reparos |
| Exemplos | Capinhas, películas, fones, carregadores, cabos | Telas, baterias, conectores, alto-falantes, câmeras |
| Preço de venda | Obrigatório | **Não existe** |
| Aparece no site | Sim, quando "à venda" | **Nunca** (garantido no banco) |
| Campos | Nome, categoria, descrição, preço, promoção, fotos, variações, estoque, situação + custo e fornecedor (dados internos) | Nome, categoria, quantidade, estoque mínimo, SKU, compatibilidade, fornecedor, custo, observações |
| Saídas | Vendas (site/balcão), ajustes | Baixa automática ao **concluir** a OS, ajustes |

## Como funciona por dentro (sem duplicar cadastro)
- **Mesmo cadastro, finalidade diferente.** Os dois tipos usam o mesmo cadastro de produtos e variações, com estoque, histórico, baixa automática na OS e vendas. A coluna `stock_kind` (`sale` | `internal`, migration 0021) diz a finalidade. Assim nada foi duplicado e os registros antigos foram preservados: todos viraram "venda".
- **Item interno nunca está à venda.** Um gatilho no banco mantém o item interno sempre fora da venda (`is_active = false`). O site, o carrinho e a venda de balcão já exigem itens ativos. Duas políticas restritivas também escondem do visitante os itens e categorias internos.
- **Categoria e item têm a mesma finalidade.** O banco recusa, por exemplo, um item interno em "Capinhas".
- **Custo, fornecedor, compatibilidade e observações** ficam em `product_stock_details`, uma tabela que o site nunca lê. O técnico vê os componentes sem custo (função `repair_list_components`).

## Integração com as ordens de serviço
1. No orçamento da OS, "Peça do estoque" abre direto em **Uso interno**. A busca procura por nome, modelo compatível, categoria e SKU, e mostra a quantidade disponível.
2. O valor do componente começa em R$ 0,00. Informe quanto cobrar pela peça, ou deixe 0 se ela já está incluída no preço do serviço. O **custo** cadastrado vai junto para a OS, para o cálculo do lucro.
3. Ao **concluir** a OS, as peças saem do estoque, com o registro "Uso em OS" e o número da OS. Sem estoque suficiente, a conclusão é bloqueada.
4. Em caso de retrabalho (concluída → em manutenção), as peças voltam ao estoque.
5. Relatório: aba Uso interno → "Consumo nas ordens de serviço" (últimos 30 dias). No SQL Editor, `06_manutencao_e_relatorios.sql` (R4).

## Reposição
- Cada item tem um **estoque mínimo**. Quando chega nele ou fica abaixo:
  - Aparece em "**Peças a repor**" no dashboard.
  - Aparece no filtro "A repor" da aba Uso interno.
  - Entra na lista de compras do SQL (R3).
- Entradas de compra, saídas manuais e contagens: botões **Entrada / Saída / Contagem**, com motivo. Tudo fica no histórico do item.

## Permissões
| Ação | Admin | Gerente | Atendimento | Técnico |
|---|---|---|---|---|
| Ver estoque e custos | ✓ | ✓ | ✓ | — (vê só a lista de peças na OS, sem custo) |
| Cadastrar/editar itens, entradas e saídas | ✓ | ✓ | ✓ | — (bloqueado também no banco, migration 0022) |
| Criar/renomear categorias, reclassificar item | ✓ | ✓ | — | — |
| Usar peça na OS | ✓ | ✓ | ✓ | ✓ |
