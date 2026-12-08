import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { OFFICE_ROLES, requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { ComponentForm } from "@/components/admin/stock/component-form";
import { QuickAdjust } from "@/components/admin/stock/quick-adjust";
import { MovementHistory, type Movement } from "@/components/admin/stock/movement-history";
import { componentStock, loadCategoriesByKind, loadDetails, type ComponentItem } from "@/lib/admin/stock";
import { isUuid } from "@/lib/repair/data";

export const dynamic = "force-dynamic";

export default async function ComponentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const profile = await requireRole(OFFICE_ROLES);
  const supabase = await createClient();

  const [{ data, error }, { cats }, details, { data: moves }] = await Promise.all([
    supabase.from("products").select("id, name, category_id, is_archived, stock_kind, updated_at, categories(name), product_variants(id, stock, low_stock_threshold, sku, label, is_active)").eq("id", id).maybeSingle(),
    loadCategoriesByKind(supabase, "internal"),
    loadDetails(supabase, [id]),
    supabase.from("stock_movements")
      .select("id, type, quantity_before, quantity_change, quantity_after, reason, created_at, product_variants(label, size, color)")
      .eq("product_id", id).order("created_at", { ascending: false }).limit(30),
  ]);
  if (error || !data) notFound();
  const row = data as unknown as Omit<ComponentItem, "details"> & { stock_kind: string; updated_at: string };
  if (row.stock_kind !== "internal") redirect(`/admin/estoque/${id}`);
  const c: ComponentItem = { ...row, details: details.get(id) ?? null };
  const s = componentStock(c);
  const v = c.product_variants[0];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/admin/estoque?tipo=interno" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-muted transition hover:text-ink"><ChevronLeft size={18} /> Estoque · uso interno</Link>
      <PageHeader title={c.name} subtitle={`${c.categories?.name ?? "Sem categoria"} · componente de uso interno${c.is_archived ? " · arquivado" : ""}`} />
      {sp.novo && <p role="status" className="rounded-xl bg-good/15 p-4 text-sm font-semibold text-good">Componente cadastrado. Ele já aparece para escolher nas ordens de serviço.</p>}

      <section className="adm-card space-y-4 p-4 sm:p-5" aria-label="Quantidade em estoque">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Em estoque</p>
            <p className={`text-4xl font-black ${s.out ? "text-bad" : s.restock ? "text-warn" : "text-ink"}`}>{s.total} <span className="text-base font-semibold text-muted">un. · mínimo {s.min}</span></p>
          </div>
          {s.restock && <span className="adm-badge bg-warn/15 text-warn">{s.out ? "Zerado: repor" : "No mínimo: repor"}</span>}
        </div>
        {c.product_variants.length === 1 && v ? <QuickAdjust variantId={v.id} stock={v.stock} name={c.name} /> : (
          <ul className="space-y-3">
            {c.product_variants.map((x) => (
              <li key={x.id} className="space-y-2 rounded-xl border border-line p-3">
                <p className="text-sm font-semibold text-ink">{x.label || "Padrão"}: {x.stock} un.</p>
                <QuickAdjust variantId={x.id} stock={x.stock} name={`${c.name} ${x.label}`} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <ComponentForm key={row.updated_at} id={c.id} categories={cats} canManageCategories={profile.role === "admin" || profile.role === "manager"}
        initial={{
          name: c.name, category_id: c.category_id ?? "", sku: c.product_variants.length === 1 ? v?.sku ?? "" : "",
          low_stock_threshold: String(v?.low_stock_threshold ?? 1), initial_stock: "", compatibility: c.details?.compatibility ?? "",
          supplier: c.details?.supplier ?? "", cost_price: c.details?.cost_price != null ? Number(c.details.cost_price).toFixed(2).replace(".", ",") : "",
          notes: c.details?.notes ?? "", archived: c.is_archived,
        }} />

      <MovementHistory movements={(moves ?? []) as unknown as Movement[]} />
    </div>
  );
}
