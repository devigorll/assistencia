import { cache } from "react";
import { headers } from "next/headers";
import { createPublicClient } from "@/lib/supabase/public";

export type CurrentStore = { id: string; slug: string; name: string };

/** Segmento que este aplicativo atende. Empresas de outro segmento (ex.: loja de roupas) são tratadas como "não encontrada". */
export const APP_SEGMENT = "phone_repair";

/**
 * Descobre qual empresa o site público deve mostrar (uma vez por requisição). Ordem de decisão (feita no banco, resolve_store):
 *  1. variável de ambiente STORE_SLUG (um deploy dedicado a uma empresa) — RECOMENDADO neste app;
 *  2. domínio acessado = domínio próprio cadastrado na empresa (stores.custom_domain);
 *  3. se existir uma única empresa ativa, é ela.
 * Depois confere o SEGMENTO: este app só serve assistências técnicas (get_store_segment). Uma loja de roupas que
 * apontasse o domínio para cá receberia "não encontrada" — o isolamento real dos dados continua sendo o RLS.
 */
export const getCurrentStore = cache(async (): Promise<CurrentStore | null> => {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(":")[0].toLowerCase();
  const supabase = createPublicClient();
  const { data } = await supabase.rpc("resolve_store", {
    p_slug: process.env.STORE_SLUG || null,
    p_host: host || null,
  });
  const row = (Array.isArray(data) ? data[0] : data) as { store_id: string; store_slug: string; store_name: string } | null | undefined;
  if (!row) return null;
  const { data: segment } = await supabase.rpc("get_store_segment", { p_store: row.store_id });
  if (segment !== APP_SEGMENT) return null;
  return { id: row.store_id, slug: row.store_slug, name: row.store_name };
});
