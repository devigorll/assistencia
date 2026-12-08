-- =========================================================================================
-- 0017 — Novo papel "technician" e novo tipo de movimentação de estoque "service_use"   (aditivo)
--
-- Rode ESTE ARQUIVO SOZINHO (um valor novo de enum só pode ser usado depois de gravado).
-- Acrescentar valores a um enum NÃO altera nenhum registro existente nem a loja de roupas
-- (ela nunca grava esses valores; a tela de movimentações já mostra o texto bruto se não souber o rótulo).
-- =========================================================================================
alter type public.app_role add value if not exists 'technician';
alter type public.stock_movement_type add value if not exists 'service_use';
