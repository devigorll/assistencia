import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { CategoryManager } from "@/components/admin/stock/category-manager";
import { loadCategoriesByKind, STOCK_KIND_LABEL, type StockKind } from "@/lib/admin/stock";

export const dynamic = "force-dynamic";

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole(["admin", "manager"]);
  const kind: StockKind = (await searchParams).tipo === "interno" ? "internal" : "sale";
  const supabase = await createClient();
  const [{ cats, kinds }, { data: prods }] = await Promise.all([
    loadCategoriesByKind(supabase, kind),
    supabase.from("products").select("category_id").not("category_id", "is", null),
  ]);
  const counts: Record<string, number> = {};
  (prods ?? []).forEach((p) => { const k = p.category_id as string; counts[k] = (counts[k] ?? 0) + 1; });
  const back = kind === "internal" ? "/admin/estoque?tipo=interno" : "/admin/estoque";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href={back} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-muted transition hover:text-ink"><ChevronLeft size={18} /> Estoque · {STOCK_KIND_LABEL[kind].toLowerCase()}</Link>
      <PageHeader title={`Categorias · ${STOCK_KIND_LABEL[kind]}`} subtitle={kind === "internal" ? "Organizam os componentes usados nos reparos. Não aparecem no site." : "Aparecem no site (as ativas) e organizam os produtos à venda."} />
      <nav className="flex gap-2" aria-label="Finalidade">
        <Link href="/admin/estoque/categorias" aria-current={kind === "sale" ? "true" : undefined} className="adm-chip">Venda</Link>
        <Link href="/admin/estoque/categorias?tipo=interno" aria-current={kind === "internal" ? "true" : undefined} className="adm-chip">Uso interno</Link>
      </nav>
      {!kinds ? (
        <p role="alert" className="rounded-xl bg-bad/15 p-4 text-sm font-medium text-bad">Aplique a migration <code>0021_stock_kinds.sql</code> no Supabase para gerenciar categorias por finalidade.</p>
      ) : (
        <CategoryManager kind={kind} categories={cats} counts={counts} />
      )}
    </div>
  );
}
