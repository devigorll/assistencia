import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { OFFICE_ROLES, requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { ComponentForm } from "@/components/admin/stock/component-form";
import { loadCategoriesByKind } from "@/lib/admin/stock";

export const dynamic = "force-dynamic";

export default async function NewComponentPage() {
  const profile = await requireRole(OFFICE_ROLES);
  const supabase = await createClient();
  const { cats } = await loadCategoriesByKind(supabase, "internal");
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/admin/estoque?tipo=interno" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-muted transition hover:text-ink"><ChevronLeft size={18} /> Estoque · uso interno</Link>
      <PageHeader title="Novo componente" subtitle="Material usado nos reparos (tela, bateria, conector...). Não tem preço de venda e não aparece no site." />
      <ComponentForm categories={cats} canManageCategories={profile.role === "admin" || profile.role === "manager"}
        initial={{ name: "", category_id: "", sku: "", low_stock_threshold: "1", initial_stock: "0", compatibility: "", supplier: "", cost_price: "", notes: "", archived: false }} />
    </div>
  );
}
