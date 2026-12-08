import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { ProductForm } from "@/components/admin/product-form";
import type { ProductDraft } from "@/lib/admin/products";
import { emptyDraft } from "@/lib/admin/variants";
import { OFFICE_ROLES, requireRole } from "@/lib/auth/require-staff";
import { loadCategoriesByKind } from "@/lib/admin/stock";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  await requireRole(OFFICE_ROLES); // o layout não é reexecutado em navegações internas: cada página confere
  const supabase = await createClient();
  const { cats } = await loadCategoriesByKind(supabase, "sale");   // produto de venda só usa categoria de venda

  const initial: ProductDraft = {
    name: "", description: "", category_id: "", price: "", promo_price: "", is_featured: false,
    status: "active", badge_override: "",
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link href="/admin/estoque" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-muted transition hover:text-ink"><ChevronLeft size={18} /> Estoque · produtos para venda</Link>
      <PageHeader title="Novo produto para venda" subtitle="Peça de uso interno (tela, bateria...)? Cadastre em Estoque → Uso interno. Aqui: preencha os dados e, se houver, as variações (cores, tamanhos...). As fotos são enviadas logo depois de salvar. O produto recebe o selo “Novidade” automaticamente." />
      <ProductForm mode="create" categories={cats} initial={initial} initialVariants={emptyDraft()} />
    </div>
  );
}
