# Roteiro de conferência — NovaTech v2.0

Os testes automatizados (`npm test`, verificadores do build e scripts SQL de teste) cobrem as regras e a segurança.
Este roteiro é o que **só dá para conferir com a aplicação rodando**: visual, celular e fluxo real. Leva ~20 minutos.
Use um celular (ou o modo dispositivo do navegador: iPhone SE 375 px, iPad 768 px) e um computador.

## 0. Banco (Supabase → SQL Editor)
- [ ] `multi_store_test.sql` → `RESULTADO: TUDO OK`
- [ ] `repair_security_test.sql` → `RESULTADO: TUDO OK`
- [ ] `06_manutencao_e_relatorios.sql`: S1 e S3 sem linhas; S2 só com as funções listadas no script
- [ ] `06` M1: nome NovaTech, endereço Rua Eritreia, 30, WhatsApp 5511984079841, `is_demo = false`

## 1. Identidade
- [ ] A aba do navegador mostra o favicon "N" azul-noite com a faísca, no site **e** no painel
- [ ] O logo NovaTech aparece no cabeçalho, no menu do celular, no rodapé, no menu lateral do painel, no login e no comprovante impresso
- [ ] No painel não sobrou azul-claro nem ciano: botões, item ativo do menu e cartão de destaque em azul escuro
- [ ] Os temas claro e escuro estão legíveis, inclusive os textos azuis no tema escuro

## 2. WhatsApp (clique em cada um; deve abrir a conversa com +55 11 98407-9841)
- [ ] Botão flutuante (todas as páginas, exceto a sacola): mensagem "Vim pelo site..."
- [ ] Menu do celular → "Falar no WhatsApp"
- [ ] Página inicial → "Chamar no WhatsApp" (mensagem de orçamento) e "Ver no mapa" (abre a Rua Eritreia, 30)
- [ ] Página de um produto → "Tirar dúvida sobre este produto" (com o nome do produto)
- [ ] Solicitar orçamento → enviar → "Avisar a loja no WhatsApp" (com o número da OS e o link)
- [ ] Acompanhar OS → "Falar sobre esta OS" (com o código)
- [ ] Sacola → finalizar pelo WhatsApp (o fluxo de pedido continua igual)

## 3. Painel no celular
- [ ] Ao tocar em qualquer campo, a página **não** dá zoom
- [ ] Nova OS: só o "Problema relatado" aparece aberto; "+ Estado do aparelho / defeito" e "+ Observação interna" abrem ao tocar
- [ ] OS aberta: a ordem é status → atendimento → orçamento → pagamentos → linha do tempo
- [ ] "Mudar status": a janela não cobre a tela inteira, o teclado não abre sozinho, "+ Mensagem para o cliente" abre o campo e os botões Voltar/Confirmar continuam visíveis
- [ ] Linha do tempo: "+ Adicionar anotação" abre a caixa; Cancelar fecha
- [ ] Nenhuma página tem rolagem horizontal (dashboard, OS, clientes, estoque, vendas, configurações)

## 4. Estoque
- [ ] Estoque mostra duas abas: **Produtos para venda** e **Uso interno (peças)**
- [ ] Uso interno → Novo componente (ex.: "Tela iPhone 11", categoria Telas, quantidade 3, mínimo 2, compatibilidade "iPhone 11") — **sem campo de preço**
- [ ] O componente **não** aparece no site (busca e catálogo)
- [ ] Entrada +2 com motivo → aparece no histórico do item
- [ ] Quantidade igual ou abaixo do mínimo → selo "Repor" e "Peças a repor" no dashboard
- [ ] Produto para venda → editar → "Dados internos": custo e fornecedor; a margem é calculada; o site não mostra esses dados
- [ ] Categorias (admin/gerente): criar uma categoria interna; ela não aparece no site nem em Personalização
- [ ] Tentar cadastrar produto de venda escolhendo categoria interna: a lista nem oferece (e o banco recusaria)

## 5. Ordem de serviço com peça interna
- [ ] No orçamento, "Peça do estoque" abre em **Uso interno**; buscar "11" encontra a tela pela compatibilidade
- [ ] Adicionar a peça: o valor começa em 0,00, com o aviso para informar o valor cobrado ou deixar 0
- [ ] Aprovar → Em manutenção → **Concluir**: o estoque da tela diminui e o histórico mostra "Uso em OS" com o número da OS
- [ ] Uso interno → "Consumo nas ordens de serviço" mostra a peça

## 6. Técnico (login com papel `technician`)
- [ ] O menu mostra só Ordens de serviço e Configurações → Segurança
- [ ] Na OS: edita diagnóstico, adiciona peça interna (sem ver custo) e conclui; **não** vê pagamentos
- [ ] Abrir `/admin/estoque` direto pela barra de endereço → é redirecionado para as OS

## 7. Vercel
- [ ] `STORE_SLUG=novatech` no projeto da assistência; deploy sem erro (o build roda os verificadores)
- [ ] A loja de roupas continua abrindo normalmente (outro projeto, outro `STORE_SLUG`)
