# Identidade visual — Ligado Assistência Técnica

**Conceito:** "deixar o celular *ligado* de novo". Energia, confiança e clareza. Visual técnico e limpo, sem exageros.

## Marca
- **Nome:** Ligado Assistência Técnica (curto: *Ligado*). Nome e dados da empresa de demonstração são fictícios.
- **Símbolo:** um raio (energia) — `src/components/brand/brand-mark.tsx`; ícone do navegador em `src/app/icon.svg`
  (vale para o site e para o painel).

## Paleta (tokens em `src/app/globals.css`)
| Papel | Claro | Escuro | Uso |
|---|---|---|---|
| Principal (ação) | `#1257ff` azul elétrico | `#4c86ff` | botões principais, links, destaques, gráfico de serviços |
| Secundária | `#1fb5df` ciano | `#22b8e0` | gráfico de produtos, detalhes |
| Base escura | `#0a1022` azul-marinho | `#060a16` | barra lateral, hero, seção invertida, textos |
| Fundo do painel | `#e8edf7` | `#060a16` | área de trabalho |
| Superfícies | `#ffffff` / `#f1f4fb` | `#0e1527` / `#151e36` | cartões, campos |
| Linhas | `#d3dbeb` | `#26314f` | bordas |
| Texto auxiliar | `#526079` | `#93a3c4` | legendas |
| Sucesso / Alerta / Erro | `#0c7a45` / `#a8660f` / `#c62839` | `#3ddc84` / `#f0b050` / `#ff6b7a` | status das OS, estoque, mensagens |

O significado nunca depende só da cor: toda etiqueta de status tem texto.

## Tipografia
- Archivo (a mesma fonte da base), títulos em peso 800 com espaçamento levemente negativo (`.sh-display`), sem caixa alta
  — mais amigável que a loja de roupas. Texto em peso normal.

## Componentes
- Site: `.sh-btn` (pílula; primário azul), `.sh-field` (raio 10 px), `.sh-chip`, cartões com raio 16 px (`rounded-2xl`).
- Painel: classes `adm-*` herdadas da loja (cartões, tabelas, badges, KPIs que encolhem o número para caber).
- Animações: as mesmas da loja (framer-motion leve + CSS), respeitando "reduzir movimento".

## Imagens
- `public/demo/*.svg`: ilustrações genéricas dos produtos de **demonstração** (sem marcas de terceiros).
- `public/defaults/category-default.svg`: imagem padrão dos cards de categoria (trocável em Configurações → Personalização).
