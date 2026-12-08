import type { SupabaseClient } from "@supabase/supabase-js";

/** Finalidade do item no estoque (migration 0021): à venda no site ou material de uso interno nos reparos. */
export type StockKind = "sale" | "internal";
export const STOCK_KIND_LABEL: Record<StockKind, string> = { sale: "Produtos para venda", internal: "Uso interno" };

export type CategoryOpt = { id: string; name: string; stock_kind?: StockKind; is_active?: boolean; position?: number };
export type StockDetails = { product_id: string; cost_price: number | null; supplier: string | null; compatibility: string | null; notes: string | null };
export type ComponentItem = {
  id: string; name: string; category_id: string | null; is_archived: boolean; categories: { name: string } | null;
  product_variants: { id: string; stock: number; low_stock_threshold: number; sku: string | null; label: string; is_active: boolean }[];
  details: StockDetails | null;
};

/** Categorias de uma finalidade. Sem a migration 0021 (coluna inexistente), devolve todas e avisa com kinds=false. */
export async function loadCategoriesByKind(supabase: SupabaseClient, kind: StockKind): Promise<{ cats: CategoryOpt[]; kinds: boolean }> {
  const r = await supabase.from("categories").select("id, name, stock_kind, is_active, position").eq("stock_kind", kind).order("position").order("name");
  if (!r.error) return { cats: (r.data ?? []) as CategoryOpt[], kinds: true };
  const f = await supabase.from("categories").select("id, name, is_active, position").order("position");
  return { cats: (f.data ?? []) as CategoryOpt[], kinds: false };
}

/** Ids dos itens de uso interno (null = banco ainda sem a 0021: tudo é tratado como produto de venda). */
export async function loadInternalIds(supabase: SupabaseClient): Promise<Set<string> | null> {
  const { data, error } = await supabase.from("products").select("id").eq("stock_kind", "internal");
  if (error) return null;
  return new Set((data ?? []).map((r) => r.id as string));
}

/** Detalhes internos (custo, fornecedor...). O RLS só devolve para admin/gerente/atendimento. */
export async function loadDetails(supabase: SupabaseClient, ids?: string[]): Promise<Map<string, StockDetails>> {
  let q = supabase.from("product_stock_details").select("product_id, cost_price, supplier, compatibility, notes");
  if (ids) q = q.in("product_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const { data, error } = await q;
  if (error) return new Map();
  return new Map(((data ?? []) as StockDetails[]).map((d) => [d.product_id, d]));
}

/** Componentes de uso interno com estoque e detalhes. */
export async function loadComponentItems(supabase: SupabaseClient): Promise<{ items: ComponentItem[]; error: boolean }> {
  const { data, error } = await supabase.from("products")
    .select("id, name, category_id, is_archived, categories(name), product_variants(id, stock, low_stock_threshold, sku, label, is_active)")
    .eq("stock_kind", "internal").order("name");
  if (error) return { items: [], error: true };
  const rows = (data ?? []) as unknown as Omit<ComponentItem, "details">[];
  const details = await loadDetails(supabase, rows.map((r) => r.id));
  return { items: rows.map((r) => ({ ...r, details: details.get(r.id) ?? null })), error: false };
}

/** Situação de estoque de um componente (soma das variações ativas). */
export function componentStock(c: Pick<ComponentItem, "product_variants">) {
  const vs = c.product_variants.filter((v) => v.is_active);
  const total = vs.reduce((s, v) => s + v.stock, 0);
  const min = vs.reduce((s, v) => s + v.low_stock_threshold, 0);
  return { total, min, out: total === 0, low: total > 0 && total <= min, restock: total <= min };
}

/** Texto de busca sem acento (nome, SKU, categoria, compatibilidade, fornecedor). */
export function componentMatches(c: ComponentItem, q: string): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const hay = norm([c.name, c.categories?.name, c.details?.compatibility, c.details?.supplier, ...c.product_variants.map((v) => v.sku ?? "")].filter(Boolean).join(" "));
  return norm(q).split(/\s+/).filter(Boolean).every((t) => hay.includes(t));
}

/** Converte "180,00" / "1.234,56" / "180.5" em número (null = vazio; NaN = inválido). */
export function parseCost(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return /^\d+(\.\d{1,2})?$/.test(norm) ? Number(norm) : NaN;
}
