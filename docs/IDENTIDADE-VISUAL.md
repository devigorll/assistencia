# Identidade visual — NovaTech

**Conceito:** a NovaTech é uma *nova estrela*: tecnologia precisa e atendimento confiável. O visual é sóbrio
(azul profundo e azul-noite), técnico (traços retos, cantos de 10–12 px) e tem uma assinatura pequena e
reconhecível, a **faísca de quatro pontas**.

## Marca
- **Nome:** NovaTech. No logotipo, "Nova" vem na cor do texto e "Tech" na cor de ação (`Wordmark`).
- **Símbolo:** um "N" de traços retos sobre um bloco azul-noite, com a faísca no canto superior direito.
  - Componente: `src/components/brand/brand-mark.tsx` (`BrandMark`, `Wordmark` e `BrandLogo` = símbolo + nome).
  - Favicon do site **e** do painel: `src/app/icon.svg`. Ícone do iPhone ("adicionar à tela de início"): `src/app/apple-icon.png`.
  - Arquivos para uso externo (redes sociais, fachada, cartão): `public/brand/novatech-simbolo.svg` e `public/brand/novatech-logo.svg`.
- **Uso:**
  - Respeite uma área livre de pelo menos ¼ da altura do símbolo.
  - Não troque as cores da faísca nem a deforme.
  - Sobre fundo escuro, o bloco do símbolo passa sozinho para o azul NovaTech.
- **Onde aparece:** cabeçalho, menu e rodapé do site, menu lateral e login do painel, comprovante impresso da OS,
  imagens padrão (capa e categorias).

## Paleta (tokens em `src/app/globals.css`; site e painel usam os mesmos nomes)
| Papel | Claro | Escuro | Uso |
|---|---|---|---|
| Ação principal (`--accent`) | `#1B3FA0` azul NovaTech | `#3D66D6` azul aceso | botões principais, item ativo do menu, links |
| Profundidade (`--accent-2`) | `#0B1A3A` marinho | `#12286B` | degradês (substitui o azul-claro anterior) |
| Base escura (`--side`) | `#071330` azul-noite | `#030814` | barra lateral, seções escuras, rodapé |
| Faísca (`--spark`) | `#8FB0FF` | `#8FB0FF` | **só** no símbolo e em detalhes mínimos |
| Fundo do painel | `#EEF1F7` | `#050B1A` | área de trabalho |
| Superfícies | `#FFFFFF` / `#F3F5FA` | `#0B1429` / `#111D38` | cartões, campos |
| Linhas | `#D8DEEA` | `#22305A` | bordas |
| Texto / auxiliar | `#0B1530` / `#55617A` | `#E9EEFB` / `#95A3C3` | textos |
| Sucesso / Alerta / Erro | `#0C7A45` / `#A8660F` / `#C62839` | `#3DDC84` / `#F0B050` / `#FF6B7A` | status, estoque, mensagens |

Contraste: texto branco sobre `#1B3FA0` ≈ 9,3:1 e sobre `#3D66D6` ≈ 5,2:1 (AA). O significado nunca depende só
da cor: toda etiqueta de status tem texto.

## Tipografia
- **Archivo** em toda a aplicação.
- **Títulos:** largura expandida (`font-stretch: 112%`), peso 800 e espaçamento levemente negativo (`.sh-display` no site; `h1` no painel). É a "voz" da marca.
- **Textos:** largura normal.
- **Campos de formulário:** 16 px no celular (o iPhone não dá zoom ao tocar) e 14 px a partir de 640 px.

## Formas e componentes
- **Botões:** cantos de 12 px no site (`.sh-btn`) e no painel (`.adm-btn`), com altura mínima de 44–48 px para o toque. Selos e filtros continuam em pílula.
- **Campos:** cantos de 10–12 px. Caixas de texto começam com 2 linhas e crescem com o conteúdo até 14 rem.
- **Campos opcionais longos** (defeito, diagnóstico, observações): aparecem como "+ Adicionar …" (`.adm-add-field`) e só abrem quando usados (`NoteFields`).
- **Janelas (modais):** `.adm-sheet`. No celular sobem de baixo, nunca passam de 85% da tela e mantêm os botões fixos no rodapé (`.adm-sheet-actions`).
- **Ícones:** lucide, traço 1,6–2.

## WhatsApp
Todos os botões usam `whatsappChatUrl()` (`src/lib/whatsapp.ts`), no formato oficial
`https://wa.me/55DDDNÚMERO?text=...`, com mensagem pronta para cada contexto:
- **Geral:** rodapé e botão flutuante.
- **Orçamento:** seção de contato da página inicial.
- **Produto:** página do produto.
- **OS:** página de acompanhamento.
- **Pós-solicitação:** tela de confirmação do pedido de orçamento.

O número vem de Configurações da loja (`store_settings.whatsapp`). Para a NovaTech: `5511984079841`.
