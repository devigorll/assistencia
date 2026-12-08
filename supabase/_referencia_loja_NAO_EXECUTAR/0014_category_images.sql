-- =========================================================================================
-- 0014 — Imagem personalizada por categoria (cards da página inicial)
--
-- • categories.image_url: URL pública da imagem (bucket "media", pasta <store_id>/categories/<id>/...).
--   NULL = usa a imagem padrão da loja. É independente das fotos dos produtos.
-- • Nenhuma política nova: a equipe já edita categories da própria loja (tenant_staff_categories) e o
--   público já lê categorias ativas (public_read_categories). Uploads seguem a política do bucket
--   (cada loja escreve só na própria pasta, até 5 MB; JPG, PNG, WebP ou AVIF).
-- • Seguro para rodar mais de uma vez e não altera nenhum dado existente.
-- =========================================================================================
alter table public.categories add column if not exists image_url text;

do $$ begin
  alter table public.categories
    add constraint categories_image_url_len check (image_url is null or char_length(image_url) <= 1000);
exception when duplicate_object then null; end $$;
